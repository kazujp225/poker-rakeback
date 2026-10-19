import { expect, test } from "vitest"
import { isTimedCash, type TimedCashCampaign } from "./timed-cash"

const campaign: TimedCashCampaign = {
  status: "active", startDate: "2026-10-01", endDate: "2026-10-31",
  rules: [{ type: "per_buyin", status: "active", targetRoomIds: ["winwin"], targetRateLabels: ["22000"] }],
}

test("only active timed-cash rules matching the selected room, rate and date require an end", () => {
  expect(isTimedCash(campaign, "winwin", "22000", "2026-10-19")).toBe(true)
  expect(isTimedCash(campaign, "other", "22000", "2026-10-19")).toBe(false)
  expect(isTimedCash(campaign, "winwin", "33000", "2026-10-19")).toBe(false)
  expect(isTimedCash(campaign, "winwin", "22000", "2026-11-01")).toBe(false)
  expect(isTimedCash({ ...campaign, status: "archived" }, "winwin", "22000", "2026-10-19")).toBe(false)
  expect(isTimedCash({ ...campaign, rules: [{ type: "continuous", status: "active" }] }, "winwin", "22000", "2026-10-19")).toBe(false)
  expect(isTimedCash(null, "winwin", "22000", "2026-10-19")).toBe(false)
})
