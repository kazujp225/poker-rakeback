import { expect, test } from "vitest"
import { calculateRatePlayPeriods, calculateRatePlaySegments } from "./rate-segments"

const at = (time: string) => new Date(`2026-11-27T${time}:00Z`)

test("レート変更ごとに、開始・終了時刻とプレイ時間を返す", () => {
  const events = [
    { eventType: "start", occurredAt: at("10:00"), rateLabel: "50/100" },
    { eventType: "transfer", occurredAt: at("13:00"), rateLabel: "100/200" },
    { eventType: "end", occurredAt: at("15:00") },
  ]
  expect(calculateRatePlayPeriods(events, at("15:00"))).toEqual([
    { rateLabel: "50/100", minutes: 180, startMs: at("10:00").getTime(), endMs: at("13:00").getTime() },
    { rateLabel: "100/200", minutes: 120, startMs: at("13:00").getTime(), endMs: at("15:00").getTime() },
  ])
  // 既存のレート別集計（ポイント計算用）は変わらない。
  expect(calculateRatePlaySegments(events, at("15:00"))).toEqual([
    { rateLabel: "50/100", minutes: 180 },
    { rateLabel: "100/200", minutes: 120 },
  ])
})

test("同じレートは休憩をはさんでも1つにまとめ、休憩時間はプレイ時間に含めない", () => {
  const events = [
    { eventType: "start", occurredAt: at("10:00"), rateLabel: "50/100" },
    { eventType: "break", occurredAt: at("11:00") },
    { eventType: "resume", occurredAt: at("11:30") },
    { eventType: "transfer", occurredAt: at("12:00"), rateLabel: "100/200" },
    { eventType: "end", occurredAt: at("13:00") },
  ]
  expect(calculateRatePlayPeriods(events, at("13:00"))).toEqual([
    { rateLabel: "50/100", minutes: 90, startMs: at("10:00").getTime(), endMs: at("12:00").getTime() },
    { rateLabel: "100/200", minutes: 60, startMs: at("12:00").getTime(), endMs: at("13:00").getTime() },
  ])
})
