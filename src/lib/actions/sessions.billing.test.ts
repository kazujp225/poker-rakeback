import { beforeEach, describe, expect, test, vi } from "vitest"

const requireShopContextMock = vi.hoisted(() => vi.fn())
const roomFindFirstMock = vi.hoisted(() => vi.fn())
const sessionFindManyMock = vi.hoisted(() => vi.fn())

vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: vi.fn(),
  requireAdmin: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: requireShopContextMock,
}))
vi.mock("@/lib/db", () => ({
  db: {
    pokerRoom: { findFirst: roomFindFirstMock },
    session: { findMany: sessionFindManyMock },
  },
}))

import { getShopBillingSummary } from "@/lib/actions/sessions"

beforeEach(() => {
  vi.clearAllMocks()
  requireShopContextMock.mockResolvedValue(undefined)
  roomFindFirstMock.mockResolvedValue({ country: { currencyCode: "USD", timezone: "Asia/Manila" } })
  sessionFindManyMock.mockResolvedValue([])
})

describe("getShopBillingSummary calendar boundaries", () => {
  test("終了時刻の修正後は監査用の旧終了イベントではなく正本の終了時刻まで集計する", async () => {
    const end = new Date("2026-10-19T04:00:00Z")
    sessionFindManyMock.mockResolvedValue([{ playerId: "p", player: { screenName: "P" }, endedAt: end, currentRateLabel: "100", currentRateAmountMinor: 100, events: [
      { eventType: "start", occurredAt: new Date("2026-10-19T02:00:00Z"), rateLabel: "100", rateAmountMinor: 100 },
      { eventType: "end", occurredAt: new Date("2026-10-19T03:00:00Z"), rateLabel: null, rateAmountMinor: null },
      { eventType: "end", occurredAt: end, rateLabel: null, rateAmountMinor: null },
      { eventType: "scheduled_end", occurredAt: new Date("2026-10-19T10:00:00Z"), rateLabel: null, rateAmountMinor: null },
    ] }])
    const result = await getShopBillingSummary("room-1", "2026-10-19", "2026-10-20")
    expect(result.totalAmountMinor).toBe(200)
    expect(result.rows[0].buckets[0].minutes).toBe(120)
  })

  test("予定時刻より早く終了した稼働は、終了から予定時刻まで請求しない", async () => {
    sessionFindManyMock.mockResolvedValue([{ playerId: "p", player: { screenName: "P" }, currentRateLabel: "100", currentRateAmountMinor: 100, events: [
      { eventType: "start", occurredAt: new Date("2026-10-19T02:00:00Z"), rateLabel: "100", rateAmountMinor: 100 },
      { eventType: "end", occurredAt: new Date("2026-10-19T03:00:00Z"), rateLabel: null, rateAmountMinor: null },
      { eventType: "scheduled_end", occurredAt: new Date("2026-10-19T10:00:00Z"), rateLabel: null, rateAmountMinor: null },
    ] }])
    const result = await getShopBillingSummary("room-1", "2026-10-19", "2026-10-20")
    expect(result.totalAmountMinor).toBe(100)
    expect(result.rows[0].buckets[0].minutes).toBe(60)
  })

  test.each([
    ["2026-02-30", "2026-03-03"],
    ["2026-02-28", "2026-02-30"],
    ["2026-13-01", "2027-01-02"],
    ["2026-00-10", "2026-01-01"],
    ["2026-09-10", "2026-09-02"],
    ["2026-09-10", "2026-09-10"],
    ["", "2026-09-10"],
    ["2026-09-01", ""],
    ["2026-9-01", "2026-09-10"],
  ])("不正な期間 %s〜%s はDB集計前に拒否する", async (from, to) => {
    await expect(getShopBillingSummary("room-1", from, to)).rejects.toThrow("期間の指定が正しくありません")
    expect(requireShopContextMock).toHaveBeenCalledWith("room-1")
    expect(roomFindFirstMock).not.toHaveBeenCalled()
    expect(sessionFindManyMock).not.toHaveBeenCalled()
  })

  test("日付が不正でも店舗の認可を省略しない", async () => {
    requireShopContextMock.mockRejectedValue(new Error("scope denied"))
    await expect(getShopBillingSummary("other-room", "2026-02-30", "2026-03-01")).rejects.toThrow("scope denied")
    expect(sessionFindManyMock).not.toHaveBeenCalled()
  })

  test("閏日の店舗ローカル境界で区切り、休憩と期間外を請求しない", async () => {
    const event = (eventType: string, occurredAt: string, amount: number) => ({ eventType, occurredAt: new Date(occurredAt), rateLabel: `QA ${amount}`, rateAmountMinor: amount })
    sessionFindManyMock.mockResolvedValue([
      { playerId: "p-1", player: { screenName: "QA player" }, currentRateLabel: "QA 100", currentRateAmountMinor: 100, events: [
        event("start", "2024-02-28T15:00:00Z", 100),
        event("break", "2024-02-28T17:00:00Z", 100),
        event("resume", "2024-02-28T18:00:00Z", 100),
        event("end", "2024-02-28T20:00:00Z", 100),
      ] },
      { playerId: "p-1", player: { screenName: "QA player" }, currentRateLabel: "QA 200", currentRateAmountMinor: 200, events: [
        event("start", "2024-02-29T15:30:00Z", 200),
        event("end", "2024-02-29T17:00:00Z", 200),
      ] },
    ])
    const result = await getShopBillingSummary("room-1", "2024-02-29", "2024-03-01")
    expect(result).toMatchObject({ totalAmountMinor: 400, rows: [{ playerId: "p-1", totalAmountMinor: 400, buckets: [
      { rateAmountMinor: 100, minutes: 180 },
      { rateAmountMinor: 200, minutes: 30 },
    ] }] })
    expect(sessionFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      roomId: "room-1", startedAt: { lte: new Date("2024-02-29T16:00:00Z") },
      OR: [{ endedAt: null }, { endedAt: { gte: new Date("2024-02-28T16:00:00Z") } }],
    }) }))
  })
})

describe("getShopBillingSummary result limit", () => {
  test("5,000件超を黙って切らず期間短縮を要求する", async () => {
    sessionFindManyMock.mockResolvedValue(Array.from({ length: 5_001 }, () => ({})))

    await expect(
      getShopBillingSummary(
        "room-1",
        "2026-08-01",
        "2026-09-01",
      ),
    ).rejects.toThrow("指定期間のセッション件数が上限を超えています")

    expect(sessionFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ startedAt: "asc" }, { id: "asc" }],
        take: 5_001,
      }),
    )
  })
})
