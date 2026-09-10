import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"

const auth = vi.hoisted(() => vi.fn())
const database = vi.hoisted(() => ({
  favoritePromotion: { findMany: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
  promoApplication: { findMany: vi.fn(), findFirst: vi.fn() },
  contentItem: { findFirst: vi.fn() },
  pokerRoom: { findMany: vi.fn() },
}))
vi.mock("@/lib/auth/require-role", () => ({ requirePlayer: auth }))
vi.mock("@/lib/db", () => ({ db: database }))
import { GET, POST, DELETE } from "./route"

function request(method: string, body: unknown = { promotionId: "promo-1", playerId: "other-player" }) {
  return new NextRequest("https://test.example/api/player/favorite-promotions", { method, body: JSON.stringify(body) })
}

beforeEach(() => {
  vi.resetAllMocks()
  auth.mockResolvedValue({ id: "player-1", role: "player" })
  database.favoritePromotion.findMany.mockResolvedValue([])
  database.promoApplication.findMany.mockResolvedValue([])
  database.promoApplication.findFirst.mockResolvedValue(null)
  database.contentItem.findFirst.mockResolvedValue({ id: "promo-1" })
  database.favoritePromotion.deleteMany.mockResolvedValue({ count: 0 })
})

const methods = [
  { name: "GET", call: () => GET(), query: () => database.favoritePromotion.findMany },
  { name: "POST", call: () => POST(request("POST")), query: () => database.favoritePromotion.upsert },
  { name: "DELETE", call: () => DELETE(request("DELETE")), query: () => database.favoritePromotion.deleteMany },
]

describe.each(methods)("$name favorites", ({ call, query }) => {
  test.each([401, 403])("認証・権限の%sを維持してDBへ触れない", async statusCode => {
    auth.mockRejectedValue(Object.assign(new Error("private auth detail"), { name: "AuthError", statusCode }))
    const result = await call()
    expect(result.status).toBe(statusCode)
    expect(await result.text()).not.toContain("private")
    for (const model of Object.values(database)) for (const method of Object.values(model)) expect(method).not.toHaveBeenCalled()
  })
  test("内部障害を500で返し、詳細を応答に出さない", async () => {
    query().mockRejectedValue(new Error("private table/password/schema detail"))
    const result = await call()
    expect(result.status).toBe(500)
    expect(await result.text()).not.toContain("private")
    expect(result.headers.get("cache-control")).toContain("no-store")
  })
})

test("一覧・追加・解除は本人のIDで行い、解除の再送も成功する", async () => {
  expect((await GET()).status).toBe(200)
  expect(database.favoritePromotion.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { playerId: "player-1" } }))
  expect((await POST(request("POST"))).status).toBe(200)
  expect(database.favoritePromotion.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: { playerId: "player-1", promotionId: "promo-1" } }))
  expect((await DELETE(request("DELETE"))).status).toBe(200)
  expect((await DELETE(request("DELETE"))).status).toBe(200)
  expect(database.favoritePromotion.deleteMany).toHaveBeenCalledWith({ where: { playerId: "player-1", promotionId: "promo-1" } })
})

test.each([null, [], {}, { promotionId: 12 }, { promotionId: "   " }, { promotionId: "x".repeat(192) }])("不正なIDをDBより先に拒否: %j", async body => {
  expect((await POST(request("POST", body))).status).toBe(400)
  expect((await DELETE(request("DELETE", body))).status).toBe(400)
  expect(database.contentItem.findFirst).not.toHaveBeenCalled()
  expect(database.favoritePromotion.deleteMany).not.toHaveBeenCalled()
})

test("非公開・不明な特典と申込済みの特典を登録しない", async () => {
  database.contentItem.findFirst.mockResolvedValueOnce(null)
  expect((await POST(request("POST"))).status).toBe(404)
  database.promoApplication.findFirst.mockResolvedValueOnce({ id: "application" })
  expect((await POST(request("POST"))).status).toBe(409)
  expect(database.favoritePromotion.upsert).not.toHaveBeenCalled()
})

test.each(["draft", "archived", "scheduled", "expired"])("%sの特典を保存済みでも非公開の編集内容を出さない", async state => {
  database.favoritePromotion.findMany.mockResolvedValue([{ promotionId: "promo-1", promotion: {
    kind: "promo", status: state === "draft" || state === "archived" ? state : "active",
    title: "private draft title", summary: "private summary", imageUrl: "private-image", targetAllRooms: false,
    targetRoomIds: ["private-room"], displayStart: state === "scheduled" ? new Date("2099-01-01") : null,
    displayEnd: state === "expired" ? new Date("2000-01-01") : null,
  } }])
  database.pokerRoom.findMany.mockResolvedValue([])
  const result = await GET()
  expect(result.status).toBe(200)
  const body = await result.json()
  expect(JSON.stringify(body)).not.toContain("private")
  // 非公開でも本人のブックマークを解除できるようIDは残す。
  expect(body.favorites).toEqual([expect.objectContaining({ promotionId: "promo-1", status: "archived" })])
})

test("公開中の特典・会場を返し、申込済みと特典以外は除外する", async () => {
  const promotion = { kind: "promo", status: "active", title: "公開特典", summary: "概要", imageUrl: "/promo.png", targetAllRooms: false, targetRoomIds: ["room-1"], displayStart: null, displayEnd: null }
  database.favoritePromotion.findMany.mockResolvedValue([
    { promotionId: "visible", promotion },
    { promotionId: "applied", promotion },
    { promotionId: "news", promotion: { ...promotion, kind: "news" } },
  ])
  database.promoApplication.findMany.mockResolvedValue([{ promotionId: "applied" }])
  database.pokerRoom.findMany.mockResolvedValue([{ id: "room-1", name: "店舗", country: { name: "日本" } }])
  const response = await GET()
  expect(await response.json()).toEqual({ promotionIds: ["visible"], appliedPromotionIds: ["applied"], favorites: [{ promotionId: "visible", title: "公開特典", summary: "概要", imageUrl: "/promo.png", status: "active", venue: "店舗（日本）" }] })
})

test("壊れたJSONを400にしてDBへ渡さない", async () => {
  for (const [method, handler] of [["POST", POST], ["DELETE", DELETE]] as const) {
    const response = await handler(new NextRequest("https://test.example/api/player/favorite-promotions", { method, body: "{" }))
    expect(response.status).toBe(400)
  }
  expect(database.contentItem.findFirst).not.toHaveBeenCalled()
  expect(database.favoritePromotion.deleteMany).not.toHaveBeenCalled()
})
