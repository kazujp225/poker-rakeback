import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import { PrismaPg } from "@prisma/adapter-pg"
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
})
