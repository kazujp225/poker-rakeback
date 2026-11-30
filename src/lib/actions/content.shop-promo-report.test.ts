import { beforeEach, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  requireShopStaff: vi.fn(),
  contentFindFirst: vi.fn(),
  contentFindUnique: vi.fn(),
  contentFindMany: vi.fn(),
  sessionFindMany: vi.fn(),
  ledgerGroupBy: vi.fn(),
  roomFindUnique: vi.fn(),
}))

vi.mock("@/lib/db", () => ({
  db: {
    contentItem: { findFirst: mocks.contentFindFirst, findUnique: mocks.contentFindUnique, findMany: mocks.contentFindMany },
    session: { findMany: mocks.sessionFindMany },
    pointLedgerEntry: { groupBy: mocks.ledgerGroupBy },
    pokerRoom: { findUnique: mocks.roomFindUnique, findMany: vi.fn(async () => []) },
    contentSection: { findMany: vi.fn(async () => []) },
    pokerTable: { findMany: vi.fn(async () => []) },
    rateOption: { findMany: vi.fn(async () => []) },
  },
}))
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: vi.fn(),
  requireAuth: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: mocks.requireShopStaff,
  requireShopContext: vi.fn(),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import { getShopCombinedPromoReportData, getShopPromoReportData, getShopPromoReports } from "@/lib/actions/content"

const promoRow = {
  id: "promo-1",
  kind: "promo",
  title: "会員限定特典",
  createdAt: new Date("2026-09-01T00:00:00Z"),
  updatedAt: new Date("2026-09-01T00:00:00Z"),
  targetAllRooms: false,
  targetRoomIds: ["room-a", "room-b"],
  pointCampaign: { rules: [] },
  promoApplications: [{ playerId: "player-1", visitStartDate: "2026-09-01", visitEndDate: "2026-09-30" }],
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.requireShopStaff.mockResolvedValue({ id: "staff-1", role: "shop_staff", scopeId: "room-a" })
  mocks.roomFindUnique.mockResolvedValue({ name: "Room A" })
  mocks.sessionFindMany.mockResolvedValue([])
  mocks.ledgerGroupBy.mockResolvedValue([])
})

test("自店舗が対象のプロモだけを、自店舗が対象の条件で探す", async () => {
  mocks.contentFindFirst.mockResolvedValue(null)
  await expect(getShopPromoReportData("promo-other")).resolves.toBeNull()
  expect(mocks.contentFindFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({
      id: "promo-other",
      OR: [{ targetAllRooms: true }, { targetRoomIds: { has: "room-a" } }],
    }),
  }))
  expect(mocks.sessionFindMany).not.toHaveBeenCalled()
})

test("レポートは自店舗の稼働だけを読み、他店舗の達成ボーナスを足さない", async () => {
  mocks.contentFindFirst.mockResolvedValue(promoRow)
  mocks.contentFindUnique.mockResolvedValue(promoRow)
  const result = await getShopPromoReportData("promo-1")
  expect(result?.promo).toMatchObject({ id: "promo-1", title: "会員限定特典", roomName: "Room A" })
  expect(mocks.sessionFindMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ roomId: "room-a" }),
  }))
  expect(mocks.ledgerGroupBy).not.toHaveBeenCalled()
})

test("一覧は自店舗が対象で承認済み申込がある特典だけ", async () => {
  mocks.contentFindMany.mockResolvedValue([
    { id: "promo-1", title: "特典", status: "active", _count: { promoApplications: 3 } },
  ])
  await expect(getShopPromoReports()).resolves.toEqual([
    { id: "promo-1", title: "特典", status: "active", approvedApplications: 3 },
  ])
  expect(mocks.contentFindMany).toHaveBeenCalledWith(expect.objectContaining({
    where: {
      kind: "promo",
      OR: [{ targetAllRooms: true }, { targetRoomIds: { has: "room-a" } }],
      promoApplications: { some: { adminStatus: { in: ["approved", "ended"] } } },
    },
  }))
})

test("店舗スタッフでなければ見られない", async () => {
  mocks.requireShopStaff.mockRejectedValue(new Error("この操作の権限がありません"))
  await expect(getShopPromoReportData("promo-1")).rejects.toThrow("この操作の権限がありません")
  await expect(getShopPromoReports()).rejects.toThrow("この操作の権限がありません")
  await expect(getShopCombinedPromoReportData()).rejects.toThrow("この操作の権限がありません")
  expect(mocks.contentFindMany).not.toHaveBeenCalled()
})

function sessionRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "session-1", playerId: "player-1",
    startedAt: new Date("2026-09-02T03:00:00Z"), endedAt: new Date("2026-09-02T06:00:00Z"),
    totalPlayMinutes: 180,
    player: { realNameAlpha: "TARO", screenName: "taro" },
    room: { name: "Room A", country: { timezone: "Asia/Tokyo" } },
    ledger: [{ pointsDelta: 125, note: null, status: "applied" }],
    events: [
      { eventType: "start", occurredAt: new Date("2026-09-02T03:00:00Z"), rateLabel: "1/2" },
      { eventType: "transfer", occurredAt: new Date("2026-09-02T04:00:00Z"), rateLabel: "2/5" },
      { eventType: "end", occurredAt: new Date("2026-09-02T06:00:00Z"), rateLabel: "2/5" },
    ],
    ...overrides,
  }
}

test("統合レポートは特典名・付与方式・変更レートを保ち、自店舗の全特典を読む", async () => {
  const timedPromo = { ...promoRow, id: "promo-2", title: "バイイン特典", pointCampaign: { rules: [{ id: "rate-rule", type: "per_buyin", status: "active", params: { pointsPerBuyin: 125 } }] } }
  mocks.contentFindMany.mockResolvedValue([promoRow, timedPromo])
  mocks.contentFindUnique.mockImplementation(async ({ where }) => where.id === "promo-1" ? promoRow : timedPromo)
  mocks.sessionFindMany.mockResolvedValue([sessionRecord()])
  const result = await getShopCombinedPromoReportData()
  expect(result.roomName).toBe("Room A")
  expect(result.records).toHaveLength(2)
  expect(result.records[0]).toMatchObject({ promoId: "promo-1", promoTitle: "会員限定特典", pointGrantType: null, rateLabel: "1/2 12:00-13:00 (1.00h) → 2/5 13:00-15:00 (2.00h)" })
  expect(result.records[1]).toMatchObject({ promoId: "promo-2", promoTitle: "バイイン特典", pointGrantType: "per_buyin", reward: 125 })
  expect(mocks.contentFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: {
    kind: "promo", OR: [{ targetAllRooms: true }, { targetRoomIds: { has: "room-a" } }],
    promoApplications: { some: { adminStatus: { in: ["approved", "ended"] } } },
  } }))
  expect(mocks.contentFindMany.mock.calls[0][0]).not.toHaveProperty("take")
  for (const [query] of mocks.sessionFindMany.mock.calls) expect(query.where.roomId).toBe("room-a")
  expect(mocks.ledgerGroupBy).not.toHaveBeenCalled()
})

test("店舗の全特典シートは、選んだ特典の行だけを出し、取消済みは読まない", async () => {
  const titles = [
    ["guide", "Poker Bananaポイントサービスのご案内"],
    ["common", "フィリピン3店舗共通｜1時間100ポイント"],
    ["house", "【マニラ】対象3店舗｜シェアハウス1泊無料特典"],
    ["friends", "海外友達紹介｜紹介1人につき最大2,500ポイント"],
    ["prime", "Prime Poker Club Manila｜プレイ時間ポイントバック"],
  ] as const
  const promos = titles.map(([id, title]) => ({
    ...promoRow,
    id: `promo-${id}`,
    title,
    targetRoomIds: ["room-a"],
    promoApplications: [{ id: `app-${id}`, playerId: "kenya", visitStartDate: "2026-11-01", visitEndDate: "2026-11-05" }],
  }))
  mocks.contentFindMany.mockResolvedValue(promos)
  mocks.contentFindUnique.mockImplementation(async ({ where }: { where: { id: string } }) => promos.find((promo) => promo.id === where.id))
  mocks.sessionFindMany.mockResolvedValue([
    sessionRecord({
      id: "selected",
      playerId: "kenya",
      promoApplicationId: "app-guide",
      startedAt: new Date("2026-11-03T09:01:00Z"),
      endedAt: new Date("2026-11-03T12:18:00Z"),
      player: { realNameAlpha: "KENYA NAKAMURA", screenName: "KENYA" },
      room: { name: "PrimePokerClub", country: { timezone: "Asia/Manila" } },
      events: [{ eventType: "start", occurredAt: new Date("2026-11-03T09:01:00Z"), rateLabel: "50/100" }],
      ledger: [],
    }),
  ])

  const result = await getShopCombinedPromoReportData()

  expect(result.records.map((record) => record.promoTitle)).toEqual(["Poker Bananaポイントサービスのご案内"])
  expect(result.records[0]).toMatchObject({ name: "KENYA NAKAMURA", startTime: "17:01", endTime: "20:18", rateLabel: "50/100" })
  for (const [query] of mocks.sessionFindMany.mock.calls) {
    expect(query.where.status).toEqual({ in: ["completed", "force_closed"] })
  }
})

test("統合レポートに対象特典がなければ空、取得失敗時は部分的な成功を返さない", async () => {
  mocks.contentFindMany.mockResolvedValue([])
  await expect(getShopCombinedPromoReportData()).resolves.toEqual({ roomName: "Room A", records: [] })
  expect(mocks.sessionFindMany).not.toHaveBeenCalled()
  mocks.contentFindMany.mockResolvedValue([promoRow])
  mocks.contentFindUnique.mockRejectedValue(new Error("DB failure"))
  await expect(getShopCombinedPromoReportData()).rejects.toThrow("DB failure")
})

test("休憩中だけのレートを表示せず、履歴不足を開始時のレートと誤表示しない", async () => {
  mocks.contentFindFirst.mockResolvedValue(promoRow)
  mocks.contentFindUnique.mockResolvedValue(promoRow)
  mocks.sessionFindMany.mockResolvedValue([
    sessionRecord({ events: [
      { eventType: "start", occurredAt: new Date("2026-09-02T03:00:00Z"), rateLabel: "1/2" },
      { eventType: "break", occurredAt: new Date("2026-09-02T04:00:00Z") },
      { eventType: "transfer", occurredAt: new Date("2026-09-02T04:10:00Z"), rateLabel: "5/10" },
      { eventType: "resume", occurredAt: new Date("2026-09-02T05:00:00Z"), rateLabel: "2/5" },
      { eventType: "end", occurredAt: new Date("2026-09-02T06:00:00Z") },
    ], totalPlayMinutes: 120 }),
    sessionRecord({ id: "session-2", events: [], currentRateLabel: "10/20" }),
    sessionRecord({ id: "session-3", events: [], currentRateLabel: null }),
  ])
  const result = await getShopPromoReportData("promo-1")
  expect(result?.records.map((record) => record.rateLabel)).toEqual(["1/2 12:00-13:00 (1.00h) → 2/5 14:00-15:00 (1.00h)", "10/20（最終記録）", "未記録"])
})
