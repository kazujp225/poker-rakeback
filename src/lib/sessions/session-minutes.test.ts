import { describe, expect, test } from "vitest"

import { calculateSessionMinutes } from "@/lib/sessions/session-minutes"

const atMinute = (minute: number) =>
  new Date(Date.UTC(2026, 0, 1, 0, minute, 0))

describe("calculateSessionMinutes", () => {
  test("start、break、resume、endの区間を稼働時間と休憩時間に分ける", () => {
    const result = calculateSessionMinutes(
      [
        { eventType: "start", occurredAt: atMinute(0) },
        { eventType: "break", occurredAt: atMinute(20) },
        { eventType: "resume", occurredAt: atMinute(30) },
        { eventType: "end", occurredAt: atMinute(55) },
      ],
      atMinute(60),
    )

    expect(result).toEqual({
      totalPlayMinutes: 45,
      totalBreakMinutes: 10,
    })
  })

  test("終了イベントがない稼働中セッションをendTimeまで計算する", () => {
    expect(
      calculateSessionMinutes(
        [{ eventType: "start", occurredAt: atMinute(5) }],
        atMinute(42),
      ),
    ).toEqual({ totalPlayMinutes: 37, totalBreakMinutes: 0 })
  })

  test("休憩中セッションの残り時間をendTimeまで休憩として計算する", () => {
    expect(
      calculateSessionMinutes(
        [
          { eventType: "start", occurredAt: atMinute(0) },
          { eventType: "break", occurredAt: atMinute(15) },
        ],
        atMinute(40),
      ),
    ).toEqual({ totalPlayMinutes: 15, totalBreakMinutes: 25 })
  })

  test("force_endで稼働区間を閉じ、秒未満の端数を分単位で切り捨てる", () => {
    const forceEndedAt = new Date(Date.UTC(2026, 0, 1, 0, 19, 59))

    expect(
      calculateSessionMinutes(
        [
          { eventType: "start", occurredAt: atMinute(0) },
          { eventType: "force_end", occurredAt: forceEndedAt },
        ],
        atMinute(30),
      ),
    ).toEqual({ totalPlayMinutes: 19, totalBreakMinutes: 0 })
  })
  test("イベントが逆行しても各区間を0でクランプし負の分数を出さない", () => {
    expect(
      calculateSessionMinutes(
        [
          { eventType: "start", occurredAt: atMinute(30) },
          { eventType: "break", occurredAt: atMinute(10) },
          { eventType: "resume", occurredAt: atMinute(5) },
          { eventType: "end", occurredAt: atMinute(20) },
        ],
        atMinute(20),
      ),
    ).toEqual({ totalPlayMinutes: 15, totalBreakMinutes: 0 })
  })

  test("endTimeが開始より前でも稼働分数は0になる", () => {
    expect(
      calculateSessionMinutes(
        [{ eventType: "start", occurredAt: atMinute(30) }],
        atMinute(10),
      ),
    ).toEqual({ totalPlayMinutes: 0, totalBreakMinutes: 0 })
  })
})
