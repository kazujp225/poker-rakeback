import { describe, expect, test } from "vitest"
import { storeMonthRange, storeToday } from "./store-month-range"

describe("store month range", () => {
  // 2026-02-28T16:30Z = Manila 03/01 00:30（UTC では 2/28、日本時間では 03/01 01:30）
  const manilaMarchFirst = Date.parse("2026-02-28T16:30:00Z")

  test("today follows the store timezone, not UTC", () => {
    expect(storeToday(manilaMarchFirst, "Asia/Manila")).toBe("2026-03-01")
    expect(storeToday(Date.parse("2026-02-28T15:30:00Z"), "Asia/Manila")).toBe("2026-02-28")
    expect(storeToday(Date.parse("2026-02-28T15:30:00Z"), "Asia/Tokyo")).toBe("2026-03-01")
  })

  test("this month and last month are store-local calendar months", () => {
    expect(storeMonthRange(manilaMarchFirst, "Asia/Manila")).toEqual({ from: "2026-03-01", to: "2026-04-01", inclusiveTo: "2026-03-31" })
    expect(storeMonthRange(manilaMarchFirst, "Asia/Manila", -1)).toEqual({ from: "2026-02-01", to: "2026-03-01", inclusiveTo: "2026-02-28" })
  })

  test("year boundary and leap February", () => {
    const manilaJan1 = Date.parse("2025-12-31T16:05:00Z")
    expect(storeMonthRange(manilaJan1, "Asia/Manila", -1)).toEqual({ from: "2025-12-01", to: "2026-01-01", inclusiveTo: "2025-12-31" })
    expect(storeMonthRange(Date.parse("2024-02-10T00:00:00Z"), "Asia/Manila")).toEqual({ from: "2024-02-01", to: "2024-03-01", inclusiveTo: "2024-02-29" })
  })

  test("missing timezone falls back to Japan", () => {
    expect(storeToday(Date.parse("2026-02-28T15:30:00Z"), null)).toBe("2026-03-01")
  })
})
