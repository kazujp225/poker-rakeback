import { beforeEach, describe, expect, test, vi } from "vitest"

const requireAdminMock = vi.hoisted(() => vi.fn())
const contentFindUniqueMock = vi.hoisted(() => vi.fn())
const sessionFindManyMock = vi.hoisted(() => vi.fn())
const ledgerGroupByMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/db", () => ({
  db: {
    contentItem: { findUnique: contentFindUniqueMock },
    session: { findMany: sessionFindManyMock },
    pointLedgerEntry: { groupBy: ledgerGroupByMock },
  },
}))
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: requireAdminMock,
  requireAuth: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import { getPromoReportData } from "@/lib/actions/content"

function promo(applications: Array<Record<string, unknown>>) {
  return {
    id: "promo-1",
    targetAllRooms: true,
    targetRoomIds: [],
    pointCampaign: { rules: [] },
    promoApplications: applications,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  requireAdminMock.mockResolvedValue({ id: "admin-1", role: "admin" })
  sessionFindManyMock.mockResolvedValue([])
  ledgerGroupByMock.mockResolvedValue([])
})

describe("getPromoReportData bounded fetch", () => {
  test("承認済み申込が0件ならセッションを一切読まない", async () => {
    contentFindUniqueMock.mockResolvedValue(promo([]))

    await expect(getPromoReportData("promo-1")).resolves.toEqual({
      records: [],
      playerSummaries: [],
    })
    expect(sessionFindManyMock).not.toHaveBeenCalled()
  })

  test("訪問期間レンジと件数上限を必ず付けて取得する", async () => {
    contentFindUniqueMock.mockResolvedValue(
      promo([
        { playerId: "player-1", visitStartDate: "2026-09-01", visitEndDate: "2026-09-03" },
        { playerId: "player-2", visitStartDate: "2026-08-20", visitEndDate: "2026-09-10" },
      ]),
    )

    await getPromoReportData("promo-1")

    expect(sessionFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 5000,
        where: expect.objectContaining({
          startedAt: {
            gte: new Date("2026-08-18T00:00:00.000Z"),
            lte: new Date("2026-09-11T23:59:59.999Z"),
          },
          playerId: { in: ["player-1", "player-2"] },
        }),
      }),
    )
  })

  test("訪問日が不正な申込しか無ければセッションを読まない", async () => {
    contentFindUniqueMock.mockResolvedValue(
      promo([{ playerId: "player-1", visitStartDate: "不正", visitEndDate: "不正" }]),
    )

    await expect(getPromoReportData("promo-1")).resolves.toEqual({
      records: [],
      playerSummaries: [],
    })
    expect(sessionFindManyMock).not.toHaveBeenCalled()
  })
})

describe("getPromoReportData 達成ボーナスの二重加算防止", () => {
  // grant_bonus は relatedSessionId 付きで作られるため、レポートに載っている
  // セッションの reward には既に含まれている。プレイヤー別集計で無条件に
  // 足し直すと二重加算になる。
  test("レポートに載っているセッションの達成ボーナスは集計クエリから除外する", async () => {
    contentFindUniqueMock.mockResolvedValue({
      id: "promo-1",
      targetAllRooms: true,
      targetRoomIds: [],
      pointCampaign: { rules: [{ id: "rule-1", type: "continuous", params: {} }] },
      promoApplications: [
        { playerId: "player-1", visitStartDate: "2026-09-01", visitEndDate: "2026-09-30" },
      ],
    })
    sessionFindManyMock.mockResolvedValue([
      {
        id: "session-1",
        playerId: "player-1",
        startedAt: new Date("2026-09-02T03:00:00.000Z"),
        endedAt: new Date("2026-09-02T07:00:00.000Z"),
        totalPlayMinutes: 240,
        player: { id: "player-1", realNameAlpha: "TARO", screenName: "taro" },
        room: { name: "Solaire", country: { timezone: "Asia/Manila" } },
        ledger: [{ pointsDelta: 4000, note: null, status: "applied" }],
      },
    ])

    await getPromoReportData("promo-1")

    expect(ledgerGroupByMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          entryType: "grant_bonus",
          NOT: { relatedSessionId: { in: ["session-1"] } },
        }),
      }),
    )
  })
  test("訪問開始日の前夜に始めて開始日にまたぐ稼働もレポートに載せる（マニラ 11/01 23:16〜11/02 02:28）", async () => {
    contentFindUniqueMock.mockResolvedValue({
      id: "promo-1",
      targetAllRooms: true,
      targetRoomIds: [],
      pointCampaign: { rules: [] },
      promoApplications: [
        { playerId: "kondo", visitStartDate: "2026-11-02", visitEndDate: "2026-11-05" },
      ],
    })
    const base = {
      player: { id: "kondo", realNameAlpha: "KONDO KATSUYUKI", screenName: "KONDO" },
      room: { name: "PrimePokerClub", country: { timezone: "Asia/Manila" } },
      ledger: [],
      events: [],
      _count: { buyins: 0 },
    }
    sessionFindManyMock.mockResolvedValue([
      // 前夜 11/01 23:16 開始 → 11/02 02:28 終了（訪問期間にかかる）
      { ...base, id: "s-overnight", playerId: "kondo", startedAt: new Date("2026-11-01T15:16:00Z"), endedAt: new Date("2026-11-01T18:28:00Z"), totalPlayMinutes: 192 },
      // 11/02 23:26 開始（訪問期間内）
      { ...base, id: "s-in", playerId: "kondo", startedAt: new Date("2026-11-02T15:26:00Z"), endedAt: new Date("2026-11-02T16:59:00Z"), totalPlayMinutes: 93 },
      // 11/01 18:00〜20:00（訪問期間にかからない）
      { ...base, id: "s-before", playerId: "kondo", startedAt: new Date("2026-11-01T10:00:00Z"), endedAt: new Date("2026-11-01T12:00:00Z"), totalPlayMinutes: 120 },
    ])

    const report = await getPromoReportData("promo-1")

    expect(report.records.map((record) => `${record.date} ${record.startTime}-${record.endTime}`)).toEqual([
      "11/01 23:16-02:28",
      "11/02 23:26-00:59",
    ])
  })

  test("特典を指定した稼働は、別の特典レポートに出さない", async () => {
    contentFindUniqueMock.mockResolvedValue({
      id: "promo-house",
      targetAllRooms: true,
      targetRoomIds: [],
      pointCampaign: { rules: [] },
      promoApplications: [
        { id: "house", playerId: "kenya", visitStartDate: "2026-11-01", visitEndDate: "2026-11-05" },
      ],
    })
    const base = {
      playerId: "kenya",
      player: { id: "kenya", realNameAlpha: "KENYA NAKAMURA", screenName: "KENYA" },
      room: { name: "PrimePokerClub", country: { timezone: "Asia/Manila" } },
      ledger: [],
      events: [],
      _count: { buyins: 0 },
      startedAt: new Date("2026-11-03T09:01:00Z"),
      endedAt: new Date("2026-11-03T12:18:00Z"),
      totalPlayMinutes: 197,
    }
    sessionFindManyMock.mockResolvedValue([
      { ...base, id: "selected-other", promoApplicationId: "banana" },
      { ...base, id: "selected-this", promoApplicationId: "house" },
      { ...base, id: "legacy", promoApplicationId: null },
    ])

    const report = await getPromoReportData("promo-house")

    expect(report.records.map((record) => record.name)).toHaveLength(2)
    expect(sessionFindManyMock).toHaveBeenCalled()
    expect(report.playerSummaries[0]?.hours).toBeGreaterThan(0)
  })

  test("ルールの無い特典に、他特典の付与メモと点数を載せない", async () => {
    contentFindUniqueMock.mockResolvedValue({
      id: "promo-banana",
      targetAllRooms: true,
      targetRoomIds: [],
      pointCampaign: { rules: [] },
      promoApplications: [
        { id: "banana", playerId: "kenya", visitStartDate: "2026-11-01", visitEndDate: "2026-11-05" },
      ],
    })
    sessionFindManyMock.mockResolvedValue([
      {
        id: "legacy",
        playerId: "kenya",
        promoApplicationId: null,
        startedAt: new Date("2026-11-03T09:01:00Z"),
        endedAt: new Date("2026-11-03T10:01:00Z"),
        totalPlayMinutes: 60,
        player: { id: "kenya", realNameAlpha: "KENYA NAKAMURA", screenName: "KENYA" },
        room: { name: "PrimePokerClub", country: { timezone: "Asia/Manila" } },
        ledger: [{ pointsDelta: 9999, note: "会員限定特典「フィリピン3店舗共通」の稼働ポイント", status: "pending" }],
        events: [],
        _count: { buyins: 0 },
      },
    ])

    await getPromoReportData("promo-banana")

    expect(sessionFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.objectContaining({
        ledger: expect.objectContaining({
          where: expect.objectContaining({
            relatedRuleId: { in: ["__no_promo_rule__"] },
          }),
        }),
      }),
    }))
  })
})
