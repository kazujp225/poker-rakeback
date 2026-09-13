import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import { PrismaPg } from "@prisma/adapter-pg"
import pg from "pg"
import { PrismaClient } from "@/generated/prisma/client"
import {
  LoginRateLimitError,
  authenticatePasswordAttempt,
} from "./password-attempt"

const testDatabaseUrl = process.env.I07_TEST_DATABASE_URL
let client: PrismaClient | undefined

function requireIsolatedLocalDatabaseUrl() {
  if (!testDatabaseUrl) throw new Error("I07_TEST_DATABASE_URL is required")
  const url = new URL(testDatabaseUrl)
  const localHost = url.hostname === "127.0.0.1" || url.hostname === "localhost"
  if (
    !localHost ||
    url.port !== "5433" ||
    url.username !== "poker" ||
    !/^poker_rakeback_i07_test_[a-z0-9_]+$/.test(url.pathname.slice(1))
  ) {
    throw new Error("I-07 PostgreSQL test requires an isolated local test database")
  }
  return testDatabaseUrl
}

function getClient() {
  if (!client) {
    client = new PrismaClient({
      adapter: new PrismaPg(requireIsolatedLocalDatabaseUrl()),
    })
  }
  return client
}

async function withinDeadline<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Timed out after ${timeoutMs} ms`)), timeoutMs)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

beforeAll(() => vi.stubEnv("AUTH_SECRET", "test-password-attempt-postgres-secret-32-bytes"))

afterAll(async () => {
  vi.unstubAllEnvs()
  await client?.$disconnect()
})

describe.runIf(Boolean(testDatabaseUrl))("I-07 isolated PostgreSQL concurrency", () => {
  test("20 parallel attemptsを全件記録しpassword verification開始を10件以下にする", async () => {
    const database = getClient()
    let compareStarts = 0

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, index) =>
        authenticatePasswordAttempt({
          database,
          email: `parallel-${index}@example.com`,
          password: "wrong-password",
          ip: "203.0.113.77",
          rejectIdentity: () => false,
          comparePassword: async () => {
            compareStarts += 1
            await new Promise((resolve) => setTimeout(resolve, 10))
            return false
          },
        }),
      ),
    )

    const rejected = results.filter(
      (result) =>
        result.status === "rejected" &&
        result.reason instanceof LoginRateLimitError,
    )
    const unexpectedErrors = results.flatMap((result) =>
      result.status === "rejected" &&
      !(result.reason instanceof LoginRateLimitError)
        ? [result.reason instanceof Error ? result.reason.message : String(result.reason)]
        : [],
    )
    expect(unexpectedErrors).toEqual([])
    expect(rejected).toHaveLength(10)
    expect(compareStarts).toBeLessThanOrEqual(10)
    expect(await database.loginAttempt.count()).toBe(20)
    expect(await database.loginAttempt.count({ where: { success: true } })).toBe(0)
  })

  test("成功記録をfailure countから除外し10失敗目まで比較する", async () => {
    const database = getClient()
    const email = "successful-player@example.com"
    const ip = "203.0.113.88"
    await database.player.create({
      data: {
        id: "i07-success-player",
        email,
        passwordHash: "stored-hash",
        realNameAlpha: "SUCCESS PLAYER",
        dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
        screenName: "Success Player",
        status: "active",
      },
    })

    await expect(
      authenticatePasswordAttempt({
        database,
        email,
        password: "valid-password",
        ip,
        rejectIdentity: () => false,
        comparePassword: async () => true,
      }),
    ).resolves.toMatchObject({ id: "i07-success-player", role: "player" })

    let failureCompareStarts = 0
    for (let index = 0; index < 10; index += 1) {
      await expect(
        authenticatePasswordAttempt({
          database,
          email,
          password: "wrong-password",
          ip,
          rejectIdentity: () => false,
          comparePassword: async () => {
            failureCompareStarts += 1
            return false
          },
        }),
      ).resolves.toBeNull()
    }
    await expect(
      authenticatePasswordAttempt({
        database,
        email,
        password: "wrong-password",
        ip,
        rejectIdentity: () => false,
        comparePassword: async () => {
          failureCompareStarts += 1
          return false
        },
      }),
    ).rejects.toBeInstanceOf(LoginRateLimitError)

    expect(failureCompareStarts).toBe(10)
    expect(
      await database.loginAttempt.count({ where: { email, success: true } }),
    ).toBe(1)
    expect(
      await database.loginAttempt.count({ where: { email, success: false } }),
    ).toBe(11)
  })

  test("failure count相当queryはemail/IP両indexをBitmapOrで利用できる", async () => {
    const database = getClient()
    const plan = await database.$transaction(async (transaction) => {
      await transaction.$executeRaw`SET LOCAL enable_seqscan = off`
      return transaction.$queryRaw<Array<{ "QUERY PLAN": string }>>`
        EXPLAIN (COSTS OFF)
        SELECT
          COUNT(*) FILTER (WHERE "email" = ${"parallel-0@example.com"})::int,
          COUNT(*) FILTER (WHERE "ip" = ${"203.0.113.77"})::int
        FROM "login_attempts"
        WHERE "success" = false
          AND "createdAt" > NOW() - INTERVAL '15 minutes'
          AND (
            "email" = ${"parallel-0@example.com"}
            OR "ip" = ${"203.0.113.77"}
          )
      `
    })
    const planText = plan.map((row) => row["QUERY PLAN"]).join("\n")

    expect(planText).toContain("BitmapOr")
    expect(planText).toContain("login_attempts_email_createdAt_idx")
    expect(planText).toContain("login_attempts_ip_createdAt_idx")
  })

  test("同じemail/IPの20件の正当な同時ログインは20成功になり失敗行を残さない", async () => {
    const database = getClient()
    const email = "concurrent-success@example.com"
    const ip = "203.0.113.89"
    await database.player.create({
      data: {
        id: "i07-concurrent-success-player",
        email,
        passwordHash: "stored-hash",
        realNameAlpha: "CONCURRENT SUCCESS",
        dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
        screenName: "Concurrent Success",
        status: "active",
      },
    })
    let compareStarts = 0
    const comparisonOrder: number[] = []
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, index) =>
        authenticatePasswordAttempt({
          database,
          email,
          password: "valid-password",
          ip,
          rejectIdentity: () => false,
          comparePassword: async () => {
            compareStarts += 1
            comparisonOrder.push(index)
            await new Promise((resolve) => setTimeout(resolve, 10))
            return true
          },
        }),
      ),
    )

    for (const result of results) {
      expect(result).toMatchObject({
        status: "fulfilled",
        value: { id: "i07-concurrent-success-player", role: "player" },
      })
    }
    expect(compareStarts).toBe(20)
    expect(comparisonOrder).toEqual(Array.from({ length: 20 }, (_, index) => index))
    expect(await database.loginAttempt.count({ where: { email, ip } })).toBe(20)
    expect(await database.loginAttempt.count({ where: { email, ip, success: true } })).toBe(20)
    expect(await database.loginAttempt.count({ where: { email, ip, success: false } })).toBe(0)
  }, 20_000)

  test("pool 2でbcryptと同IPの認証待機中でも無関係SELECTが1秒以内に進む", async () => {
    const pool = new pg.Pool({
      connectionString: requireIsolatedLocalDatabaseUrl(),
      max: 2,
      connectionTimeoutMillis: 5_000,
    })
    const database = new PrismaClient({
      adapter: new PrismaPg(pool, { disposeExternalPool: true }),
      transactionOptions: { timeout: 15_000, maxWait: 5_000 },
    })
    const ip = "203.0.113.90"
    const emails = ["pool-owner@example.com", "pool-contender@example.com"]
    let releaseOwner = () => {}
    const comparisonGate = new Promise<void>((resolve) => { releaseOwner = resolve })
    let signalOwnerComparing = () => {}
    const ownerComparing = new Promise<void>((resolve) => { signalOwnerComparing = resolve })
    const pending: Array<Promise<unknown>> = []
    let ownerFinished = false
    const contenderCompare = vi.fn(async () => true)

    try {
      await database.player.createMany({
        data: emails.map((email, index) => ({
          id: `i07-pool-player-${index}`,
          email,
          passwordHash: "stored-hash",
          realNameAlpha: "POOL PLAYER",
          dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
          screenName: `Pool Player ${index}`,
          status: "active",
        })),
      })
      pending.push(Promise.allSettled([
        authenticatePasswordAttempt({
          database,
          email: emails[0],
          password: "valid-password",
          ip,
          rejectIdentity: () => false,
          comparePassword: async () => {
            signalOwnerComparing()
            await comparisonGate
            ownerFinished = true
            return true
          },
        }),
      ]))
      await withinDeadline(ownerComparing, 5_000)
      pending.push(Promise.allSettled([
        authenticatePasswordAttempt({
          database,
          email: emails[1],
          password: "valid-password",
          ip,
          rejectIdentity: () => false,
          comparePassword: contenderCompare,
        }),
      ]))
      // Observe local waiting only to synchronize the probe; its assertions
      // verify real pool progress while the owner is still inside comparison.
      const queues = (globalThis as unknown as {
        [key: symbol]: Map<string, unknown[]> | undefined
      })[Symbol.for("poker-rakeback.password-lock-queues.v1")]
      await expect.poll(() => queues?.get(`login:ip:${ip}`)?.length, { timeout: 1_000 }).toBe(2)
      expect(queues?.get(`login:email:${emails[1]}`)?.length).toBe(1)
      expect(pool.totalCount).toBe(1)
      expect(pool.idleCount).toBe(0)
      const startedAt = performance.now()
      const probe = await withinDeadline(pool.query<{ value: number }>("SELECT 1 AS value"), 1_000)
      expect(probe.rows).toEqual([{ value: 1 }])
      expect(performance.now() - startedAt).toBeLessThan(1_000)
      expect(ownerFinished).toBe(false)
      expect(contenderCompare).not.toHaveBeenCalled()

      releaseOwner()
      const outcomes = await Promise.all(pending)
      expect(outcomes).toEqual(emails.map((_, index) => [
        {
          status: "fulfilled",
          value: expect.objectContaining({ id: `i07-pool-player-${index}`, role: "player" }),
        },
      ]))
      expect(contenderCompare).toHaveBeenCalledOnce()
      expect(await database.loginAttempt.count({ where: { ip, success: true } })).toBe(2)
      expect(await database.loginAttempt.count({ where: { ip, success: false } })).toBe(0)
    } finally {
      releaseOwner()
      await Promise.all(pending)
      await database.$disconnect()
    }
  }, 20_000)

  test("別process相当のIP lock待機もpool 2の無関係SELECTを塞がない", async () => {
    const pool = new pg.Pool({
      connectionString: requireIsolatedLocalDatabaseUrl(),
      max: 2,
      connectionTimeoutMillis: 5_000,
    })
    const database = new PrismaClient({
      adapter: new PrismaPg(pool, { disposeExternalPool: true }),
      transactionOptions: { timeout: 15_000, maxWait: 5_000 },
    })
    const email = "external-lock-player@example.com"
    const ip = "203.0.113.91"
    const comparePassword = vi.fn(async () => true)
    let lockOwner: pg.PoolClient | undefined
    const pending: Array<Promise<unknown>> = []
    try {
      await database.player.create({
        data: {
          id: "i07-external-lock-player",
          email,
          passwordHash: "stored-hash",
          realNameAlpha: "EXTERNAL LOCK PLAYER",
          dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
          screenName: "External Lock Player",
          status: "active",
        },
      })
      // This transaction models an owner in another process, without a local queue entry.
      lockOwner = await pool.connect()
      await lockOwner.query("BEGIN")
      await lockOwner.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`login:ip:${ip}`])
      const contenderAcquired = new Promise<void>((resolve) => {
        pool.once("acquire", () => resolve())
      })
      const outcome = Promise.allSettled([
        authenticatePasswordAttempt({
          database,
          email,
          password: "valid-password",
          ip,
          rejectIdentity: () => false,
          comparePassword,
        }),
      ])
      pending.push(outcome)
      await withinDeadline(contenderAcquired, 5_000)
      expect(pool.totalCount).toBe(2)
      const startedAt = performance.now()
      const probe = await withinDeadline(pool.query<{ value: number }>("SELECT 1 AS value"), 1_000)
      expect(probe.rows).toEqual([{ value: 1 }])
      expect(performance.now() - startedAt).toBeLessThan(1_000)
      expect(comparePassword).not.toHaveBeenCalled()

      await lockOwner.query("COMMIT")
      lockOwner.release()
      lockOwner = undefined
      expect(await outcome).toMatchObject([
        { status: "fulfilled", value: { id: "i07-external-lock-player", role: "player" } },
      ])
      expect(comparePassword).toHaveBeenCalledOnce()
      expect(await database.loginAttempt.count({ where: { email, ip, success: true } })).toBe(1)
      expect(await database.loginAttempt.count({ where: { email, ip, success: false } })).toBe(0)
    } finally {
      if (lockOwner) {
        await lockOwner.query("ROLLBACK").catch(() => undefined)
        lockOwner.release()
      }
      await Promise.all(pending)
      await database.$disconnect()
    }
  }, 20_000)
})
