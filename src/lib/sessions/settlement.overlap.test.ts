import { expect, test, vi } from "vitest"
import { eligibleSessionPromotions } from "./settlement"

function txWith(applications: unknown[]) {
  return { promoApplication: { findMany: vi.fn().mockResolvedValue(applications) } }
}

const application = {
  id: "app-1",
  countryId: "ph",
  visitStartDate: "2026-11-02",
  visitEndDate: "2026-11-05",
  promotion: {
    id: "promo-1",
    kind: "promo",
    title: "Poker Banana",
    status: "active",
    targetAllRooms: true,
    targetRoomIds: [],
    pointCampaign: { status: "active", startDate: "2026-11-02", endDate: "2026-11-30", rules: [] },
  },
}

// マニラ 11/01 23:16 開始 → 11/02 02:28 終了（訪問開始日・キャンペーン開始日の前夜から）
const overnight = {
  startedAt: new Date("2026-11-01T15:16:00Z"),
  endedAt: new Date("2026-11-01T18:28:00Z"),
  roomId: "prime",
  room: { countryId: "ph", country: { timezone: "Asia/Manila" } },
}

test("訪問期間に少しでもかかる稼働の申込を探す（開始日〜終了日で重なりを判定）", async () => {
  const tx = txWith([application])

  const eligible = await eligibleSessionPromotions(tx as never, "kondo", overnight)

  expect(tx.promoApplication.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ visitStartDate: { lte: "2026-11-02" }, visitEndDate: { gte: "2026-11-01" } }),
  }))
  // キャンペーンも 11/02 開始だが、稼働が 11/02 にかかるので対象
  expect(eligible.map((item: { promotion: { id: string } }) => item.promotion.id)).toEqual(["promo-1"])
})

test("キャンペーン期間に全くかからない稼働は対象にしない", async () => {
  const tx = txWith([{ ...application, promotion: { ...application.promotion, pointCampaign: { ...application.promotion.pointCampaign, startDate: "2026-11-03" } } }])

  const eligible = await eligibleSessionPromotions(tx as never, "kondo", overnight)

  expect(eligible).toEqual([])
})

test("特典を指定した稼働は、その申込だけを付与対象として読む", async () => {
  const tx = txWith([application, { ...application, id: "app-2", promotion: { ...application.promotion, id: "promo-2", title: "別特典" } }])

  await eligibleSessionPromotions(tx as never, "kenya", { ...overnight, promoApplicationId: "app-1" })

  expect(tx.promoApplication.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ id: "app-1" }),
  }))
})

test("特典未指定の既存稼働は、重なる申込をすべて読む", async () => {
  const tx = txWith([])

  await eligibleSessionPromotions(tx as never, "kenya", overnight)

  expect(tx.promoApplication.findMany.mock.calls[0][0].where).not.toHaveProperty("id")
})

test("終了時刻が無い（稼働中・バイイン判定）ときは開始日だけで判定する（従来どおり）", async () => {
  const tx = txWith([])

  await eligibleSessionPromotions(tx as never, "kondo", { ...overnight, endedAt: undefined })

  expect(tx.promoApplication.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ visitStartDate: { lte: "2026-11-01" }, visitEndDate: { gte: "2026-11-01" } }),
  }))
})
