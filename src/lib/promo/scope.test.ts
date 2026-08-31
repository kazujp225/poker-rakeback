import { describe, expect, test, vi } from "vitest"

vi.mock("@/lib/auth/require-role", () => {
  class AuthError extends Error {
    constructor(message: string, public readonly statusCode = 401) {
      super(message)
      this.name = "AuthError"
    }
  }
  return { AuthError }
})

import { assertPromoScope } from "@/lib/promo/scope"

const admin = { role: "admin" as const }
const shop = { role: "shop_staff" as const, scopeId: "room-own" }
const sameCountryRoom = { roomId: "room-own", countryId: "country-own" }

describe("assertPromoScope", () => {
  test("adminは店舗contextなしで許可する", () => {
    expect(() => assertPromoScope(admin, {
      countryId: "country-other",
      promotion: null,
    })).not.toThrow()
  })

  test.each([
    [
      "同じ国の全店舗対象",
      { countryId: "country-own", promotion: { targetAllRooms: true, targetRoomIds: [] } },
    ],
    [
      "自店舗を明示した対象",
      {
        countryId: "country-other",
        promotion: { targetAllRooms: false, targetRoomIds: ["room-own"] },
      },
    ],
  ])("shop staffは%sを許可する", (_name, application) => {
    expect(() => assertPromoScope(shop, application, sameCountryRoom)).not.toThrow()
  })

  test.each([
    [
      "全店舗対象でも国が違う",
      shop,
      { countryId: "country-other", promotion: { targetAllRooms: true, targetRoomIds: [] } },
      sameCountryRoom,
    ],
    [
      "対象店舗が違う",
      shop,
      {
        countryId: "country-own",
        promotion: { targetAllRooms: false, targetRoomIds: ["room-other"] },
      },
      sameCountryRoom,
    ],
    [
      "店舗contextがない",
      shop,
      { countryId: "country-own", promotion: { targetAllRooms: true, targetRoomIds: [] } },
      undefined,
    ],
    [
      "店舗contextがreviewer scopeと一致しない",
      shop,
      { countryId: "country-own", promotion: { targetAllRooms: true, targetRoomIds: [] } },
      { roomId: "room-other", countryId: "country-own" },
    ],
    [
      "promotionがない",
      shop,
      { countryId: "country-own", promotion: null },
      sameCountryRoom,
    ],
    [
      "対象店舗リストが空",
      shop,
      { countryId: "country-own", promotion: { targetAllRooms: false, targetRoomIds: [] } },
      sameCountryRoom,
    ],
    [
      "対象店舗リストが不正",
      shop,
      {
        countryId: "country-own",
        promotion: { targetAllRooms: false, targetRoomIds: null },
      },
      sameCountryRoom,
    ],
    [
      "scopeIdがない",
      { role: "shop_staff" as const },
      { countryId: "country-own", promotion: { targetAllRooms: true, targetRoomIds: [] } },
      sameCountryRoom,
    ],
    [
      "許可外role",
      { role: "player" as const },
      { countryId: "country-own", promotion: { targetAllRooms: true, targetRoomIds: [] } },
      undefined,
    ],
  ])("%sは403で拒否する", (_name, reviewer, application, room) => {
    expect(() => assertPromoScope(
      reviewer,
      application as Parameters<typeof assertPromoScope>[1],
      room,
    )).toThrowError(expect.objectContaining({
      name: "AuthError",
      statusCode: 403,
      message: "このプロモ申込を処理する権限がありません",
    }))
  })
})
