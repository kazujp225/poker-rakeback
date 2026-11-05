import { expect, test } from "vitest"


import { mergeShopReportRecordsBySession } from "@/lib/reports/merge-shop-records"

const base = {
  month: "2026-11", name: "KENYA NAKAMURA", endTime: "19:18", playTime: 0, buyinCount: 0,
  roomName: "PrimePokerClub", rateLabel: "50/100", note: null, tableName: "T1", seatNo: 1, pointGrantType: null,
}

test("同じ稼働が複数の特典に載っていても、店舗の稼働シートでは1行にまとめて特典名を並べる", () => {
  const merged = mergeShopReportRecordsBySession([
    { ...base, sessionId: "s-1", date: "11/02", startTime: "19:18", reward: 0, promoId: "p-1", promoTitle: "フィリピン3店舗共通" },
    { ...base, sessionId: "s-2", date: "11/01", startTime: "23:16", reward: 300, promoId: "p-2", promoTitle: "Poker Banana", name: "KONDO", playTime: 3.2 },
    { ...base, sessionId: "s-1", date: "11/02", startTime: "19:18", reward: 0, promoId: "p-3", promoTitle: "シェアハウス1泊無料" },
    { ...base, sessionId: "s-1", date: "11/02", startTime: "19:18", reward: 0, promoId: "p-4", promoTitle: "海外友達紹介" },
  ])

  expect(merged).toHaveLength(2)
  // 開始順に並ぶ
  expect(merged.map((record) => record.sessionId)).toEqual(["s-2", "s-1"])
  expect(merged[1].promoTitle).toBe("フィリピン3店舗共通／シェアハウス1泊無料／海外友達紹介")
})

test("付与ポイントは特典ごとに合計し、稼働時間は重ねない", () => {
  const [merged] = mergeShopReportRecordsBySession([
    { ...base, sessionId: "s-1", date: "11/02", startTime: "18:00", playTime: 2, reward: 200, promoId: "p-1", promoTitle: "A" },
    { ...base, sessionId: "s-1", date: "11/02", startTime: "18:00", playTime: 2, reward: 150, promoId: "p-2", promoTitle: "B" },
  ])

  expect(merged.playTime).toBe(2)
  expect(merged.reward).toBe(350)
})
