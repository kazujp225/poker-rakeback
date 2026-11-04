import { expect, test } from "vitest"
import { classifySessionGrant, planPromoRowRemoval } from "./promo-row-removal"
import { sessionVisibleOnApplication } from "./selected-promo"

const grant = (id: string, status: string, points: number, link: "matched" | "other" | "unlinked") => ({
  id, status, pointsDelta: points, link,
})

test("特典が分からない付与は、行の削除では戻さず、最後の行で稼働を取り消すときだけ戻す", () => {
  const grants = [
    grant("banana", "applied", 100, "matched"),
    grant("house", "applied", 40, "other"),
    grant("plain", "applied", 7, "unlinked"),
    grant("banana-pending", "pending", 15, "matched"),
  ]
  const oneOfFour = planPromoRowRemoval({
    pinnedApplicationId: null,
    matchingApplicationIds: ["app-banana"],
    remainingApplicationIds: ["app-house", "app-friends", "app-common"],
    grants,
  })
  expect(oneOfFour.voidSession).toBe(false)
  expect(oneOfFour.reverseIds).toEqual(["banana"])
  expect(oneOfFour.rejectIds).toEqual(["banana-pending"])
  expect(oneOfFour.confirmedPoints).toBe(100)
  expect(oneOfFour.unlinkedKeptPoints).toBe(7)

  const last = planPromoRowRemoval({
    pinnedApplicationId: null,
    matchingApplicationIds: ["app-banana"],
    remainingApplicationIds: [],
    grants,
  })
  expect(last.voidSession).toBe(true)
  expect(last.reverseIds).toEqual(["banana", "house", "plain"])

  const pinned = planPromoRowRemoval({
    pinnedApplicationId: "app-banana",
    matchingApplicationIds: ["app-banana"],
    remainingApplicationIds: [],
    grants,
  })
  expect(pinned.voidSession).toBe(true)
})

test("ルールも達成の申込も無い付与は特典を推測しない", () => {
  expect(classifySessionGrant({
    note: "テスト付与",
    relatedRuleId: null,
    rulePromotionId: null,
    targetPromotionId: "promo-banana",
    targetApplicationIds: new Set(["app-banana"]),
    applicationIdFromNote: null,
  })).toBe("unlinked")
})

test("外した申込には、未指定の稼働も出さない", () => {
  expect(sessionVisibleOnApplication(null, "app-house", ["app-house"])).toBe(false)
  expect(sessionVisibleOnApplication(null, "app-banana", ["app-house"])).toBe(true)
  expect(sessionVisibleOnApplication("app-banana", "app-house", [])).toBe(false)
})
