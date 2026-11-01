import { describe, expect, test } from "vitest"

import { PLAYER_BACKDATE_LIMIT_MINUTES, sessionUsedSeatSince, startTimeOptions } from "./start-backdate"

describe("startTimeOptions", () => {
  const now = Date.parse("2026-09-17T09:30:00.000Z") // JST 18:30

  test("今すぐから上限まで1分刻みで並ぶ", () => {
    const options = startTimeOptions(now, "Asia/Tokyo")
    expect(options).toHaveLength(PLAYER_BACKDATE_LIMIT_MINUTES + 1)
    expect(options.map((option) => option.minutesAgo)).toEqual(
      Array.from({ length: PLAYER_BACKDATE_LIMIT_MINUTES + 1 }, (_, index) => index),
    )
    expect(options[0].label).toBe("今すぐ（開始ボタンを押した時刻）")
  })

  test("遡った時刻を店舗の国の時刻で表示する（日付をまたぐ場合も）", () => {
    expect(startTimeOptions(now, "Asia/Tokyo")[10].label).toBe("18:20（10分前）")
    // フィリピン（UTC+8）の店舗では日本時間より1時間前の時刻になる
    expect(startTimeOptions(now, "Asia/Manila")[10].label).toBe("17:20（10分前）")
    const justAfterMidnight = Date.parse("2026-09-17T15:05:00.000Z") // JST 00:05 / Manila 23:05
    expect(startTimeOptions(justAfterMidnight, "Asia/Tokyo")[60].label).toBe("23:05（60分前）")
    expect(startTimeOptions(justAfterMidnight, "Asia/Manila")[60].label).toBe("22:05（60分前）")
  })

  test("不正なタイムゾーンでも落ちずに表示できる", () => {
    expect(startTimeOptions(now, "Not/AZone")[10].label).toMatch(/^\d{2}:\d{2}（10分前）$/)
  })
})

describe("sessionUsedSeatSince", () => {
  const t = (minute: number) => new Date(Date.UTC(2026, 8, 17, 9, minute))
  const seat = { tableId: "table-1", seatNo: 3 }
  const since = t(10)
  const ev = (eventType: string, minute: number, tableId: string | null = null, seatNo: number | null = null) =>
    ({ eventType, occurredAt: t(minute), tableId, seatNo })

  test("席移動で離れた席も、離れた時刻までは使用中とみなす（レビュー指摘のケース）", () => {
    const events = [ev("start", 0, "table-1", 3), ev("seat_change", 30, "table-1", 5)]
    expect(sessionUsedSeatSince(events, null, seat, since)).toBe(true)
  })

  test("since より前に離れていれば重ならない", () => {
    const events = [ev("start", 0, "table-1", 3), ev("transfer", 5, "table-2", 1)]
    expect(sessionUsedSeatSince(events, null, seat, since)).toBe(false)
  })

  test("since より後にその席へ移ってきた場合は重なる", () => {
    const events = [ev("start", 0, "table-1", 1), ev("seat_change", 20, "table-1", 3)]
    expect(sessionUsedSeatSince(events, null, seat, since)).toBe(true)
  })

  test("休憩・再開は席を変えず、稼働中なら重なる", () => {
    const events = [ev("start", 0, "table-1", 3), ev("break", 5), ev("resume", 8)]
    expect(sessionUsedSeatSince(events, null, seat, since)).toBe(true)
  })

  test("since より前に終了していれば重ならない", () => {
    const events = [ev("start", 0, "table-1", 3), ev("end", 9)]
    expect(sessionUsedSeatSince(events, t(9), seat, since)).toBe(false)
  })

  test("since より後に終了（強制終了を含む）していれば重なる", () => {
    const events = [ev("start", 0, "table-1", 3), ev("force_end", 15)]
    expect(sessionUsedSeatSince(events, t(15), seat, since)).toBe(true)
  })

  test("終了イベントが無くても endedAt で判定する", () => {
    const events = [ev("start", 0, "table-1", 3)]
    expect(sessionUsedSeatSince(events, t(5), seat, since)).toBe(false)
    expect(sessionUsedSeatSince(events, t(12), seat, since)).toBe(true)
  })

  test("席情報の無いログ編集イベントは着席として扱わない", () => {
    const events = [ev("start", 0, "table-1", 1), ev("seat_change", 20)]
    expect(sessionUsedSeatSince(events, null, seat, since)).toBe(false)
  })

  test("同じ席番号でも別のテーブルなら重ならない", () => {
    const events = [ev("start", 0, "table-2", 3)]
    expect(sessionUsedSeatSince(events, null, seat, since)).toBe(false)
  })

  test("イベントの並び順に依存しない", () => {
    const events = [ev("seat_change", 30, "table-1", 5), ev("start", 0, "table-1", 3)]
    expect(sessionUsedSeatSince(events, null, seat, since)).toBe(true)
  })
})
