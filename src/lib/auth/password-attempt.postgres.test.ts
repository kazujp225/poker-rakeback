import { fork, type ChildProcess } from "node:child_process"
import { EventEmitter } from "node:events"
import { createRequire } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"
import type { PasswordProcessEvent } from "../../../tests/helpers/password-attempt-process"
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

type AttemptDatabase = Parameters<typeof authenticatePasswordAttempt>[0]["database"]
type AttemptTransaction = Parameters<Parameters<AttemptDatabase["$transaction"]>[0]>[0]

function createCompatibilityDatabase() {
  const pool = new pg.Pool({
    connectionString: requireIsolatedLocalDatabaseUrl(), max: 2, connectionTimeoutMillis: 5_000,
  })
  const database = new PrismaClient({
    adapter: new PrismaPg(pool, { disposeExternalPool: true }),
    transactionOptions: { timeout: 15_000, maxWait: 5_000 },
  })
  return { pool, database }
}

function compatibilityPlayer(id: string, email: string) {
  return {
    id, email, passwordHash: "stored-hash", realNameAlpha: "COMPATIBILITY PLAYER",
    dateOfBirth: new Date("1990-01-01T00:00:00.000Z"), screenName: "Compatibility Player", status: "active",
  }
}

function observeCompletedCountTransaction(database: PrismaClient) {
  let signalCountTransactionFinished = () => {}
  const countTransactionFinished = new Promise<void>((resolve) => { signalCountTransactionFinished = resolve })
  const observed: AttemptDatabase = {
    async $transaction<T>(callback: (transaction: AttemptTransaction) => Promise<T>, options?: Parameters<AttemptDatabase["$transaction"]>[1]): Promise<T> {
      let counted = false
      const result = await database.$transaction(async (transaction) => callback({
        $queryRaw: async <Result>(strings: TemplateStringsArray, ...values: unknown[]) => {
          const rows = await transaction.$queryRaw<Result>(strings, ...values)
          if (strings.join("").includes("email_failures")) counted = true
          return rows
        },
        $executeRaw: (strings, ...values) => transaction.$executeRaw(strings, ...values),
        loginAttempt: transaction.loginAttempt,
      }), options)
      // Resolve after the real transaction has ended, not at query dispatch.
      if (counted) signalCountTransactionFinished()
      return result
    },
  }
  return { database: observed, countTransactionFinished }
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
          COUNT(*) FILTER (WHERE "email" = ${"parallel-0@example.com"} AND "success" = false AND "pending" = false)::int,
          COUNT(*) FILTER (WHERE "ip" = ${"203.0.113.77"} AND "success" = false AND "pending" = false)::int,
          COUNT(*) FILTER (WHERE "email" = ${"parallel-0@example.com"} AND "pending" = true)::int,
          COUNT(*) FILTER (WHERE "ip" = ${"203.0.113.77"} AND "pending" = true)::int
        FROM "login_attempts"
        WHERE ("success" = false OR "pending" = true)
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

  test("pool 2で同IPのbcrypt比較2件が並行しても無関係SELECTが1秒以内に進む", async () => {
    const { pool, database } = createCompatibilityDatabase()
    const ip = "203.0.113.90"
    const emails = ["pool-owner@example.com", "pool-contender@example.com"]
    let releaseComparisons = () => {}
    const comparisonGate = new Promise<void>((resolve) => { releaseComparisons = resolve })
    const started: Array<() => void> = []
    const comparing = emails.map((_, index) => new Promise<void>((resolve) => { started[index] = resolve }))
    const finished = [false, false]
    const comparisons = emails.map((_, index) => vi.fn(async () => {
      started[index]()
      await comparisonGate
      finished[index] = true
      return true
    }))
    const pending: Array<Promise<unknown>> = []
    try {
      await database.player.createMany({
        data: emails.map((email, index) => ({
          id: `i07-pool-player-${index}`, email, passwordHash: "stored-hash",
          realNameAlpha: "POOL PLAYER", dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
          screenName: `Pool Player ${index}`, status: "active",
        })),
      })
      for (const [index, email] of emails.entries()) {
        pending.push(Promise.allSettled([authenticatePasswordAttempt({
          database, email, ip, password: "valid-password", rejectIdentity: () => false,
          comparePassword: comparisons[index],
        })]))
        await withinDeadline(comparing[index], 5_000)
      }
      // Both real admission transactions have committed while both comparisons
      // remain blocked. A free connection must serve unrelated application work.
      expect(await database.loginAttempt.count({ where: { ip, pending: true, success: false } })).toBe(2)
      expect(pool.waitingCount).toBe(0)
      const startedAt = performance.now()
      const probe = await withinDeadline(pool.query<{ value: number }>("SELECT 1 AS value"), 1_000)
      expect(probe.rows).toEqual([{ value: 1 }])
      expect(performance.now() - startedAt).toBeLessThan(1_000)
      expect(finished).toEqual([false, false])
      expect(comparisons.every((compare) => compare.mock.calls.length === 1)).toBe(true)
      releaseComparisons()
      expect(await Promise.all(pending)).toEqual(emails.map((_, index) => [
        { status: "fulfilled", value: expect.objectContaining({ id: `i07-pool-player-${index}`, role: "player" }) },
      ]))
      expect(await database.loginAttempt.count({ where: { ip, success: true, pending: false } })).toBe(2)
      expect(await database.loginAttempt.count({ where: { ip, success: false } })).toBe(0)
      expect(await database.loginAttempt.count({ where: { ip, pending: true } })).toBe(0)
    } finally {
      releaseComparisons()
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

  test("旧writer形式の未commit行と両key lockを維持しpending省略はfalseになる", async () => {
    const { pool, database } = createCompatibilityDatabase()
    const email = "legacy-compat@example.com"
    const ip = "203.0.113.101"
    const comparePassword = vi.fn(async () => true)
    const pending: Array<Promise<unknown>> = []
    let legacy: pg.PoolClient | undefined
    try {
      await database.player.create({ data: compatibilityPlayer("i07-legacy-compat", email) })
      // An independent connection models the v0 transaction boundary and omitted
      // column write. It does not use the process-local queue or pretend to run v2.
      legacy = await pool.connect()
      await legacy.query("BEGIN")
      for (const key of [`login:email:${email}`, `login:ip:${ip}`].sort()) {
        await legacy.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [key])
      }
      const counts = await legacy.query<{ failures: number }>(
        'SELECT COUNT(*)::int AS failures FROM "login_attempts" WHERE "success" = false AND "createdAt" > NOW() - INTERVAL \'15 minutes\' AND ("email" = $1 OR "ip" = $2)',
        [email, ip],
      )
      expect(counts.rows).toEqual([{ failures: 0 }])
      const stored = await legacy.query<{ pending: boolean }>(
        'INSERT INTO "login_attempts" ("id", "email", "ip", "success") VALUES ($1, $2, $3, false) RETURNING "pending"',
        ["i07-legacy-compat-attempt", email, ip],
      )
      expect(stored.rows).toEqual([{ pending: false }])
      const contenderAcquired = new Promise<void>((resolve) => { pool.once("acquire", () => resolve()) })
      const outcome = Promise.allSettled([authenticatePasswordAttempt({
        database, email, ip, password: "valid-password", rejectIdentity: () => false, comparePassword,
      })])
      pending.push(outcome)
      await withinDeadline(contenderAcquired, 5_000)
      const probe = await withinDeadline(pool.query<{ attempts: number }>(
        'SELECT COUNT(*)::int AS attempts FROM "login_attempts" WHERE "email" = $1', [email],
      ), 1_000)
      expect(probe.rows).toEqual([{ attempts: 0 }])
      expect(comparePassword).not.toHaveBeenCalled()

      await legacy.query('UPDATE "login_attempts" SET "success" = true WHERE "id" = $1', ["i07-legacy-compat-attempt"])
      await legacy.query("COMMIT")
      legacy.release()
      legacy = undefined
      expect(await outcome).toMatchObject([{ status: "fulfilled", value: { id: "i07-legacy-compat", role: "player" } }])
      expect(comparePassword).toHaveBeenCalledOnce()
      expect(await database.loginAttempt.count({ where: { email } })).toBe(2)
      expect(await database.loginAttempt.count({ where: { email, success: true, pending: false } })).toBe(2)
    } finally {
      if (legacy) {
        await legacy.query("ROLLBACK").catch(() => undefined)
        legacy.release()
      }
      await Promise.all(pending)
      await database.$disconnect()
    }
  }, 20_000)

  test.each([
    ["email", true, 102], ["email", false, 103],
    ["ip", true, 104], ["ip", false, 105],
  ] as const)("%sの9確定失敗+1pendingはbusyで待ち確定結果%sを反映する", async (scope, successful, suffix) => {
    const { pool, database } = createCompatibilityDatabase()
    const email = `pending-boundary-${suffix}@example.com`
    const ip = `203.0.113.${suffix}`
    const alternateIp = `198.51.100.${suffix}`
    const pendingId = `i07-boundary-pending-${suffix}`
    const where = scope === "email" ? { email } : { ip }
    const pending: Array<Promise<unknown>> = []
    const comparePassword = vi.fn(async () => true)
    try {
      await database.player.create({ data: compatibilityPlayer(`i07-boundary-player-${suffix}`, email) })
      await database.loginAttempt.createMany({ data: [
        ...Array.from({ length: 9 }, (_, index) => ({
          id: `i07-boundary-failed-${suffix}-${index}`,
          email: scope === "email" ? email : `boundary-other-${suffix}-${index}@example.com`,
          ip: scope === "ip" ? ip : alternateIp,
          success: false,
        })),
        { id: pendingId, email: scope === "email" ? email : `pending-other-${suffix}@example.com`,
          ip: scope === "ip" ? ip : alternateIp, success: false, pending: true },
        { id: `i07-boundary-prior-success-${suffix}`, email, ip, success: true },
      ] })
      const observed = observeCompletedCountTransaction(database)
      const outcome = Promise.allSettled([authenticatePasswordAttempt({
        database: observed.database, email, ip, password: "valid-password", rejectIdentity: () => false, comparePassword,
      })])
      pending.push(outcome)
      await withinDeadline(observed.countTransactionFinished, 5_000)
      expect(comparePassword).not.toHaveBeenCalled()
      expect(await database.loginAttempt.count({ where })).toBe(11)
      expect(pool.waitingCount).toBe(0)

      // A future reservation owner can finalize atomically without acquiring
      // admission keys. This fixture tests that boundary, not a v2 implementation.
      const finalized = await withinDeadline(database.loginAttempt.updateMany({
        where: { id: pendingId, pending: true, success: false },
        data: { pending: false, success: successful },
      }), 1_000)
      expect(finalized.count).toBe(1)
      const results = await outcome
      if (successful) {
        expect(results).toMatchObject([{ status: "fulfilled", value: { id: `i07-boundary-player-${suffix}`, role: "player" } }])
        expect(comparePassword).toHaveBeenCalledOnce()
      } else {
        expect(results[0]).toMatchObject({ status: "rejected", reason: expect.any(LoginRateLimitError) })
        expect(comparePassword).not.toHaveBeenCalled()
      }
      expect(await database.loginAttempt.count({ where })).toBe(12)
      expect(await database.loginAttempt.count({ where: { ...where, success: false } })).toBe(successful ? 9 : 11)
      expect(await database.loginAttempt.count({ where: { ...where, success: true } })).toBe(successful ? 3 : 1)
      expect(await database.loginAttempt.count({ where: { ...where, pending: true } })).toBe(0)
    } finally {
      await Promise.all(pending)
      await database.$disconnect()
    }
  }, 20_000)

  test("pending10件の待機中と予約済み比較中にもpool 2で他のfinalizerが進む", async () => {
    const { pool, database } = createCompatibilityDatabase()
    const email = "pending-full-finalizer@example.com"
    const ip = "203.0.113.106"
    let releaseComparison = () => {}
    const comparisonGate = new Promise<void>((resolve) => { releaseComparison = resolve })
    let signalComparing = () => {}
    const comparing = new Promise<void>((resolve) => { signalComparing = resolve })
    const pending: Array<Promise<unknown>> = []
    let compareStarts = 0
    try {
      await database.player.create({ data: compatibilityPlayer("i07-full-finalizer-player", email) })
      await database.loginAttempt.createMany({ data: Array.from({ length: 10 }, (_, index) => ({
        id: `i07-full-finalizer-${index}`, email, ip, success: false, pending: true,
      })) })
      const observed = observeCompletedCountTransaction(database)
      const outcome = Promise.allSettled([authenticatePasswordAttempt({
        database: observed.database, email, ip, password: "valid-password", rejectIdentity: () => false,
        comparePassword: async () => {
          compareStarts += 1
          signalComparing()
          await comparisonGate
          return true
        },
      })])
      pending.push(outcome)
      await withinDeadline(observed.countTransactionFinished, 5_000)
      expect(compareStarts).toBe(0)
      expect(pool.totalCount).toBe(1)
      expect(pool.idleCount).toBe(1)
      expect(pool.waitingCount).toBe(0)
      expect((await withinDeadline(pool.query<{ value: number }>("SELECT 1 AS value"), 1_000)).rows).toEqual([{ value: 1 }])
      expect(await database.loginAttempt.count({ where: { email } })).toBe(10)

      expect((await withinDeadline(database.loginAttempt.updateMany({
        where: { id: "i07-full-finalizer-0", pending: true, success: false },
        data: { pending: false, success: true },
      }), 1_000)).count).toBe(1)
      await withinDeadline(comparing, 5_000)
      expect(compareStarts).toBe(1)
      // The new attempt is now committed as pending. Finalize only the nine
      // pre-existing fixture reservations, preserving this live attempt for its owner.
      expect((await withinDeadline(database.loginAttempt.updateMany({
        where: { id: { in: Array.from({ length: 9 }, (_, index) => `i07-full-finalizer-${index + 1}`) }, pending: true, success: false },
        data: { pending: false, success: true },
      }), 1_000)).count).toBe(9)
      expect(await database.loginAttempt.count({ where: { email } })).toBe(11)
      expect(await database.loginAttempt.count({ where: { email, pending: true } })).toBe(1)
      expect(await database.loginAttempt.count({ where: { email, success: true } })).toBe(10)
      releaseComparison()
      expect(await outcome).toMatchObject([{ status: "fulfilled", value: { id: "i07-full-finalizer-player", role: "player" } }])
      expect(await database.loginAttempt.count({ where: { email } })).toBe(11)
      expect(await database.loginAttempt.count({ where: { email, success: true, pending: false } })).toBe(11)
      expect(await database.loginAttempt.count({ where: { email, success: false } })).toBe(0)
    } finally {
      releaseComparison()
      await Promise.all(pending)
      await database.$disconnect()
    }
  }, 20_000)

  test("2つの実processは同email/IPのpendingを10件に制限し21正当要求を全成功させる", async () => {
    const database = getClient()
    const email = "two-process-success@example.com"
    const ip = "203.0.113.107"
    const bus = new EventEmitter()
    const workers: Array<{ child: ChildProcess; events: PasswordProcessEvent[]; exited: Promise<void>; didExit: boolean }> = []
    let failure: string | undefined
    let holdingFirstTen = true
    let cleaning = false
    const all = (type: PasswordProcessEvent["type"]) => workers.flatMap((worker) => worker.events.filter((event) => event.type === type))
    const wait = (predicate: () => boolean, timeoutMs = 5_000) => new Promise<void>((resolve, reject) => {
      const finish = (error?: unknown) => {
        clearTimeout(timer)
        bus.off("change", check)
        if (error) reject(error); else resolve()
      }
      const check = () => {
        try {
          if (failure) throw new Error(failure)
          if (predicate()) finish()
        } catch (error) { finish(error) }
      }
      const timer = setTimeout(() => finish(new Error("Password process event deadline")), timeoutMs)
      bus.on("change", check)
      check()
    })
    const send = (worker: typeof workers[number], message: object) => {
      if (!worker.child.connected) throw new Error("Password process IPC closed")
      worker.child.send(message, (error) => {
        if (error && !cleaning) { failure = "Password process IPC failed"; bus.emit("change") }
      })
    }
    try {
      await database.player.create({ data: compatibilityPlayer("i07-two-process-player", email) })
      for (let index = 0; index < 2; index += 1) {
        const child = fork(fileURLToPath(new URL("../../../tests/helpers/password-attempt-process.ts", import.meta.url)), {
          execArgv: ["--import", pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href],
          cwd: fileURLToPath(new URL("../../../", import.meta.url)),
          env: {
            PATH: process.env.PATH ?? "", NODE_ENV: "test", AUTH_SECRET: process.env.AUTH_SECRET,
            I07_TEST_DATABASE_URL: requireIsolatedLocalDatabaseUrl(), I07_PASSWORD_PROCESS_TEST: "1",
          },
          stdio: ["ignore", "ignore", "ignore", "ipc"],
        })
        let signalExit = () => {}
        const exited = new Promise<void>((resolve) => { signalExit = resolve })
        const worker = { child, events: [] as PasswordProcessEvent[], exited, didExit: false }
        workers.push(worker)
        child.on("message", (input: unknown) => {
          if (!input || typeof input !== "object" || !("pid" in input) || input.pid !== child.pid || worker.events.length >= 2_000) {
            failure = "Invalid password process event"
          } else {
            const event = input as PasswordProcessEvent
            worker.events.push(event)
            if (event.type === "harness-error") failure = "Password process harness failed"
            if (event.type === "result" && event.outcome !== "authenticated" && !cleaning) failure = "Correct password process request failed"
            // Keep this active through both post-snapshot barriers. A transient
            // eleventh comparison cannot hide behind one earlier DB snapshot.
            if (holdingFirstTen && (all("comparison-started").length > 10 ||
              all("admission-ended").filter((item) => item.kind === "reserved").length > 10)) {
              failure = "Pending admission limit exceeded"
            }
            const nativeActive = worker.events.filter((item) => item.type === "comparison-started").length -
              worker.events.filter((item) => item.type === "comparison-ended").length
            if (nativeActive < 0 || nativeActive > 8) failure = "Process native comparison limit exceeded"
          }
          bus.emit("change")
        })
        child.on("error", () => {
          failure = "Password process launch failed"
          if (!child.pid) { worker.didExit = true; signalExit() }
          bus.emit("change")
        })
        child.on("exit", () => {
          worker.didExit = true
          if (!cleaning) failure = "Password process exited during the test"
          signalExit(); bus.emit("change")
        })
      }
      await wait(() => workers.every((worker) => worker.events.some((event) => event.type === "ready")))
      expect(new Set(workers.map((worker) => worker.child.pid)).size).toBe(2)
      expect(workers.every((worker) => worker.child.pid && worker.child.pid !== process.pid)).toBe(true)
      for (const [id, worker] of workers.entries()) send(worker, { type: "start", id, email, ip })
      await wait(() => workers.every((worker) => worker.events.some((event) => event.type === "comparison-started")))
      for (let id = 2; id < 21; id += 1) send(workers[id % 2], { type: "start", id, email, ip })
      await wait(() => all("admission-ended").filter((event) => event.kind === "reserved").length === 10)
      const marks = workers.map((worker) => worker.events.length)
      // Both processes must encounter full capacity in a newly completed real
      // transaction after ten reservations have committed. Native permits are
      // a separate per-process limit, so some reserved comparisons may wait.
      await wait(() => workers.every((worker, index) => worker.events.slice(marks[index]).some((event) =>
        event.type === "admission-ended" && event.kind === "busy" &&
        event.counts?.email_pending === 10 && event.counts.ip_pending === 10 &&
        event.counts.email_failures === 0 && event.counts.ip_failures === 0)))
      expect(await database.loginAttempt.count({ where: { email, ip } })).toBe(10)
      expect(await database.loginAttempt.count({ where: { email, ip, pending: true, success: false } })).toBe(10)
      expect(all("result")).toHaveLength(0)
      for (const worker of workers) send(worker, { type: "barrier" })
      await wait(() => workers.every((worker) => worker.events.some((event) => event.type === "barrier")))
      expect(all("admission-ended").filter((event) => event.kind === "reserved")).toHaveLength(10)
      expect(all("comparison-started").length).toBeLessThanOrEqual(10)
      expect(all("comparison-ended")).toHaveLength(0)
      for (const worker of workers) {
        const started = worker.events.filter((event) => event.type === "comparison-started").length
        expect(started).toBeGreaterThanOrEqual(1)
        expect(started).toBeLessThanOrEqual(8)
      }
      holdingFirstTen = false

      const released = new Set<number>()
      while (all("result").length < 21) {
        for (const worker of workers) {
          for (const event of worker.events.filter((event) => event.type === "comparison-started")) {
            if (typeof event.id !== "number") throw new Error("Missing comparison identity")
            if (!released.has(event.id)) {
              released.add(event.id)
              send(worker, { type: "release", id: event.id })
            }
          }
        }
        await wait(() => all("result").length >= released.size)
        if (released.size < 21) await wait(() => all("comparison-started").some((event) => !released.has(event.id!)))
      }
      const results = all("result")
      expect(results).toHaveLength(21)
      expect(results.map((event) => event.id).sort((a, b) => a! - b!)).toEqual(Array.from({ length: 21 }, (_, id) => id))
      expect(results.every((event) => event.outcome === "authenticated" &&
        event.identity?.id === "i07-two-process-player" && event.identity.role === "player")).toBe(true)
      expect(all("comparison-started")).toHaveLength(21)
      expect(all("comparison-ended")).toHaveLength(21)
      for (const [index, worker] of workers.entries()) {
        expect(worker.events.filter((event) => event.type === "comparison-started").map((event) => event.id))
          .toEqual(Array.from({ length: 21 }, (_, id) => id).filter((id) => id % 2 === index))
      }
      const admissions = all("admission-ended").filter((event) => event.kind === "reserved")
      expect(admissions).toHaveLength(21)
      for (const event of admissions) {
        expect(event.counts).toEqual({ email_failures: 0, ip_failures: 0,
          email_pending: expect.any(Number), ip_pending: expect.any(Number) })
        expect(event.counts!.email_pending).toBeGreaterThanOrEqual(0)
        expect(event.counts!.ip_pending).toBeGreaterThanOrEqual(0)
        expect(event.counts!.email_pending).toBeLessThan(10)
        expect(event.counts!.ip_pending).toBeLessThan(10)
      }
      expect(await database.loginAttempt.count({ where: { email, ip } })).toBe(21)
      expect(await database.loginAttempt.count({ where: { email, ip, success: true, pending: false } })).toBe(21)
      expect(await database.loginAttempt.count({ where: { email, ip, success: false } })).toBe(0)
      expect(await database.loginAttempt.count({ where: { email, ip, pending: true } })).toBe(0)
    } finally {
      cleaning = true
      for (const worker of workers) if (worker.child.connected) {
        try { worker.child.send({ type: "stop" }, () => undefined) } catch { /* Exit raced with cleanup. */ }
      }
      await Promise.all(workers.map(async (worker) => {
        if (worker.didExit) return
        try { await withinDeadline(worker.exited, 3_000) }
        catch {
          worker.child.kill("SIGTERM")
          try { await withinDeadline(worker.exited, 2_000) }
          catch { worker.child.kill("SIGKILL"); await withinDeadline(worker.exited, 2_000) }
        }
      }))
    }
  }, 30_000)
})
