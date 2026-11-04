import { expect, test } from "vitest"
import { grantFanoutRows, reportFanoutRows, type FanoutApplication } from "./promo-fanout-audit"

const base = {
  sessionId: "session-1",
  playerId: "cmqdqz7yn00012bkbyuvfux8p",
  playerName: "KENYA NAKAMURA",
  sessionStatus: "completed",
  storeName: "PrimePokerClub",
  timezone: "Asia/Manila",
  startedAt: new Date("2026-11-03T09:01:00Z"),
  endedAt: new Date("2026-11-03T12:18:00Z"),
  playMinutes: 197,
  selectedApplicationId: null,
  roomId: "prime",
  targetAllRooms: true,
  targetRoomIds: [] as string[],
}

function row(partial: Partial<FanoutApplication>): FanoutApplication {
  return { ...base, applicationId: "app", visitStart: "2026-11-01", visitEnd: "2026-11-05", promotionId: "promo", promoTitle: "特典", ...partial }
}

test("特典未指定で複数特典に重なる稼働を、特典ごとに出す", () => {
  const rows = reportFanoutRows([
    row({ applicationId: "a", promotionId: "common", promoTitle: "フィリピン3店舗共通" }),
    row({ applicationId: "b", promotionId: "house", promoTitle: "シェアハウス" }),
    row({ applicationId: "c", promotionId: "friends", promoTitle: "海外友達紹介" }),
    row({ applicationId: "d", promotionId: "banana", promoTitle: "Poker Banana", visitStart: "2026-12-01", visitEnd: "2026-12-05" }),
  ])

  expect(rows.map((item) => item.promotionId)).toEqual(["common", "house", "friends"])
  expect(rows.every((item) => item.matchCount === 3)).toBe(true)
})

test("特典を指定した稼働は、その特典だけなので重複一覧に出さない", () => {
  const rows = reportFanoutRows([
    row({ selectedApplicationId: "a", applicationId: "a", promotionId: "common", promoTitle: "フィリピン3店舗共通" }),
    row({ selectedApplicationId: "a", applicationId: "b", promotionId: "house", promoTitle: "シェアハウス" }),
  ])

  expect(rows).toEqual([])
})

test("1つの稼働に別特典の付与が複数あるとき、特典ごとに集計する", () => {
  const rows = grantFanoutRows([
    { sessionId: "session-1", playerId: "p", playerName: "KENYA", promotionId: "common", promoTitle: "共通", status: "pending", points: 100 },
    { sessionId: "session-1", playerId: "p", playerName: "KENYA", promotionId: "house", promoTitle: "ハウス", status: "applied", points: 40 },
    { sessionId: "session-2", playerId: "p", playerName: "KENYA", promotionId: "only", promoTitle: "単独", status: "pending", points: 10 },
  ])

  expect(rows).toEqual([
    expect.objectContaining({ sessionId: "session-1", promotionId: "common", pendingRows: 1, confirmedRows: 0, promotionCount: 2 }),
    expect.objectContaining({ sessionId: "session-1", promotionId: "house", pendingRows: 0, confirmedRows: 1, points: 40 }),
  ])
})
