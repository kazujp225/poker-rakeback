import { expect, test } from "vitest"
import { sessionCountsTowardApplication } from "./selected-promo"

test("特典未指定の既存稼働は、どの申込にも計上する", () => {
  expect(sessionCountsTowardApplication(null, "app-1")).toBe(true)
  expect(sessionCountsTowardApplication(undefined, "app-2")).toBe(true)
})

test("特典を指定した稼働は、その申込だけに計上する", () => {
  expect(sessionCountsTowardApplication("app-1", "app-1")).toBe(true)
  expect(sessionCountsTowardApplication("app-1", "app-2")).toBe(false)
  expect(sessionCountsTowardApplication("app-1", undefined)).toBe(false)
})
