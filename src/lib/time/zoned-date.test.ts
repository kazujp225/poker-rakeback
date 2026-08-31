import { describe, expect, test } from "vitest"
import { addDays, dateKey, zonedMidnightUtc } from "@/lib/time/zoned-date"
import { vi } from "vitest"

describe("zoned-date", () => {
  test("Asia/Manilaでは現地日付がUTC日付より1日進むことがある", () => {
    // 現地 2026-08-21 00:30 (+08:00)
    const timestamp = Date.parse("2026-08-20T16:30:00.000Z")

    expect(dateKey(timestamp, "Asia/Manila")).toBe("2026-08-21")
    expect(dateKey(timestamp, "UTC")).toBe("2026-08-20")
  })

  test("店舗ローカル0:00をUTCミリ秒で返す", () => {
    expect(zonedMidnightUtc("2026-08-21", "Asia/Manila")).toBe(
      Date.parse("2026-08-20T16:00:00.000Z"),
    )
    expect(zonedMidnightUtc("2026-08-21", "Asia/Tokyo")).toBe(
      Date.parse("2026-08-20T15:00:00.000Z"),
    )
  })

  test("+09:00固定だとマニラ現地の深夜セッションが訪問期間から落ちる", () => {
    // 現地 2026-08-21 23:30 (+08:00) = 15:30Z
    const sessionStart = Date.parse("2026-08-21T15:30:00.000Z")
    const visitEnd = zonedMidnightUtc(addDays("2026-08-21", 1), "Asia/Manila") - 1
    const jstFixedVisitEnd = Date.parse("2026-08-21T23:59:59.999+09:00")

    expect(sessionStart <= visitEnd).toBe(true)
    expect(sessionStart <= jstFixedVisitEnd).toBe(false)
  })

  test("addDaysは月境界をまたぐ", () => {
    expect(addDays("2026-08-31", 1)).toBe("2026-09-01")
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31")
  })

  test("不正なタイムゾーンでも例外を投げずフォールバックする", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const timestamp = Date.parse("2026-08-20T16:30:00.000Z")

    expect(() => dateKey(timestamp, "Not/AZone")).not.toThrow()
    expect(dateKey(timestamp, "Not/AZone")).toBe(dateKey(timestamp, "Asia/Tokyo"))
    spy.mockRestore()
  })
})
