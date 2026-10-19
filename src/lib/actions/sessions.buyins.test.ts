import { afterEach, expect, test, vi } from "vitest"

const requireAdminMock = vi.hoisted(() => vi.fn())
const lockPlayerBalanceMock = vi.hoisted(() => vi.fn())
const calculatePlayerBalanceMock = vi.hoisted(() => vi.fn())
const requireAuthMock = vi.hoisted(() => vi.fn())
const txMock = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  session: { findUnique: vi.fn() },
  sessionBuyin: { findUnique: vi.fn(), updateMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
  promoApplication: { findMany: vi.fn() },
  pointLedgerEntry: { create: vi.fn() },
}))
const dbMock = vi.hoisted(() => ({
  $transaction: vi.fn(),
  sessionBuyin: { findMany: vi.fn() },
  promoApplication: { findMany: vi.fn() },
  pointLedgerEntry: { findMany: vi.fn() },
}))

vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: requireAdminMock,
  requireAuth: requireAuthMock,
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))
vi.mock("@/lib/points/balance", () => ({
  lockPlayerBalance: lockPlayerBalanceMock,
  calculatePlayerBalance: calculatePlayerBalanceMock,
}))

import { getAdminSessionBuyins, requestSessionBuyin, reviewSessionBuyin } from "@/lib/actions/sessions"

afterEach(() => { vi.useRealTimers() })

test("同じバイインを2回承認しても設定ポイントを承認時に1回だけ確定する", async () => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  const now = new Date("2026-09-28T12:00:00.000Z")
  vi.setSystemTime(now)
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  calculatePlayerBalanceMock.mockResolvedValue(100)
  const buyin = {
    id: "buyin-1",
    sessionId: "session-1",
    playerId: "player-1",
    status: "pending",
    occurredAt: new Date("2026-09-27T16:30:00.000Z"),
    rateLabel: "10/20",
    session: {
      id: "session-1",
      playerId: "player-1",
      roomId: "room-1",
      // UTCでは前日だが、店舗現地時間では訪問初日のセッション。
      startedAt: new Date("2026-09-27T16:00:00.000Z"),
      room: { countryId: "taiwan", country: { timezone: "Asia/Taipei" } },
    },
  }
  txMock.sessionBuyin.findUnique.mockImplementation(async () => ({ ...buyin }))
  txMock.sessionBuyin.updateMany.mockImplementation(async ({ where, data }) => {
    if (buyin.status !== where.status) return { count: 0 }
    buyin.status = data.status
    return { count: 1 }
  })
  const application = {
    id: "application-1",
    countryId: "taiwan",
    promotion: {
      id: "promo-1",
      kind: "promo",
      title: "時限式キャッシュ",
      status: "active",
      targetAllRooms: false,
      targetRoomIds: ["room-1"],
      pointCampaign: {
        status: "active",
        startDate: "2026-09-28",
        endDate: "2026-09-30",
        rules: [{ id: "rule-1", type: "per_buyin", params: { pointsPerBuyin: 250 } }],
      },
    },
  }
  // 重複した申込が返っても、同一プロモの付与は1回だけ。
  txMock.promoApplication.findMany.mockResolvedValue([application, { ...application, id: "application-2" }])
  dbMock.$transaction.mockImplementation(async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock))

  await expect(reviewSessionBuyin({ buyinId: buyin.id, status: "approved" })).resolves.toEqual({ success: true, data: undefined })
  await expect(reviewSessionBuyin({ buyinId: buyin.id, status: "approved" })).resolves.toEqual({ success: true, data: undefined })

  expect(requireAdminMock).toHaveBeenCalledTimes(2)
  expect(txMock.sessionBuyin.updateMany).toHaveBeenCalledWith({
    where: { id: "buyin-1", status: "pending" },
    data: { status: "approved", reviewedByAdminId: "admin-1", reviewedAt: now },
  })
  expect(txMock.promoApplication.findMany).toHaveBeenCalledTimes(1)
  expect(txMock.promoApplication.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: {
      playerId: "player-1", adminStatus: { in: ["approved", "ended"] }, promotionId: { not: null },
      visitStartDate: { lte: "2026-09-28" }, visitEndDate: { gte: "2026-09-28" },
    },
  }))
  expect(txMock.pointLedgerEntry.create).toHaveBeenCalledTimes(1)
  expect(txMock.pointLedgerEntry.create).toHaveBeenCalledWith({ data: expect.objectContaining({
    playerId: "player-1",
    entryType: "grant",
    pointsDelta: 250,
    balanceAfter: 350,
    relatedSessionId: "session-1",
    relatedRuleId: "rule-1",
    idempotencyKey: "sys:buyin:buyin-1:promo-1",
    status: "applied",
    approvedByActorId: "admin-1",
    approvedAt: now,
    effectiveAt: now,
  }) })
  expect(dbMock.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" })
})

test.each([
  ["33000", 200, "rule-33000"],
  ["6600", 50, "rule-6600"],
  [" 2-5 ", 25, "rule-2-5"],
  ["55000", 10, "rule-other"],
])("バイインのレート %s には、そのレートの設定 %ipt を付与する（無ければその他のレート）", async (rateLabel, points, ruleId) => {
  vi.resetAllMocks()
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  calculatePlayerBalanceMock.mockResolvedValue(0)
  const buyin = {
    id: "buyin-rate",
    sessionId: "session-1",
    playerId: "player-1",
    status: "pending",
    occurredAt: new Date("2026-09-28T03:00:00.000Z"),
    rateLabel,
    session: {
      id: "session-1",
      playerId: "player-1",
      roomId: "room-1",
      startedAt: new Date("2026-09-28T02:00:00.000Z"),
      room: { countryId: "taiwan", country: { timezone: "Asia/Taipei" } },
    },
  }
  txMock.sessionBuyin.findUnique.mockResolvedValue(buyin)
  txMock.sessionBuyin.updateMany.mockResolvedValue({ count: 1 })
  txMock.promoApplication.findMany.mockResolvedValue([{
    id: "application-1",
    countryId: "taiwan",
    promotion: {
      id: "promo-1",
      kind: "promo",
      title: "winwin 時限式",
      status: "active",
      targetAllRooms: true,
      targetRoomIds: [],
      pointCampaign: {
        status: "active",
        startDate: "2026-09-01",
        endDate: "2026-09-30",
        rules: [
          { id: "rule-other", type: "per_buyin", targetRateLabels: [], params: { pointsPerBuyin: 10 } },
          { id: "rule-33000", type: "per_buyin", targetRateLabels: ["33000"], params: { pointsPerBuyin: 200 } },
          { id: "rule-6600", type: "per_buyin", targetRateLabels: ["6600"], params: { pointsPerBuyin: 50 } },
          { id: "rule-2-5", type: "per_buyin", targetRateLabels: ["2-5"], params: { pointsPerBuyin: 25 } },
        ],
      },
    },
  }])
  dbMock.$transaction.mockImplementation(async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock))

  await expect(reviewSessionBuyin({ buyinId: buyin.id, status: "approved" })).resolves.toEqual({ success: true, data: undefined })
  expect(txMock.pointLedgerEntry.create).toHaveBeenCalledTimes(1)
  expect(txMock.pointLedgerEntry.create).toHaveBeenCalledWith({ data: expect.objectContaining({ pointsDelta: points, relatedRuleId: ruleId }) })
})

test("一覧には、承認待ちは承認で付与されるポイント、承認済みは付与済みのポイントを出す", async () => {
  vi.resetAllMocks()
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  const session = {
    id: "session-1",
    playerId: "player-1",
    roomId: "room-1",
    startedAt: new Date("2026-09-30T02:00:00.000Z"),
    player: { screenName: "Kenya", realNameAlpha: null, email: "player@example.com" },
    room: { name: "Win Win Poker", countryId: "taiwan", country: { timezone: "Asia/Taipei" } },
    _count: { buyins: 1 },
  }
  const row = (id: string, status: string, rateLabel: string) => ({
    id, status, rateLabel, sessionId: "session-1", playerId: "player-1",
    occurredAt: new Date("2026-09-30T02:10:00.000Z"), rateAmountMinor: 33000, currencyCode: "TWD", session,
  })
  dbMock.sessionBuyin.findMany.mockResolvedValue([
    row("buyin-pending", "pending", "33000"),
    row("buyin-no-rule", "pending", "55000"),
    row("buyin-approved", "approved", "33000"),
    row("buyin-rejected", "rejected", "33000"),
  ])
  dbMock.promoApplication.findMany.mockResolvedValue([{
    id: "application-1",
    countryId: "taiwan",
    promotion: {
      id: "promo-1", kind: "promo", title: "winwin 時限式", status: "active", targetAllRooms: false, targetRoomIds: ["room-1"],
      pointCampaign: {
        status: "active", startDate: "2026-09-01", endDate: "2026-12-31",
        rules: [{ id: "rule-33000", type: "per_buyin", targetRateLabels: ["33000"], params: { pointsPerBuyin: 200 } }],
      },
    },
  }])
  dbMock.pointLedgerEntry.findMany.mockResolvedValue([{ idempotencyKey: "sys:buyin:buyin-approved:promo-1", pointsDelta: 200 }])

  const result = await getAdminSessionBuyins()

  expect(result.map((item) => [item.id, item.points])).toEqual([
    ["buyin-pending", 200],
    ["buyin-no-rule", 0],
    ["buyin-approved", 200],
    ["buyin-rejected", 0],
  ])
})

test.each([
  ["33000", true],
  ["50/100", false],
])("バイイン申請は、今のレート %s にバイインの特典が当たる時だけ受け付ける (%s)", async (rateLabel, accepted) => {
  vi.resetAllMocks()
  requireAuthMock.mockResolvedValue({ id: "player-1", role: "player" })
  txMock.session.findUnique.mockResolvedValue({
    id: "session-1", playerId: "player-1", status: "active", roomId: "room-1", events: [],
    startedAt: new Date("2026-09-30T02:00:00.000Z"),
    currentRateLabel: rateLabel, currentRateAmountMinor: 100, currentCurrencyCode: "TWD",
    room: { countryId: "taiwan", country: { timezone: "Asia/Taipei" } },
  })
  txMock.sessionBuyin.findFirst.mockResolvedValue(null)
  txMock.promoApplication.findMany.mockResolvedValue([{
    id: "application-1",
    countryId: "taiwan",
    promotion: {
      id: "promo-1", kind: "promo", title: "winwin 時限式", status: "active", targetAllRooms: false, targetRoomIds: ["room-1"],
      pointCampaign: {
        status: "active", startDate: "2026-09-01", endDate: "2026-12-31",
        rules: [
          { id: "rule-33000", type: "per_buyin", targetRateLabels: ["33000"], params: { pointsPerBuyin: 200 } },
          { id: "rule-hourly", type: "continuous", targetRateLabels: [], params: { minutesPerPoint: 60, pointsPerUnit: 50 } },
        ],
      },
    },
  }])
  dbMock.$transaction.mockImplementation(async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock))

  const result = await requestSessionBuyin("session-1")

  if (accepted) {
    expect(result).toEqual({ success: true, data: undefined })
    expect(txMock.sessionBuyin.create).toHaveBeenCalledWith({ data: expect.objectContaining({ sessionId: "session-1", rateLabel: "33000", status: "pending" }) })
  } else {
    expect(result).toEqual({ success: false, error: "この稼働はバイイン申請の対象ではありません" })
    expect(txMock.sessionBuyin.create).not.toHaveBeenCalled()
  }
})

test.each([
  [3, true, 3],
  [5, false, 0],
  [0, false, 0],
])("バイインの数 %i は %s（作る申請は %i 件）", async (count, accepted, created) => {
  vi.resetAllMocks()
  requireAuthMock.mockResolvedValue({ id: "player-1", role: "player" })
  txMock.session.findUnique.mockResolvedValue({
    id: "session-1", playerId: "player-1", status: "active", roomId: "room-1", events: [],
    startedAt: new Date("2026-09-30T02:00:00.000Z"),
    currentRateLabel: "33000", currentRateAmountMinor: 33000, currentCurrencyCode: "TWD",
    room: { countryId: "taiwan", country: { timezone: "Asia/Taipei" } },
  })
  txMock.sessionBuyin.findFirst.mockResolvedValue(null)
  txMock.promoApplication.findMany.mockResolvedValue([{
    id: "application-1",
    countryId: "taiwan",
    promotion: {
      id: "promo-1", kind: "promo", title: "winwin 時限式", status: "active", targetAllRooms: false, targetRoomIds: ["room-1"],
      pointCampaign: {
        status: "active", startDate: "2026-09-01", endDate: "2026-12-31",
        rules: [{ id: "rule-33000", type: "per_buyin", targetRateLabels: ["33000"], params: { pointsPerBuyin: 200 } }],
      },
    },
  }])
  dbMock.$transaction.mockImplementation(async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock))

  const result = await requestSessionBuyin("session-1", count)

  expect(result.success).toBe(accepted)
  expect(txMock.sessionBuyin.create).toHaveBeenCalledTimes(created)
})
