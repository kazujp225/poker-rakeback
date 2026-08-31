import { describe, expect, test } from "vitest"
import {
  contentAppliesToRoom,
  contentScopeWhere,
  isEmptyContentScope,
  promoApplicationScopeWhere,
} from "@/lib/promo/shop-scope"

describe("contentAppliesToRoom", () => {
  test("全店舗対象はどの店舗にも適用される", () => {
    expect(contentAppliesToRoom({ targetAllRooms: true, targetRoomIds: [] }, "room-1")).toBe(true)
  })

  test("明示された店舗だけに適用される", () => {
    const scope = { targetAllRooms: false, targetRoomIds: ["room-1"] }

    expect(contentAppliesToRoom(scope, "room-1")).toBe(true)
    expect(contentAppliesToRoom(scope, "room-2")).toBe(false)
  })

  test("(false, []) は対象店舗なしとして扱う", () => {
    const scope = { targetAllRooms: false, targetRoomIds: [] }

    expect(contentAppliesToRoom(scope, "room-1")).toBe(false)
    expect(isEmptyContentScope(scope)).toBe(true)
  })

  test("プロモ未紐づけ（null）はどの店舗にも適用しない", () => {
    expect(contentAppliesToRoom(null, "room-1")).toBe(false)
  })

  test("where断片はヘルパーと同じ意味を表す", () => {
    expect(contentScopeWhere("room-1")).toEqual({
      OR: [
        { targetAllRooms: true },
        { targetAllRooms: false, targetRoomIds: { has: "room-1" } },
      ],
    })
  })

  test("全店舗対象の申込PIIは同一国かつ自店との関係がある場合だけ対象にする", () => {
    expect(promoApplicationScopeWhere("room-1", "country-1")).toEqual({
      OR: [
        {
          countryId: "country-1",
          promotion: { is: { targetAllRooms: true } },
          AND: [
            {
              OR: [
                { shopApprovals: { some: { roomId: "room-1" } } },
                { player: { is: { sessions: { some: { roomId: "room-1" } } } } },
              ],
            },
          ],
        },
        {
          promotion: {
            is: { targetAllRooms: false, targetRoomIds: { has: "room-1" } },
          },
        },
      ],
    })
  })
})
