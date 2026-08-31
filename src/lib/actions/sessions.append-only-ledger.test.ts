import { readFileSync } from "node:fs"
import { beforeEach, describe, expect, test, vi } from "vitest"

const requireAuthMock = vi.hoisted(() => vi.fn())
const lockPlayerBalanceMock = vi.hoisted(() => vi.fn())
const calculatePlayerBalanceMock = vi.hoisted(() => vi.fn())

const txMock = vi.hoisted(() => ({
  admin: { findFirst: vi.fn() },
  country: { findMany: vi.fn() },
  player: { findFirst: vi.fn(), update: vi.fn() },
  shopStaff: { findFirst: vi.fn() },
  session: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  sessionEvent: { findFirst: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
  unapprovedPointAllocation: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
  },
  promoApplication: { findMany: vi.fn() },
  rateOption: { findFirst: vi.fn() },
  pointLedgerEntry: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    createMany: vi.fn(),
    updateMany: vi.fn(),
  },
}))

const dbMock = vi.hoisted(() => ({
  session: { findUnique: vi.fn() },
  sessionEvent: { findFirst: vi.fn() },
  $transaction: vi.fn(),
}))

vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: requireAuthMock,
  requireAdmin: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))
vi.mock("@/lib/points/balance", () => ({
  lockPlayerBalance: lockPlayerBalanceMock,
  calculatePlayerBalance: calculatePlayerBalanceMock,
}))

import { endSession, updateSessionLog } from "@/lib/actions/sessions"

const admin = {
  id: "admin-1",
  email: "admin@example.com",
  name: "Admin",
  role: "admin" as const,
}
const now = new Date("2026-08-28T12:00:00.000Z")
const startedAt = new Date("2026-08-28T10:00:00.000Z")
const baseSession = {
  id: "session-1",
  playerId: "player-1",
  roomId: "room-1",
  status: "completed",
  startedAt,
  endedAt: now,
  totalPlayMinutes: 120,
  totalBreakMinutes: 0,
  room: { id: "room-1", countryId: "country-1" },
  events: [
    { eventType: "start", occurredAt: startedAt, createdAt: startedAt, id: "event-1", rateLabel: "1/2" },
    { eventType: "end", occurredAt: now, createdAt: now, id: "event-2", rateLabel: "1/2" },
  ],
}
const achievementApplication = {
  id: "application-1",
  playerId: "player-1",
  promotionId: "promotion-1",
  visitStartDate: "2026-08-01",
  visitEndDate: "2026-08-31",
  countryId: "country-1",
  createdAt: new Date("2026-08-01T00:00:00.000Z"),
  promotion: {
    id: "promotion-1",
    kind: "promo",
    title: "Achievement",
    status: "active",
    targetAllRooms: true,
    targetRoomIds: [],
    pointCampaign: {
      id: "campaign-1",
      status: "active",
      startDate: "2026-08-01",
      endDate: "2026-08-31",
      rules: [
        {
          id: "rule-1",
          type: "achievement",
          status: "active",
          params: { thresholdMinutes: 60, bonusPoints: 100 },
          targetRateLabels: [],
          createdAt: new Date("2026-08-01T00:00:00.000Z"),
        },
      ],
    },
  },
}

function arrangeAchievementEnd(existing?: Record<string, unknown>) {
  txMock.session.findUnique
    .mockResolvedValueOnce({ ...baseSession, status: "active" })
    .mockResolvedValueOnce(baseSession)
  txMock.rateOption.findFirst.mockResolvedValue({
    id: "rate-1",
    label: "1/2",
    amountMinor: 100,
    currencyCode: "USD",
  })
  txMock.promoApplication.findMany.mockResolvedValue([achievementApplication])
  txMock.session.findMany.mockResolvedValue([baseSession])
  let stored = existing ? { ...existing } : undefined
  txMock.pointLedgerEntry.createMany.mockImplementation(async ({ data }) => {
    if (stored) return { count: 0 }
    stored = { id: "reward-created", ...(Array.isArray(data) ? data[0] : data) }
    return { count: 1 }
  })
  txMock.pointLedgerEntry.findUnique.mockImplementation(async () => stored)
}

function arrangeRecalculationLedger({
  linked = [],
  bonuses = [],
}: {
  linked?: Array<Record<string, unknown>>
  bonuses?: Array<Record<string, unknown>>
}) {
  txMock.pointLedgerEntry.findMany.mockImplementation(async ({ where }) => {
    if (where?.relatedSessionId === "session-1") return linked
    if (where?.playerId === "player-1" && where?.entryType === "grant_bonus") {
      return bonuses
    }
    return []
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  calculatePlayerBalanceMock.mockReset()
  vi.useFakeTimers()
  vi.setSystemTime(now)
  requireAuthMock.mockResolvedValue(admin)
  lockPlayerBalanceMock.mockResolvedValue(undefined)
  calculatePlayerBalanceMock.mockResolvedValue(100)
  dbMock.$transaction.mockImplementation(
    async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock),
  )
  dbMock.session.findUnique.mockResolvedValue(baseSession)
  dbMock.sessionEvent.findFirst.mockResolvedValue(null)
  txMock.admin.findFirst.mockResolvedValue({ id: admin.id })
  txMock.country.findMany.mockResolvedValue([
    { id: "country-1", timezone: "UTC" },
  ])
  txMock.session.findUnique.mockResolvedValue(baseSession)
  txMock.session.update.mockResolvedValue(baseSession)
  txMock.session.updateMany.mockResolvedValue({ count: 1 })
  txMock.sessionEvent.updateMany.mockResolvedValue({ count: 0 })
  txMock.sessionEvent.findFirst.mockResolvedValue(null)
  txMock.sessionEvent.create.mockResolvedValue({ id: "event-new" })
  txMock.player.update.mockResolvedValue({})
  txMock.unapprovedPointAllocation.findMany.mockResolvedValue([])
  txMock.unapprovedPointAllocation.findFirst.mockResolvedValue(null)
  txMock.promoApplication.findMany.mockResolvedValue([])
  txMock.rateOption.findFirst.mockResolvedValue({
    id: "rate-1",
    label: "1/2",
    amountMinor: 100,
    currencyCode: "USD",
  })
  txMock.pointLedgerEntry.findMany.mockResolvedValue([])
  txMock.pointLedgerEntry.findUnique.mockResolvedValue(null)
  txMock.pointLedgerEntry.create.mockResolvedValue({})
  txMock.pointLedgerEntry.createMany.mockResolvedValue({ count: 1 })
  txMock.pointLedgerEntry.updateMany.mockResolvedValue({ count: 1 })
})

describe("I-08 append-only ledger source contract", () => {
  test("session recalculation path contains no pointLedgerEntry.deleteMany", () => {
    const source = readFileSync(new URL("./sessions.ts", import.meta.url), "utf8")
    expect(source).not.toMatch(/pointLedgerEntry\s*\.\s*deleteMany/)
  })
})

describe("I-08 achievement reward identity", () => {
  test("promo selection has createdAt/id ascending tie-break and reward has exact application key/session provenance", async () => {
    arrangeAchievementEnd()

    await expect(endSession("session-1")).resolves.toEqual({ success: true, data: undefined })

    expect(txMock.promoApplication.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
    )
    expect(txMock.pointLedgerEntry.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({
        playerId: "player-1",
        entryType: "grant_bonus",
        pointsDelta: 100,
        relatedSessionId: "session-1",
        relatedRuleId: "rule-1",
        idempotencyKey: "sys:achievement:player-1:application-1:rule-1:milestone:60",
        note: expect.stringMatching(/\[application:application-1\].*\[reward:milestone:60\].*\[session:session-1\]/),
      })],
      skipDuplicates: true,
    })
  })

  test("duplicate readback must match the exact business identity", async () => {
    arrangeAchievementEnd({
      id: "collision",
      playerId: "other-player",
      entryType: "grant_bonus",
      pointsDelta: 100,
      relatedSessionId: "session-old",
      relatedRuleId: "rule-1",
      idempotencyKey: "sys:achievement:player-1:application-1:rule-1:milestone:60",
      status: "pending",
      note: "[application:application-1] [reward:milestone:60] [session:session-old]",
    })

    const result = await endSession("session-1")

    expect(result.success).toBe(false)
    expect(result).toEqual(expect.objectContaining({ error: expect.stringContaining("一致") }))
  })

  test("missing duplicate readback and non-idempotency database errors fail closed", async () => {
    arrangeAchievementEnd()
    txMock.pointLedgerEntry.createMany.mockResolvedValue({ count: 0 })
    txMock.pointLedgerEntry.findUnique.mockResolvedValue(null)

    await expect(endSession("session-1")).resolves.toEqual(
      expect.objectContaining({ success: false, error: expect.stringContaining("一致") }),
    )

    vi.clearAllMocks()
    requireAuthMock.mockResolvedValue(admin)
    dbMock.$transaction.mockImplementation(
      async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock),
    )
    txMock.admin.findFirst.mockResolvedValue({ id: admin.id })
    txMock.session.updateMany.mockResolvedValue({ count: 1 })
    txMock.session.findUnique
      .mockResolvedValueOnce({ ...baseSession, status: "active" })
      .mockResolvedValueOnce(baseSession)
    txMock.unapprovedPointAllocation.findMany.mockResolvedValue([])
    txMock.promoApplication.findMany.mockResolvedValue([achievementApplication])
    txMock.session.findMany.mockResolvedValue([baseSession])
    txMock.pointLedgerEntry.createMany.mockRejectedValue(new Error("database unavailable"))

    await expect(endSession("session-1")).resolves.toEqual({
      success: false,
      error: "database unavailable",
    })
  })

  test("different promo applications keep independent reward keys", async () => {
    const rows = new Map<string, Record<string, unknown>>()
    let activeApplication = achievementApplication
    txMock.promoApplication.findMany.mockImplementation(async () => [activeApplication])
    txMock.session.findMany.mockResolvedValue([baseSession])
    txMock.pointLedgerEntry.createMany.mockImplementation(async ({ data }) => {
      const row = data[0]
      if (rows.has(row.idempotencyKey)) return { count: 0 }
      rows.set(row.idempotencyKey, { id: `reward-${rows.size + 1}`, ...row })
      return { count: 1 }
    })
    txMock.pointLedgerEntry.findUnique.mockImplementation(async ({ where }) =>
      rows.get(where.idempotencyKey),
    )
    txMock.session.findUnique
      .mockResolvedValueOnce({ ...baseSession, status: "active" })
      .mockResolvedValueOnce(baseSession)

    await endSession("session-1")

    activeApplication = { ...achievementApplication, id: "application-2" }
    txMock.session.findUnique
      .mockResolvedValueOnce({ ...baseSession, status: "active" })
      .mockResolvedValueOnce(baseSession)
    await endSession("session-1")

    expect([...rows.keys()]).toEqual([
      "sys:achievement:player-1:application-1:rule-1:milestone:60",
      "sys:achievement:player-1:application-2:rule-1:milestone:60",
    ])
  })

  test("parallel attempts for the same application/reward produce one logical row", async () => {
    const rows = new Map<string, Record<string, unknown>>()
    let transactionTail: Promise<unknown> = Promise.resolve()
    dbMock.$transaction.mockImplementation(
      (operation: (tx: typeof txMock) => Promise<unknown>) => {
        const current = transactionTail.then(() => operation(txMock))
        transactionTail = current.catch(() => undefined)
        return current
      },
    )
    txMock.promoApplication.findMany.mockResolvedValue([achievementApplication])
    txMock.session.findMany.mockResolvedValue([baseSession])
    txMock.session.findUnique.mockImplementation(async ({ include }) =>
      include?.room ? baseSession : { ...baseSession, status: "active" },
    )
    txMock.pointLedgerEntry.createMany.mockImplementation(async ({ data }) => {
      const row = data[0]
      if (rows.has(row.idempotencyKey)) return { count: 0 }
      rows.set(row.idempotencyKey, { id: "reward-only", ...row })
      return { count: 1 }
    })
    txMock.pointLedgerEntry.findUnique.mockImplementation(async ({ where }) =>
      rows.get(where.idempotencyKey),
    )

    await Promise.all(
      Array.from({ length: 20 }, () => endSession("session-1")),
    )

    expect(rows.size).toBe(1)
    expect(txMock.pointLedgerEntry.createMany).toHaveBeenCalledTimes(20)
  })

  test("only a dedicated system-recalc rejection is reactivated", async () => {
    arrangeAchievementEnd({
      id: "reward-system-rejected",
      playerId: "player-1",
      entryType: "grant_bonus",
      pointsDelta: 100,
      relatedSessionId: "session-old",
      relatedRuleId: "rule-1",
      idempotencyKey: "sys:achievement:player-1:application-1:rule-1:milestone:60",
      status: "rejected",
      note: "[application:application-1] [reward:milestone:60] [session:session-old]\n[system-recalc:session-old] [actor:admin:admin-old]",
    })

    await endSession("session-1")

    expect(txMock.pointLedgerEntry.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "reward-system-rejected", status: "rejected" },
        data: expect.not.objectContaining({ relatedSessionId: expect.anything() }),
      }),
    )
  })

  test("manual rejection is not reactivated automatically", async () => {
    arrangeAchievementEnd({
      id: "reward-1",
      playerId: "player-1",
      entryType: "grant_bonus",
      pointsDelta: 100,
      relatedRuleId: "rule-1",
      idempotencyKey: "sys:achievement:player-1:application-1:rule-1:milestone:60",
      status: "rejected",
      note: "[application:application-1] [reward:milestone:60] [session:session-old]\n[system-recalc:session-old] [actor:admin:admin-old]\n[system-reactivated:session-old]\n[manual-reject:admin:admin-old] 人手却下",
    })

    await endSession("session-1")

    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: "reward-1", status: "rejected" }) }),
    )
  })
})

describe("I-08 session recalculation", () => {
  const input = {
    sessionId: "session-1",
    startedAt: startedAt.toISOString(),
    endedAt: now.toISOString(),
    rateLabel: "1/2",
    rateAmountMinor: 100,
    currencyCode: "USD",
    totalPlayMinutes: 0,
    totalBreakMinutes: 0,
  }

  test("clientの金額・通貨が現行レートと異なる場合は書き込み前に停止する", async () => {
    arrangeRecalculationLedger({})
    txMock.rateOption.findFirst.mockResolvedValue({
      id: "rate-1",
      label: "1/2",
      amountMinor: 200,
      currencyCode: "USD",
    })

    const result = await updateSessionLog(input)

    expect(result).toEqual({
      success: false,
      error: "レート情報が更新されています。再読み込みしてください",
    })
    expect(txMock.session.update).not.toHaveBeenCalled()
  })

  test("pending credit is rejected without deleting it and keeps the original note", async () => {
    arrangeRecalculationLedger({ linked: [
      {
        id: "pending-1",
        playerId: "player-1",
        entryType: "grant",
        pointsDelta: 120,
        status: "pending",
        note: "[session:session-1] original",
      },
    ] })

    txMock.session.findUnique.mockResolvedValue(baseSession)

    await expect(updateSessionLog({ ...input, totalPlayMinutes: 60 })).resolves.toEqual({
      success: true,
      data: undefined,
    })

    expect(txMock.pointLedgerEntry.updateMany).toHaveBeenCalledWith({
      where: {
        id: "pending-1",
        status: "pending",
        entryType: { in: ["grant", "grant_bonus"] },
      },
      data: expect.objectContaining({
        status: "rejected",
        note: expect.stringMatching(/\[session:session-1\] original[\s\S]*\[system-recalc:/),
      }),
    })
    expect(txMock.pointLedgerEntry.createMany).not.toHaveBeenCalled()
  })

  test("a long pending note remains intact before the appended recalculation marker", async () => {
    const originalNote = `[application:application-1] ${"x".repeat(2_100)} tail-marker`
    arrangeRecalculationLedger({ linked: [
      {
        id: "pending-long-note",
        playerId: "player-1",
        entryType: "grant",
        pointsDelta: 120,
        status: "pending",
        note: originalNote,
      },
    ] })

    await updateSessionLog(input)

    const write = txMock.pointLedgerEntry.updateMany.mock.calls[0]?.[0]
    expect(write.data.note).toBe(
      `${originalNote}\n[system-recalc:session-1] [actor:admin:admin-1]`,
    )
  })

  test("confirmed ordinary grant stays untouched and rerun uses one idempotent opposite adjust", async () => {
    const original = {
      id: "grant-1",
      playerId: "player-1",
      entryType: "grant",
      pointsDelta: 120,
      status: "applied",
      note: "original immutable",
    }
    arrangeRecalculationLedger({ linked: [original] })
    let adjustment: Record<string, unknown> | null = null
    txMock.pointLedgerEntry.createMany.mockImplementation(async ({ data }) => {
      adjustment = { id: "adjust-1", ...data[0] }
      return { count: 1 }
    })
    txMock.pointLedgerEntry.findUnique.mockImplementation(async () => adjustment)
    calculatePlayerBalanceMock.mockResolvedValue(120)

    await expect(updateSessionLog(input)).resolves.toEqual({ success: true, data: undefined })

    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: "grant-1" }) }),
    )
    expect(txMock.pointLedgerEntry.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({
        entryType: "adjust",
        pointsDelta: -120,
        relatedSessionId: "session-1",
        idempotencyKey: "sys:session-recalc:session-1:original:grant-1",
        status: "applied",
      })],
      skipDuplicates: true,
    })
  })

  test("adjust rerun reads back the same key and appends only one logical row", async () => {
    const original = {
      id: "grant-rerun",
      playerId: "player-1",
      entryType: "grant",
      pointsDelta: 120,
      status: "applied",
      note: "immutable",
    }
    arrangeRecalculationLedger({ linked: [original] })
    let adjustment: Record<string, unknown> | null = null
    let insertedRows = 0
    txMock.pointLedgerEntry.createMany.mockImplementation(async ({ data }) => {
      if (adjustment) return { count: 0 }
      adjustment = { id: "adjust-rerun", ...data[0] }
      insertedRows += 1
      return { count: 1 }
    })
    txMock.pointLedgerEntry.findUnique.mockImplementation(async () => adjustment)
    calculatePlayerBalanceMock
      .mockResolvedValueOnce(120)
      .mockResolvedValue(0)

    await expect(updateSessionLog(input)).resolves.toEqual({ success: true, data: undefined })
    await expect(updateSessionLog(input)).resolves.toEqual({ success: true, data: undefined })

    expect(insertedRows).toBe(1)
    expect(txMock.pointLedgerEntry.createMany).toHaveBeenCalledTimes(1)
    expect(txMock.pointLedgerEntry.createMany.mock.calls.map(
      ([call]) => call.data[0].idempotencyKey,
    )).toEqual([
      "sys:session-recalc:session-1:original:grant-rerun",
    ])
  })

  test("unrelated later confirmed points do not invalidate an existing adjustment", async () => {
    const original = {
      id: "grant-rerun-unrelated",
      playerId: "player-1",
      entryType: "grant",
      pointsDelta: 100,
      status: "applied",
      note: "immutable",
    }
    arrangeRecalculationLedger({ linked: [original] })
    let adjustment: Record<string, unknown> | null = null
    txMock.pointLedgerEntry.createMany.mockImplementation(async ({ data }) => {
      if (adjustment) return { count: 0 }
      adjustment = { id: "adjust-rerun-unrelated", ...data[0] }
      return { count: 1 }
    })
    txMock.pointLedgerEntry.findUnique.mockImplementation(async () => adjustment)
    calculatePlayerBalanceMock
      .mockResolvedValueOnce(100)
      .mockResolvedValueOnce(20)

    await expect(updateSessionLog(input)).resolves.toEqual({ success: true, data: undefined })
    const immutableAdjustment = structuredClone(adjustment)
    await expect(updateSessionLog(input)).resolves.toEqual({ success: true, data: undefined })

    expect(adjustment).toEqual(immutableAdjustment)
    expect(txMock.pointLedgerEntry.createMany).toHaveBeenCalledTimes(1)
  })

  test("later same-session confirmed grant receives only its own exactly-once adjustment", async () => {
    const first = {
      id: "grant-rerun-first",
      playerId: "player-1",
      entryType: "grant",
      pointsDelta: 100,
      status: "applied",
      note: "first immutable",
    }
    const later = {
      id: "grant-rerun-later",
      playerId: "player-1",
      entryType: "grant",
      pointsDelta: 20,
      status: "applied",
      note: "later immutable",
    }
    const linked = [first]
    arrangeRecalculationLedger({ linked })
    const adjustments = new Map<string, Record<string, unknown>>()
    txMock.pointLedgerEntry.createMany.mockImplementation(async ({ data }) => {
      const row = data[0]
      if (adjustments.has(row.idempotencyKey)) return { count: 0 }
      adjustments.set(row.idempotencyKey, {
        id: `adjust-${adjustments.size + 1}`,
        ...row,
      })
      return { count: 1 }
    })
    txMock.pointLedgerEntry.findUnique.mockImplementation(async ({ where }) =>
      adjustments.get(where.idempotencyKey) ?? null,
    )
    calculatePlayerBalanceMock
      .mockResolvedValueOnce(100)
      .mockResolvedValueOnce(20)

    await expect(updateSessionLog(input)).resolves.toEqual({ success: true, data: undefined })
    const firstAdjustment = structuredClone(
      adjustments.get("sys:session-recalc:session-1:original:grant-rerun-first"),
    )
    linked.push(later)
    await expect(updateSessionLog(input)).resolves.toEqual({ success: true, data: undefined })

    expect(adjustments).toHaveLength(2)
    expect(adjustments.get(
      "sys:session-recalc:session-1:original:grant-rerun-first",
    )).toEqual(firstAdjustment)
    expect(adjustments.get(
      "sys:session-recalc:session-1:original:grant-rerun-later",
    )).toMatchObject({ pointsDelta: -20, balanceAfter: 0 })
    expect(txMock.pointLedgerEntry.createMany).toHaveBeenCalledTimes(2)
  })

  test("affected application lookup covers original and proposed dates deterministically", async () => {
    const proposed = "2026-08-27T10:00:00.000Z"

    await expect(updateSessionLog({ ...input, startedAt: proposed })).resolves.toEqual({
      success: true,
      data: undefined,
    })

    expect(txMock.promoApplication.findMany).toHaveBeenCalledWith({
      where: { playerId: "player-1" },
      select: { id: true, visitStartDate: true, visitEndDate: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    })
  })

  test("player lock後のfresh sessionをoriginal date/roomの権威として使う", async () => {
    dbMock.session.findUnique.mockResolvedValue({
      ...baseSession,
      startedAt: new Date("2026-08-01T10:00:00.000Z"),
    })
    txMock.session.findUnique.mockResolvedValue(baseSession)

    await updateSessionLog({ ...input, startedAt: "2026-08-27T10:00:00.000Z" })

    expect(lockPlayerBalanceMock.mock.invocationCallOrder[0]).toBeLessThan(
      txMock.session.findUnique.mock.invocationCallOrder[0],
    )
    expect(txMock.promoApplication.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { playerId: "player-1" } }),
    )
  })

  test("session-linked bonusを含む全rowのplayer不一致を全write前にfail-closeする", async () => {
    txMock.pointLedgerEntry.findMany.mockResolvedValueOnce([
      {
        id: "foreign-linked-bonus",
        playerId: "player-other",
        entryType: "grant_bonus",
        pointsDelta: 100,
        status: "pending",
        relatedSessionId: "session-1",
        note: "foreign",
      },
    ])

    const result = await updateSessionLog(input)

    expect(result.success).toBe(false)
    expect(result).toEqual(expect.objectContaining({ error: expect.stringContaining("player") }))
    expect(txMock.pointLedgerEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { relatedSessionId: "session-1" },
      }),
    )
    expect(txMock.session.update).not.toHaveBeenCalled()
    expect(txMock.sessionEvent.create).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.createMany).not.toHaveBeenCalled()
  })

  test("manual adjustmentでもsession-linked player不一致を全write前にfail-closeする", async () => {
    arrangeRecalculationLedger({
      linked: [{
        id: "foreign-linked-manual",
        playerId: "player-other",
        entryType: "grant_bonus",
        pointsDelta: 100,
        status: "applied",
        relatedSessionId: "session-1",
        note: "foreign",
      }],
    })

    const result = await updateSessionLog({ ...input, manualPointAdjustment: true })

    expect(result.success).toBe(false)
    expect(txMock.session.update).not.toHaveBeenCalled()
    expect(txMock.sessionEvent.create).not.toHaveBeenCalled()
  })

  test.each([
    ["deleted config", null],
    ["target drift", {
      ...achievementApplication.promotion,
      targetAllRooms: false,
      targetRoomIds: ["room-other"],
    }],
  ])("confirmed achievement is blocked despite %s", async (_label, promotion) => {
    txMock.promoApplication.findMany.mockResolvedValue([
      { ...achievementApplication, promotion },
    ])
    txMock.pointLedgerEntry.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "confirmed-drifted-bonus",
          playerId: "player-1",
          entryType: "grant_bonus",
          pointsDelta: 100,
          relatedSessionId: "session-old",
          relatedRuleId: "rule-1",
          idempotencyKey:
            "sys:achievement:player-1:application-1:rule-1:milestone:60",
          status: "applied",
          note:
            "[application:application-1] [reward:milestone:60] [session:session-old]\nhuman text",
        },
      ])

    const result = await updateSessionLog(input)

    expect(result.success).toBe(false)
    expect(txMock.session.update).not.toHaveBeenCalled()
  })

  test.each([
    ["confirmed", "applied"],
    ["pending", "pending"],
  ])("current application date drift cannot hide an other-session %s achievement", async (_label, status) => {
    txMock.promoApplication.findMany.mockResolvedValue([{
      ...achievementApplication,
      visitStartDate: "2026-09-10",
      visitEndDate: "2026-09-20",
    }])
    arrangeRecalculationLedger({
      bonuses: [{
        id: `drifted-${status}`,
        playerId: "player-1",
        entryType: "grant_bonus",
        pointsDelta: 100,
        relatedSessionId: "session-old",
        relatedRuleId: "rule-1",
        idempotencyKey:
          "sys:achievement:player-1:application-1:rule-1:milestone:60",
        status,
        note:
          "[application:application-1] [reward:milestone:60] [session:session-old]",
      }],
    })

    const result = await updateSessionLog(input)

    expect(result.success).toBe(false)
    expect(txMock.session.update).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
  })

  test("all player bonus lookup and strict first-line provenance reject human-text marker forgery", async () => {
    txMock.promoApplication.findMany.mockResolvedValue([achievementApplication])
    txMock.pointLedgerEntry.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "forged-header",
          playerId: "player-1",
          entryType: "grant_bonus",
          pointsDelta: 100,
          relatedSessionId: "session-old",
          relatedRuleId: "rule-1",
          idempotencyKey:
            "sys:achievement:player-1:application-1:rule-1:milestone:60",
          status: "pending",
          note:
            "human title [application:application-1] [reward:milestone:60] [session:session-old]",
        },
      ])

    const result = await updateSessionLog(input)

    expect(result.success).toBe(false)
    expect(txMock.pointLedgerEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { playerId: "player-1", entryType: "grant_bonus" },
      }),
    )
    expect(txMock.session.update).not.toHaveBeenCalled()
  })

  test("recalculation keeps a confirmed original out of the expiry update", async () => {
    const original = {
      id: "grant-protected",
      playerId: "player-1",
      entryType: "grant",
      pointsDelta: 60,
      status: "applied",
      note: "immutable",
    }
    arrangeRecalculationLedger({ linked: [original] })
    txMock.pointLedgerEntry.findUnique.mockResolvedValue({
      id: "adjust-protected",
      playerId: "player-1",
      entryType: "adjust",
      pointsDelta: -60,
      relatedSessionId: "session-1",
      idempotencyKey: "sys:session-recalc:session-1:original:grant-protected",
      status: "applied",
      balanceAfter: 40,
      approvedByActorType: "admin",
      approvedByActorId: "admin-1",
      approvedAt: now,
      createdByActorType: "admin",
      createdByActorId: "admin-1",
      effectiveAt: now,
      note:
        "[system-recalc:session-1] [original-entry:grant-protected] " +
        "[actor:admin:admin-1] [balance-after:40]",
    })
    txMock.session.findUnique.mockResolvedValue(baseSession)
    calculatePlayerBalanceMock.mockResolvedValue(40)

    await expect(updateSessionLog({ ...input, totalPlayMinutes: 60 })).resolves.toEqual({
      success: true,
      data: undefined,
    })

    expect(txMock.pointLedgerEntry.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { notIn: ["grant-protected"] } }),
        data: expect.objectContaining({ expiresAt: expect.any(Date) }),
      }),
    )
  })

  test("confirmed ordinary expiring exactly at recalculationAsOf fails closed before any write", async () => {
    arrangeRecalculationLedger({ linked: [
      {
        id: "grant-expired",
        playerId: "player-1",
        entryType: "grant",
        pointsDelta: 60,
        expiresAt: now,
        status: "applied",
        note: "expired immutable",
      },
    ] })
    calculatePlayerBalanceMock.mockResolvedValue(1_000)

    const result = await updateSessionLog(input)

    expect(result.success).toBe(false)
    expect(result).toEqual(expect.objectContaining({ error: expect.stringContaining("有効期限") }))
    expect(txMock.session.update).not.toHaveBeenCalled()
    expect(txMock.sessionEvent.updateMany).not.toHaveBeenCalled()
    expect(txMock.sessionEvent.create).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.createMany).not.toHaveBeenCalled()
  })

  test("confirmed ordinary expiring one millisecond after recalculationAsOf is allowed", async () => {
    const original = {
      id: "grant-boundary-active",
      playerId: "player-1",
      entryType: "grant",
      pointsDelta: 60,
      expiresAt: new Date(now.getTime() + 1),
      status: "applied",
      note: "boundary active",
    }
    arrangeRecalculationLedger({ linked: [original] })
    let adjustment: Record<string, unknown> | null = null
    txMock.pointLedgerEntry.createMany.mockImplementation(async ({ data }) => {
      adjustment = { id: "adjust-boundary-active", ...data[0] }
      return { count: 1 }
    })
    txMock.pointLedgerEntry.findUnique.mockImplementation(async () => adjustment)
    calculatePlayerBalanceMock.mockResolvedValue(60)

    await expect(updateSessionLog(input)).resolves.toEqual({
      success: true,
      data: undefined,
    })

    expect(txMock.pointLedgerEntry.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({
        idempotencyKey:
          "sys:session-recalc:session-1:original:grant-boundary-active",
        balanceAfter: 0,
      })],
      skipDuplicates: true,
    })
  })

  test("non-positive confirmed ordinary entry fails closed before any transaction write", async () => {
    arrangeRecalculationLedger({
      linked: [{
        id: "grant-negative",
        playerId: "player-1",
        entryType: "grant",
        pointsDelta: -10,
        expiresAt: new Date(now.getTime() + 60_000),
        status: "applied",
        note: "invalid ordinary grant",
      }],
    })

    const result = await updateSessionLog(input)

    expect(result.success).toBe(false)
    expect(txMock.session.update).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.createMany).not.toHaveBeenCalled()
  })

  test("confirmed compensation fails before writes when authoritative balance is one point short", async () => {
    arrangeRecalculationLedger({ linked: [
      {
        id: "grant-insufficient",
        playerId: "player-1",
        entryType: "grant",
        pointsDelta: 120,
        expiresAt: new Date(now.getTime() + 60_000),
        status: "applied",
        note: "immutable",
      },
    ] })
    calculatePlayerBalanceMock.mockResolvedValue(119)

    const result = await updateSessionLog(input)

    expect(result.success).toBe(false)
    expect(result).toEqual(expect.objectContaining({ error: expect.stringContaining("残高") }))
    expect(txMock.session.update).not.toHaveBeenCalled()
    expect(txMock.sessionEvent.updateMany).not.toHaveBeenCalled()
    expect(txMock.sessionEvent.create).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.createMany).not.toHaveBeenCalled()
  })

  test("authoritative balance exactly equal to compensation total is allowed", async () => {
    const original = {
      id: "grant-exact-balance",
      playerId: "player-1",
      entryType: "grant",
      pointsDelta: 120,
      expiresAt: new Date(now.getTime() + 60_000),
      status: "applied",
      note: "immutable",
    }
    let adjustment: Record<string, unknown> | null = null
    arrangeRecalculationLedger({ linked: [original] })
    txMock.pointLedgerEntry.createMany.mockImplementation(async ({ data }) => {
      adjustment = { id: "adjust-exact-balance", ...data[0] }
      return { count: 1 }
    })
    txMock.pointLedgerEntry.findUnique.mockImplementation(async () => adjustment)
    calculatePlayerBalanceMock.mockResolvedValue(120)

    await expect(updateSessionLog(input)).resolves.toEqual({ success: true, data: undefined })

    expect(txMock.pointLedgerEntry.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({
        pointsDelta: -120,
        balanceAfter: 0,
        approvedAt: now,
        effectiveAt: now,
      })],
      skipDuplicates: true,
    })
    expect(calculatePlayerBalanceMock).toHaveBeenCalledTimes(1)
  })

  test.each([
    ["unsafe balanceAfter", { balanceAfter: -1 }],
    ["row-only balanceAfter tampering", { balanceAfter: 999 }],
    ["note-only balanceAfter tampering", {
      note:
        "[system-recalc:session-1] [original-entry:grant-collision] " +
        "[actor:admin:admin-1] [balance-after:999]",
    }],
    ["actor mismatch", { approvedByActorId: "admin-other" }],
    ["timestamp mismatch", { effectiveAt: new Date(now.getTime() - 1) }],
    ["non-canonical marker", { note: "prefix [original-entry:grant-collision]" }],
  ])("existing adjust collision with %s fails before writes", async (_label, mutation) => {
    const original = {
      id: "grant-collision",
      playerId: "player-1",
      entryType: "grant",
      pointsDelta: 120,
      expiresAt: new Date(now.getTime() + 60_000),
      status: "applied",
      note: "immutable",
    }
    arrangeRecalculationLedger({ linked: [original] })
    calculatePlayerBalanceMock.mockResolvedValue(0)
    txMock.pointLedgerEntry.findUnique.mockResolvedValue({
      id: "adjust-collision",
      playerId: "player-1",
      entryType: "adjust",
      pointsDelta: -120,
      balanceAfter: 0,
      relatedSessionId: "session-1",
      idempotencyKey: "sys:session-recalc:session-1:original:grant-collision",
      status: "applied",
      approvedByActorType: "admin",
      approvedByActorId: "admin-1",
      approvedAt: now,
      createdByActorType: "admin",
      createdByActorId: "admin-1",
      effectiveAt: now,
      note:
        "[system-recalc:session-1] [original-entry:grant-collision] " +
        "[actor:admin:admin-1] [balance-after:0]",
      ...mutation,
    })

    const result = await updateSessionLog(input)

    expect(result.success).toBe(false)
    expect(txMock.session.update).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.createMany).not.toHaveBeenCalled()
  })

  test.each([
    ["applied achievement", {
      id: "bonus-1",
      playerId: "player-1",
      entryType: "grant_bonus",
      relatedRuleId: "rule-1",
      status: "applied",
      note: "[application:application-1] [reward:milestone:60] [session:session-1]",
    }],
    ["legacy unknown", {
      id: "legacy-1",
      playerId: "player-1",
      entryType: "grant_bonus",
      relatedRuleId: "rule-1",
      status: "pending",
      note: "legacy reward without application provenance",
    }],
  ])("%s fails closed before session/ledger writes", async (_label, achievement) => {
    txMock.promoApplication.findMany.mockResolvedValue([achievementApplication])
    arrangeRecalculationLedger({
      linked: achievement.note.includes("session:session-1") ? [achievement] : [],
      bonuses: [achievement],
    })

    const result = await updateSessionLog(input)

    expect(result.success).toBe(false)
    expect(txMock.session.update).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.createMany).not.toHaveBeenCalled()
  })

  test.each([
    ["unkeyed rejected legacy", {
      id: "legacy-rejected",
      playerId: "player-1",
      entryType: "grant_bonus",
      relatedSessionId: "session-old",
      relatedRuleId: "rule-1",
      idempotencyKey: null,
      status: "rejected",
      note: "[application:application-1] [reward:milestone:60] [session:session-old]",
    }],
    ["application/rule mismatch", {
      id: "rule-mismatch",
      playerId: "player-1",
      entryType: "grant_bonus",
      relatedSessionId: "session-old",
      relatedRuleId: "rule-other",
      idempotencyKey: null,
      status: "pending",
      note: "[application:application-1] [reward:milestone:60] [session:session-old]",
    }],
  ])("%s fails closed before session/ledger writes", async (_label, achievement) => {
    txMock.promoApplication.findMany.mockResolvedValue([achievementApplication])
    arrangeRecalculationLedger({ bonuses: [achievement] })

    const result = await updateSessionLog(input)

    expect(result.success).toBe(false)
    expect(txMock.session.update).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.createMany).not.toHaveBeenCalled()
  })

  test("session-linked legacy achievement is included in fail-closed lookup even if application config is missing", async () => {
    txMock.promoApplication.findMany.mockResolvedValue([])
    const legacyBonus = {
        id: "legacy-session-bonus",
        playerId: "player-1",
        entryType: "grant_bonus",
        relatedSessionId: "session-1",
        relatedRuleId: "rule-deleted",
        status: "pending",
        note: "legacy without application",
      }
    arrangeRecalculationLedger({ linked: [legacyBonus], bonuses: [legacyBonus] })

    const result = await updateSessionLog(input)

    expect(result.success).toBe(false)
    expect(txMock.pointLedgerEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { playerId: "player-1", entryType: "grant_bonus" } }),
    )
    expect(txMock.session.update).not.toHaveBeenCalled()
  })

  test("affected pending achievement is system-rejected then conflict-safely reactivated", async () => {
    const reward = {
      id: "bonus-pending",
      playerId: "player-1",
      entryType: "grant_bonus",
      pointsDelta: 100,
      relatedSessionId: "session-old",
      relatedRuleId: "rule-1",
      idempotencyKey: "sys:achievement:player-1:application-1:rule-1:milestone:60",
      status: "pending",
      note: "[application:application-1] [reward:milestone:60] [session:session-old]",
    }
    txMock.promoApplication.findMany.mockResolvedValue([achievementApplication])
    txMock.pointLedgerEntry.findMany.mockImplementation(async ({ where }) => {
      if (where.entryType === "grant_bonus") return [reward]
      return []
    })
    txMock.session.findUnique.mockResolvedValue(baseSession)
    txMock.session.findMany.mockResolvedValue([baseSession])
    txMock.pointLedgerEntry.createMany.mockResolvedValue({ count: 0 })
    txMock.pointLedgerEntry.findUnique.mockImplementation(async () => reward)
    txMock.pointLedgerEntry.updateMany.mockImplementation(async ({ where, data }) => {
      if (where.id === reward.id) Object.assign(reward, data)
      return { count: 1 }
    })

    await expect(updateSessionLog({ ...input, totalPlayMinutes: 120 })).resolves.toEqual({
      success: true,
      data: undefined,
    })

    expect(txMock.pointLedgerEntry.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: "bonus-pending", status: "pending" }),
        data: expect.objectContaining({
          status: "rejected",
          note: expect.stringContaining("[system-recalc:session-1]"),
        }),
      }),
    )
    expect(txMock.pointLedgerEntry.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "bonus-pending", status: "rejected" },
        data: expect.not.objectContaining({ relatedSessionId: expect.anything() }),
      }),
    )
    expect(reward.relatedSessionId).toBe("session-old")
  })

  test("ledger fault is returned from the same transaction boundary", async () => {
    const persisted = {
      playMinutes: 120,
      eventCount: 0,
      ledgerStatus: "pending",
    }
    dbMock.$transaction.mockImplementation(
      async (operation: (tx: typeof txMock) => Promise<unknown>) => {
        const snapshot = { ...persisted }
        try {
          return await operation(txMock)
        } catch (error) {
          Object.assign(persisted, snapshot)
          throw error
        }
      },
    )
    txMock.session.update.mockImplementation(async ({ data }) => {
      persisted.playMinutes = data.totalPlayMinutes
      return baseSession
    })
    txMock.sessionEvent.create.mockImplementation(async () => {
      persisted.eventCount += 1
      return { id: "event-fault" }
    })
    arrangeRecalculationLedger({ linked: [
      {
        id: "pending-fault",
        playerId: "player-1",
        entryType: "grant",
        pointsDelta: 60,
        status: "pending",
        note: "original",
      },
    ] })
    txMock.pointLedgerEntry.updateMany.mockImplementationOnce(async () => {
      persisted.ledgerStatus = "rejected"
      throw new Error("ledger fault")
    })

    await expect(updateSessionLog(input)).resolves.toEqual({
      success: false,
      error: "ledger fault",
    })
    expect(dbMock.$transaction).toHaveBeenCalledTimes(1)
    expect(txMock.session.update).toHaveBeenCalledTimes(1)
    expect(persisted).toEqual({
      playMinutes: 120,
      eventCount: 0,
      ledgerStatus: "pending",
    })
  })
})
