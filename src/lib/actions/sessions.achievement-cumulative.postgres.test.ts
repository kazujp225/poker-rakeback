import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import type { PrismaClient } from "@/generated/prisma/client"

const testDatabaseUrl = process.env.I08_TEST_DATABASE_URL
const originalDatabaseUrl = process.env.DATABASE_URL
if (testDatabaseUrl) process.env.DATABASE_URL = testDatabaseUrl

const requireAuthMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: requireAuthMock,
  requireAdmin: vi.fn(),
  requirePlayer: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))

import { db, disconnectDatabase } from "@/lib/db"
import { endSession } from "./sessions"

const countryId = "i08-cumulative-country"
const roomId = "i08-cumulative-room"
const adminId = "i08-cumulative-admin"
const playerId = "i08-cumulative-player"
const promotionId = "i08-cumulative-promotion"
const campaignId = "i08-cumulative-campaign"
const ruleId = "i08-cumulative-rule"
const applicationId = "i08-cumulative-application"
const outsideSessionId = "i08-cumulative-outside"
const day1SessionId = "i08-cumulative-day1"
const day2SessionId = "i08-cumulative-day2"
const day3SessionId = "i08-cumulative-day3"
const day4SessionId = "i08-cumulative-day4"
const afterMonthSessionId = "i08-cumulative-after-month"
const fixtureSessionIds = [
  outsideSessionId,
  day1SessionId,
  day2SessionId,
  day3SessionId,
  day4SessionId,
  afterMonthSessionId,
]
let databaseIdentityVerified = false

function requireIsolatedLocalDatabaseUrl() {
  if (!testDatabaseUrl) throw new Error("I08_TEST_DATABASE_URL is required")
  const url = new URL(testDatabaseUrl)
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost"].includes(url.hostname) ||
    url.port !== "5433" ||
    url.username !== "poker" ||
    !/^poker_rakeback_i08_test_[a-z0-9_]+$/.test(url.pathname.slice(1))
  ) {
    throw new Error("I-08 PostgreSQL test requires an isolated local test database")
  }
  return url.pathname.slice(1)
}

async function assertDatabaseIdentity(database: PrismaClient) {
  const databaseName = requireIsolatedLocalDatabaseUrl()
  const [identity] = await database.$queryRaw<Array<{
    database_name: string
    database_user: string
    server_port: number
  }>>`
    SELECT
      current_database() AS database_name,
      current_user AS database_user,
      inet_server_port() AS server_port
  `
  if (
    identity?.database_name !== databaseName ||
    identity?.database_user !== "poker" ||
    identity?.server_port !== 5432
  ) {
    throw new Error("I-08 PostgreSQL identity guard rejected the database")
  }
}

async function cleanup() {
  await assertDatabaseIdentity(db)
  // Preserve the append-only DELETE trigger; truncate only the guarded isolated DB.
  // This suite shares I08_TEST_DATABASE_URL and must run without file parallelism.
  await db.$executeRawUnsafe('TRUNCATE TABLE "point_ledger_entries" CASCADE')
  await db.sessionEvent.deleteMany({ where: { sessionId: { in: fixtureSessionIds } } })
  await db.session.deleteMany({ where: { id: { in: fixtureSessionIds } } })
  await db.promoApplication.deleteMany({ where: { id: applicationId } })
  await db.pointRule.deleteMany({ where: { id: ruleId } })
  await db.campaign.deleteMany({ where: { id: campaignId } })
  await db.contentItem.deleteMany({ where: { id: promotionId } })
  await db.admin.deleteMany({ where: { id: adminId } })
  await db.pokerRoom.deleteMany({ where: { id: roomId } })
  await db.country.deleteMany({ where: { id: countryId } })
  await db.player.deleteMany({ where: { id: playerId } })
}

async function setupDatabase() {
  await assertDatabaseIdentity(db)
  databaseIdentityVerified = true
  await cleanup()
  await db.country.create({
    data: {
      id: countryId,
      code: "ZC",
      name: "I08 Cumulative Test Country",
      timezone: "UTC",
      currencyCode: "USD",
    },
  })
  await db.pokerRoom.create({
    data: { id: roomId, countryId, name: "I08 Cumulative Test Room" },
  })
  const actor = {
    id: adminId,
    role: "admin",
    email: "i08-cumulative-admin@example.com",
    name: "I08 Cumulative Admin",
  }
  await db.admin.create({
    data: {
      id: actor.id,
      email: actor.email,
      name: actor.name,
      passwordHash: "isolated-test-hash",
      status: "active",
    },
  })
  requireAuthMock.mockResolvedValue(actor)
  await db.player.create({
    data: {
      id: playerId,
      email: "i08-cumulative-player@example.com",
      passwordHash: "isolated-test-hash",
      realNameAlpha: "I ZERO EIGHT CUMULATIVE",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      screenName: "I08 Cumulative Player",
    },
  })
  await db.contentItem.create({
    data: {
      id: promotionId,
      kind: "promo",
      title: "I08 Cumulative Achievement",
      status: "active",
      targetAllRooms: false,
      targetRoomIds: [roomId],
    },
  })
  await db.campaign.create({
    data: {
      id: campaignId,
      promotionId,
      name: "I08 Cumulative Campaign",
      startDate: "2026-08-01",
      endDate: "2026-09-30",
      status: "active",
    },
  })
  await db.pointRule.create({
    data: {
      id: ruleId,
      campaignId,
      type: "achievement",
      status: "active",
      params: {
        milestones: [
          { thresholdHours: 10, points: 500 },
          { thresholdHours: 25, points: 1500 },
          { thresholdHours: 50, points: 4000 },
        ],
      },
    },
  })
  await db.promoApplication.create({
    data: {
      id: applicationId,
      playerId,
      promotionId,
      countryId,
      passportImageKey: "isolated/passport",
      flightTicketImageKey: "isolated/flight",
      visitStartDate: "2026-08-10",
      visitEndDate: "2026-09-30",
      adminStatus: "approved",
    },
  })
}

async function finishSession(id: string, date: string, hours: number) {
  const startedAt = new Date(`${date}T06:00:00.000Z`)
  const endedAt = new Date(startedAt.getTime() + hours * 60 * 60 * 1000)
  vi.setSystemTime(startedAt)
  await db.session.create({
    data: {
      id,
      playerId,
      roomId,
      status: "active",
      startedAt,
      currentRateLabel: "1/2",
      currentRateAmountMinor: 100,
      currentCurrencyCode: "USD",
      events: {
        create: {
          eventType: "start",
          occurredAt: startedAt,
          rateLabel: "1/2",
          rateAmountMinor: 100,
          currencyCode: "USD",
          performedByActorType: "admin",
          performedByActorId: adminId,
        },
      },
    },
  })
  vi.setSystemTime(endedAt)
  expect(await endSession(id)).toEqual({ success: true, data: undefined })
  const session = await db.session.findUniqueOrThrow({
    where: { id },
    include: { events: { orderBy: { occurredAt: "asc" } } },
  })
  expect(session).toMatchObject({
    status: "completed",
    endedAt,
    totalPlayMinutes: hours * 60,
    totalBreakMinutes: 0,
    endedByActorType: "admin",
    endedByActorId: adminId,
  })
  expect(session.events).toMatchObject([
    { eventType: "start", occurredAt: startedAt },
    { eventType: "end", occurredAt: endedAt, performedByActorType: "admin", performedByActorId: adminId },
  ])
}

function achievementLedger() {
  return db.pointLedgerEntry.findMany({
    where: { playerId, relatedRuleId: ruleId },
    orderBy: [{ effectiveAt: "asc" }, { id: "asc" }],
  })
}

describe.runIf(Boolean(testDatabaseUrl))("achievement cumulative session-end grants on isolated PostgreSQL", () => {
  beforeAll(setupDatabase)
  afterAll(async () => {
    vi.useRealTimers()
    try {
      if (databaseIdentityVerified) await cleanup()
    } finally {
      try {
        await disconnectDatabase()
      } finally {
        if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL
        else process.env.DATABASE_URL = originalDatabaseUrl
        requireAuthMock.mockReset()
      }
    }
  })

  test("automatically grants 500 then 1000 at cumulative 11h and 26h across four days", async () => {
    // Keep PostgreSQL I/O and transaction timeout timers real.
    vi.useFakeTimers({ toFake: ["Date"] })

    // Inside campaign dates but outside the visit: counting these 12h would
    // incorrectly grant the 10h milestone on day 1 (or on this session itself).
    await finishSession(outsideSessionId, "2026-08-09", 12)
    expect(await achievementLedger()).toEqual([])

    await finishSession(day1SessionId, "2026-08-10", 2)
    expect(await achievementLedger()).toEqual([])

    await finishSession(day2SessionId, "2026-08-11", 3)
    expect(await achievementLedger()).toEqual([])

    await finishSession(day3SessionId, "2026-08-12", 6)
    const firstMilestone = await achievementLedger()
    expect(firstMilestone).toHaveLength(1)
    expect(firstMilestone[0]).toMatchObject({
      entryType: "grant_bonus",
      pointsDelta: 500,
      status: "pending",
      relatedSessionId: day3SessionId,
      idempotencyKey: `sys:achievement:${playerId}:${applicationId}:${ruleId}:milestone:600`,
    })

    await finishSession(day4SessionId, "2026-08-13", 15)
    const finalLedger = await achievementLedger()
    expect(finalLedger).toHaveLength(2)
    expect(finalLedger[0]).toMatchObject({
      id: firstMilestone[0].id,
      entryType: "grant_bonus",
      pointsDelta: 500,
      status: "pending",
      relatedSessionId: day3SessionId,
      idempotencyKey: firstMilestone[0].idempotencyKey,
    })
    expect(finalLedger[1]).toMatchObject({
      entryType: "grant_bonus",
      pointsDelta: 1000,
      status: "pending",
      relatedSessionId: day4SessionId,
      idempotencyKey: `sys:achievement:${playerId}:${applicationId}:${ruleId}:milestone:1500`,
    })
    expect(finalLedger.reduce((sum, entry) => sum + entry.pointsDelta, 0)).toBe(1500)

    // 訪問開始日(8/10)から1か月(9/9まで)を過ぎた稼働は、訪問期間内でも累計しない。
    // 数えると 26h + 30h = 56h で 50h の段階が付与されてしまう。
    await finishSession(afterMonthSessionId, "2026-09-10", 30)
    expect(await achievementLedger()).toHaveLength(2)
  }, 30_000)
})
