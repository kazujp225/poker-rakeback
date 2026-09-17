import { describe, expect, test } from "vitest"

import { PLAYER_BACKDATE_LIMIT_MINUTES, startTimeOptions } from "./start-backdate"

describe("startTimeOptions", () => {
  const now = Date.parse("2026-09-17T09:30:00.000Z") // JST 18:30

  test("今すぐから上限まで1分刻みで並ぶ", () => {
    const options = startTimeOptions(now)
    expect(options).toHaveLength(PLAYER_BACKDATE_LIMIT_MINUTES + 1)
    expect(options.map((option) => option.minutesAgo)).toEqual(
      Array.from({ length: PLAYER_BACKDATE_LIMIT_MINUTES + 1 }, (_, index) => index),
    )
    expect(options[0].label).toBe("今すぐ（開始ボタンを押した時刻）")
  })

  test("遡った時刻をJSTで表示する（日付をまたぐ場合も）", () => {
    expect(startTimeOptions(now)[10].label).toBe("18:20（10分前）")
    const justAfterMidnight = Date.parse("2026-09-17T15:05:00.000Z") // JST 00:05
    expect(startTimeOptions(justAfterMidnight)[60].label).toBe("23:05（60分前）")
  })
})
