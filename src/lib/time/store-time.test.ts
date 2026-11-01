import { describe, expect, test } from "vitest"
import { parseStoreEndTime } from "@/lib/sessions/scheduled-end"
import { formatStoreDateTime, formatStoreTime, toStoreDateTimeInput } from "./store-time"

describe("店舗の国の時刻で表示・入力する", () => {
  const at = "2026-11-01T10:14:00.000Z" // JST 19:14 / Manila 18:14

  test("表示は店舗の国のタイムゾーン", () => {
    expect(formatStoreTime(at, "Asia/Manila")).toBe("18:14")
    expect(formatStoreTime(at, "Asia/Tokyo")).toBe("19:14")
    expect(formatStoreDateTime(at, "Asia/Manila")).toBe("11/01 18:14")
    expect(formatStoreDateTime("2026-11-01T16:30:00.000Z", "Asia/Manila")).toBe("11/02 00:30")
  })

  test("タイムゾーン未設定は日本時間、空や不正な日時は「-」", () => {
    expect(formatStoreDateTime(at, null)).toBe("11/01 19:14")
    expect(formatStoreDateTime(null, "Asia/Manila")).toBe("-")
    expect(formatStoreDateTime("not-a-date", "Asia/Manila")).toBe("-")
    expect(formatStoreTime("not-a-date", "Asia/Manila")).toBe("-")
  })

  test("入力欄の値は店舗の国の時刻で、読み戻すと同じ時刻になる", () => {
    const input = toStoreDateTimeInput(at, "Asia/Manila")
    expect(input).toBe("2026-11-01T18:14")
    expect(parseStoreEndTime(input, "Asia/Manila")?.toISOString()).toBe(at)
  })
})
