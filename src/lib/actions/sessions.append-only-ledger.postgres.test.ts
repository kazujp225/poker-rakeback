import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import pg from "pg"
import type { PrismaClient } from "@/generated/prisma/client"

const testDatabaseUrl = process.env.I08_TEST_DATABASE_URL
const originalDatabaseUrl = process.env.DATABASE_URL
if (testDatabaseUrl) process.env.DATABASE_URL = testDatabaseUrl

const requireAuthMock = vi.hoisted(() => vi.fn())
const requireRoleMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: requireAuthMock,
  requireAdmin: vi.fn(),
  requirePlayer: vi.fn(),
  requireRole: requireRoleMock,
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))

import { db, disconnectDatabase } from "@/lib/db"
import { rejectPoints } from "./points"
import { updateSessionLog } from "./sessions"

const countryId = "i08-action-country"
const roomId = "i08-action-room"
const adminId = "i08-action-admin"
const achievementPlayerId = "i08-action-achievement-player"
const achievementSessionId = "i08-action-achievement-session"
const adjustmentPlayerId = "i08-action-adjustment-player"
const adjustmentSessionId = "i08-action-adjustment-session"
const promotionId = "i08-action-promotion"
const campaignId = "i08-action-campaign"
const ruleId = "i08-action-rule"
const applicationId = "i08-action-application"
const fixturePlayerIds = [achievementPlayerId, adjustmentPlayerId]
const fixtureSessionIds = [achievementSessionId, adjustmentSessionId]
const actionAsOf = new Date("2026-08-28T12:00:00.000Z")
let observedPlayerLockStatements = 0
let restoreDriverQuery: (() => void) | undefined

function requireIsolatedLocalDatabaseUrl() {
  if (!testDatabaseUrl) throw new Error("I08_TEST_DATABASE_URL is required")
  const url = new URL(testDatabaseUrl)
  if (
    !["127.0.0.1", "localhost"].includes(url.hostname) ||
    url.port !== "5433" ||
    url.username !== "poker" ||
    !/^poker_rakeback_i08_test_[a-z0-9_]+$/.test(url.pathname.slice(1))
  ) {
    throw new Error("I-08 PostgreSQL test requires an isolated local test database")
  }
  return { databaseName: url.pathname.slice(1), url: testDatabaseUrl }
}

async function assertDatabaseIdentity(database: PrismaClient) {
  const expected = requireIsolatedLocalDatabaseUrl()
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
    identity?.database_name !== expected.databaseName ||
    identity?.database_user !== "poker" ||
    identity?.server_port !== 5432
  ) {
    throw new Error("I-08 PostgreSQL identity guard rejected the database")
  }
}

function installDriverQueryObserver() {
  const originalQuery = pg.Client.prototype.query
  const spy = vi.spyOn(pg.Client.prototype as any, "query").mockImplementation(
    function (this: pg.Client, ...args: any[]) {
      const queryText = typeof args[0] === "string" ? args[0] : args[0]?.text ?? ""
      if (/SELECT\s+"id"\s+FROM\s+"players"[\s\S]*FOR UPDATE/i.test(queryText)) {
        observedPlayerLockStatements += 1
      }
      return originalQuery.apply(this, args as any)
    },
  )
  restoreDriverQuery = () => spy.mockRestore()
}

async function dropRejectFailureTrigger(database: PrismaClient) {
  await database.$executeRawUnsafe(
    'DROP TRIGGER IF EXISTS "i08_reject_second_failure" ON "point_ledger_entries"',
  )
  await database.$executeRawUnsafe(
    'DROP FUNCTION IF EXISTS "i08_reject_second_failure"()',
  )
}

async function cleanup(database: PrismaClient) {
  await dropRejectFailureTrigger(database)
  // 本番と同じappend-only DELETE triggerは維持し、隔離DBだけをTRUNCATEする。
  await database.$executeRawUnsafe('TRUNCATE TABLE "point_ledger_entries" CASCADE')
  await database.sessionEvent.deleteMany({
    where: { sessionId: { in: fixtureSessionIds } },
  })
  await database.session.deleteMany({ where: { id: { in: fixtureSessionIds } } })
  await database.promoApplication.deleteMany({ where: { id: applicationId } })
  await database.pointRule.deleteMany({ where: { campaignId } })
  await database.campaign.deleteMany({ where: { id: campaignId } })
  await database.contentItem.deleteMany({ where: { id: promotionId } })
  await database.admin.deleteMany({ where: { id: adminId } })
  await database.rateOption.deleteMany({ where: { roomId } })
  await database.pokerRoom.deleteMany({ where: { id: roomId } })
  await database.country.deleteMany({ where: { id: countryId } })
  await database.player.deleteMany({ where: { id: { in: fixturePlayerIds } } })
}

async function createCompletedSession(input: { id: string; playerId: string }) {
  await db.session.create({
    data: {
      id: input.id,
      playerId: input.playerId,
      roomId,
      status: "completed",
      startedAt: new Date("2026-08-28T10:00:00.000Z"),
      endedAt: actionAsOf,
      totalPlayMinutes: 120,
      totalBreakMinutes: 0,
      currentRateLabel: "1/2",
      currentRateAmountMinor: 100,
      currentCurrencyCode: "USD",
      events: {
        create: [
          {
            eventType: "start",
            occurredAt: new Date("2026-08-28T10:00:00.000Z"),
            rateLabel: "1/2",
            performedByActorType: "admin",
            performedByActorId: adminId,
          },
          {
            eventType: "end",
            occurredAt: actionAsOf,
            rateLabel: "1/2",
            performedByActorType: "admin",
            performedByActorId: adminId,
          },
        ],
      },
    },
  })
}

async function setupDatabase() {
  installDriverQueryObserver()
  await assertDatabaseIdentity(db)
  await cleanup(db)
  await db.country.create({
    data: {
      id: countryId,
      code: "Z8",
      name: "I08 Action Test Country",
      timezone: "UTC",
      currencyCode: "USD",
    },
  })
  await db.pokerRoom.create({
    data: { id: roomId, countryId, name: "I08 Action Test Room" },
  })
  await db.rateOption.create({
    data: {
      id: "i08-rate",
      roomId,
      label: "1/2",
      amountMinor: 100,
      currencyCode: "USD",
    },
  })
  await db.admin.create({
    data: {
      id: adminId,
      email: "i08-action-admin@example.com",
      passwordHash: "isolated-test-hash",
      name: "I08 Action Admin",
    },
  })
  await db.player.createMany({
    data: fixturePlayerIds.map((id, index) => ({
      id,
      email: `i08-action-player-${index}@example.com`,
      passwordHash: "isolated-test-hash",
      realNameAlpha: `I ZERO EIGHT ${index}`,
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      screenName: `I08 Action Player ${index}`,
    })),
  })
  await createCompletedSession({
    id: achievementSessionId,
    playerId: achievementPlayerId,
  })
  await createCompletedSession({
    id: adjustmentSessionId,
    playerId: adjustmentPlayerId,
  })
  await db.contentItem.create({
    data: {
      id: promotionId,
      kind: "promo",
      title: "I08 Action Achievement",
      status: "active",
      targetAllRooms: true,
    },
  })
  await db.campaign.create({
    data: {
      id: campaignId,
      promotionId,
      name: "I08 Action Campaign",
      startDate: "2026-08-01",
      endDate: "2026-08-31",
      status: "active",
    },
  })
  await db.pointRule.create({
    data: {
      id: ruleId,
      campaignId,
      type: "achievement",
      params: { thresholdMinutes: 60, bonusPoints: 100 },
    },
  })
  await db.promoApplication.create({
    data: {
      id: applicationId,
      playerId: achievementPlayerId,
      promotionId,
      countryId,
      passportImageKey: "isolated/passport",
      flightTicketImageKey: "isolated/flight",
      visitStartDate: "2026-08-01",
      visitEndDate: "2026-08-31",
      adminStatus: "approved",
    },
  })
  await db.pointLedgerEntry.create({
    data: {
      id: "i08-action-original-grant",
      playerId: adjustmentPlayerId,
      entryType: "grant",
      pointsDelta: 40,
      balanceAfter: 40,
      relatedSessionId: adjustmentSessionId,
      status: "applied",
      approvedByActorType: "admin",
      approvedByActorId: adminId,
      approvedAt: new Date("2026-08-27T11:00:00.000Z"),
      effectiveAt: new Date("2026-08-27T11:00:00.000Z"),
      expiresAt: new Date("2027-08-28T11:00:00.000Z"),
    },
  })

  const actor = {
    id: adminId,
    role: "admin",
    email: "i08-action-admin@example.com",
    name: "I08 Action Admin",
  }
  requireAuthMock.mockResolvedValue(actor)
  requireRoleMock.mockResolvedValue(actor)
}

async function teardownDatabase() {
  await assertDatabaseIdentity(db)
  await cleanup(db)
  await disconnectDatabase()
  restoreDriverQuery?.()
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL
  else process.env.DATABASE_URL = originalDatabaseUrl
}

function recalculate(sessionId: string) {
  return updateSessionLog({
    sessionId,
    startedAt: "2026-08-28T10:00:00.000Z",
    endedAt: "2026-08-28T12:00:00.000Z",
    rateLabel: "1/2",
    rateAmountMinor: 100,
    currencyCode: "USD",
    totalPlayMinutes: 120,
    totalBreakMinutes: 0,
  })
}

describe.runIf(Boolean(testDatabaseUrl))("I-08 production actions on isolated PostgreSQL", () => {
  beforeAll(setupDatabase)
  afterAll(teardownDatabase)

  test("20 parallel production recalculations retain one strict achievement reward", async () => {
    observedPlayerLockStatements = 0
    const results = await Promise.all(
      Array.from({ length: 20 }, () => recalculate(achievementSessionId)),
    )
    expect(results).toEqual(
      Array.from({ length: 20 }, () => ({ success: true, data: undefined })),
    )
    expect(observedPlayerLockStatements).toBe(40)
    const rewards = await db.pointLedgerEntry.findMany({
      where: { playerId: achievementPlayerId, entryType: "grant_bonus" },
    })
    expect(rewards).toHaveLength(1)
    expect(rewards[0]).toMatchObject({
      relatedRuleId: ruleId,
      idempotencyKey:
        `sys:achievement:${achievementPlayerId}:${applicationId}:${ruleId}:milestone:60`,
    })
    expect(rewards[0].note?.split("\n", 1)[0]).toBe(
      `[application:${applicationId}] [reward:milestone:60] ` +
      `[session:${achievementSessionId}]`,
    )

    await db.pointLedgerEntry.update({
      where: { id: rewards[0].id },
      data: { pointsDelta: 999 },
    })
    await expect(recalculate(achievementSessionId)).resolves.toEqual(
      expect.objectContaining({ success: false, error: expect.stringContaining("一致") }),
    )
  })

  test("production rejectPoints rolls its first write back when the second write fails", async () => {
    const first = await db.pointLedgerEntry.create({
      data: {
        id: "i08-action-rollback-first",
        playerId: achievementPlayerId,
        entryType: "grant",
        pointsDelta: 10,
        balanceAfter: 0,
        status: "pending",
        effectiveAt: actionAsOf,
      },
    })
    const second = await db.pointLedgerEntry.create({
      data: {
        id: "i08-action-rollback-second",
        playerId: achievementPlayerId,
        entryType: "grant",
        pointsDelta: 10,
        balanceAfter: 0,
        status: "pending",
        effectiveAt: actionAsOf,
      },
    })
    await db.$executeRawUnsafe(`
      CREATE FUNCTION "i08_reject_second_failure"() RETURNS trigger
      LANGUAGE plpgsql AS $$
      DECLARE attempt_count integer;
      BEGIN
        attempt_count := COALESCE(
          NULLIF(current_setting('i08.reject_count', true), ''),
          '0'
        )::integer + 1;
        PERFORM set_config('i08.reject_count', attempt_count::text, true);
        IF attempt_count = 2 THEN
          RAISE EXCEPTION 'i08 forced second update failure';
        END IF;
        RETURN NEW;
      END;
      $$
    `)
    await db.$executeRawUnsafe(`
      CREATE TRIGGER "i08_reject_second_failure"
      BEFORE UPDATE ON "point_ledger_entries"
      FOR EACH ROW EXECUTE FUNCTION "i08_reject_second_failure"()
    `)

    try {
      await expect(rejectPoints([first.id, second.id], "rollback proof"))
        .rejects.toThrow("i08 forced second update failure")
      expect(await db.pointLedgerEntry.findUnique({ where: { id: first.id } }))
        .toMatchObject({ status: "pending" })
      expect(await db.pointLedgerEntry.findUnique({ where: { id: second.id } }))
        .toMatchObject({ status: "pending" })
    } finally {
      await dropRejectFailureTrigger(db)
    }
  })

  test("20 parallel production recalculations retain one strict adjustment and reject corruption", async () => {
    observedPlayerLockStatements = 0
    const results = await Promise.all(
      Array.from({ length: 20 }, () => recalculate(adjustmentSessionId)),
    )
    expect(results).toEqual(
      Array.from({ length: 20 }, () => ({ success: true, data: undefined })),
    )
    expect(observedPlayerLockStatements).toBe(40)
    const adjustment = await db.pointLedgerEntry.findUnique({
      where: {
        idempotencyKey:
          `sys:session-recalc:${adjustmentSessionId}:original:i08-action-original-grant`,
      },
    })
    expect(adjustment).toMatchObject({
      pointsDelta: -40,
      balanceAfter: 0,
      approvedByActorType: "admin",
      approvedByActorId: adminId,
      createdByActorType: "admin",
      createdByActorId: adminId,
      note:
        `[system-recalc:${adjustmentSessionId}] ` +
        "[original-entry:i08-action-original-grant] " +
        `[actor:admin:${adminId}] [balance-after:0]`,
    })
    expect(await db.pointLedgerEntry.count({
      where: {
        idempotencyKey:
          `sys:session-recalc:${adjustmentSessionId}:original:i08-action-original-grant`,
      },
    })).toBe(1)

    await db.pointLedgerEntry.create({
      data: {
        id: "i08-action-unrelated-later-grant",
        playerId: adjustmentPlayerId,
        entryType: "grant",
        pointsDelta: 20,
        balanceAfter: 20,
        status: "applied",
        approvedByActorType: "admin",
        approvedByActorId: adminId,
        approvedAt: actionAsOf,
        effectiveAt: actionAsOf,
        expiresAt: new Date("2027-08-28T12:00:00.000Z"),
      },
    })
    await expect(recalculate(adjustmentSessionId)).resolves.toEqual({
      success: true,
      data: undefined,
    })
    expect(await db.pointLedgerEntry.findUnique({
      where: { id: adjustment!.id },
    })).toEqual(adjustment)

    await db.pointLedgerEntry.update({
      where: { id: adjustment!.id },
      data: { balanceAfter: 999 },
    })
    await expect(recalculate(adjustmentSessionId)).resolves.toEqual(
      expect.objectContaining({ success: false, error: expect.stringContaining("一致") }),
    )
  })
})
