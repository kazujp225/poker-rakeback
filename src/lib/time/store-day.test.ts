import { describe, expect, test } from "vitest"
import { isStoreToday, storeDayRange, uniqueTimezones } from "@/lib/time/store-day"

describe("store-day", () => {
  // マニラ 2026-11-01 23:16（日本時間では 11/02 00:16）
  const manilaLateNight = Date.parse("2026-11-01T15:16:00.000Z")

  test("店舗の国の本日の範囲を返す", () => {
    expect(storeDayRange(manilaLateNight, "Asia/Manila")).toEqual({
      start: new Date("2026-10-31T16:00:00.000Z"),
      end: new Date("2026-11-01T16:00:00.000Z"),
    })
    expect(storeDayRange(manilaLateNight, "Asia/Tokyo")).toEqual({
      start: new Date("2026-11-01T15:00:00.000Z"),
      end: new Date("2026-11-02T15:00:00.000Z"),
    })
  })

  test("タイムゾーン未設定は日本時間で数える", () => {
    expect(storeDayRange(manilaLateNight, null)).toEqual(storeDayRange(manilaLateNight, "Asia/Tokyo"))
  })

  test("本日判定は店舗の国の現地日付で行う", () => {
    const now = Date.parse("2026-11-01T15:30:00.000Z") // マニラ 11/01 23:30、日本 11/02 00:30
    expect(isStoreToday(manilaLateNight, "Asia/Manila", now)).toBe(true)
    expect(isStoreToday("2026-11-01T16:05:00.000Z", "Asia/Manila", now)).toBe(false)
    expect(isStoreToday("2026-11-01T14:50:00.000Z", "Asia/Tokyo", now)).toBe(false)
    expect(isStoreToday(null, "Asia/Manila", now)).toBe(false)
    expect(isStoreToday("invalid", "Asia/Manila", now)).toBe(false)
  })

  test("タイムゾーン一覧から重複と空を除く", () => {
    expect(uniqueTimezones(["Asia/Manila", null, "", "Asia/Manila", "Asia/Tokyo"])).toEqual([
      "Asia/Manila",
      "Asia/Tokyo",
    ])
  })
})
