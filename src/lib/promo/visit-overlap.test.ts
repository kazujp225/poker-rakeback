import { expect, test } from "vitest"
import { periodOverlapsSession, sessionLocalDays, visitOverlapsSession } from "./visit-overlap"

const visit = { visitStartDate: "2026-11-02", visitEndDate: "2026-11-05" }

test("前夜に始めて訪問開始日にまたぐ稼働は対象（マニラ 11/01 23:16〜11/02 02:28）", () => {
  const days = sessionLocalDays(new Date("2026-11-01T15:16:00Z"), new Date("2026-11-01T18:28:00Z"), "Asia/Manila")
  expect(days).toEqual({ startDay: "2026-11-01", endDay: "2026-11-02" })
  expect(visitOverlapsSession(visit, days)).toBe(true)
})

test("訪問開始日の前日に終わった稼働は対象外", () => {
  const days = sessionLocalDays(new Date("2026-11-01T10:00:00Z"), new Date("2026-11-01T15:59:00Z"), "Asia/Manila")
  expect(days).toEqual({ startDay: "2026-11-01", endDay: "2026-11-01" })
  expect(visitOverlapsSession(visit, days)).toBe(false)
})

test("訪問終了日の夜に始めて翌日にまたぐ稼働は対象、翌日に始めた稼働は対象外", () => {
  expect(visitOverlapsSession(visit, sessionLocalDays(new Date("2026-11-05T15:00:00Z"), new Date("2026-11-05T18:00:00Z"), "Asia/Manila"))).toBe(true)
  expect(visitOverlapsSession(visit, sessionLocalDays(new Date("2026-11-05T16:30:00Z"), new Date("2026-11-05T18:00:00Z"), "Asia/Manila"))).toBe(false)
})

test("稼働中（終了時刻なし）は開始日だけで判定し、日付は店舗の国で区切る", () => {
  // UTC 15:30 は東京では 11/02、マニラではまだ 11/01
  expect(sessionLocalDays(new Date("2026-11-01T15:30:00Z"), null, "Asia/Manila")).toEqual({ startDay: "2026-11-01", endDay: "2026-11-01" })
  expect(sessionLocalDays(new Date("2026-11-01T15:30:00Z"), null, "Asia/Tokyo")).toEqual({ startDay: "2026-11-02", endDay: "2026-11-02" })
})

test("キャンペーン期間も同じく重なりで判定する", () => {
  const days = { startDay: "2026-10-31", endDay: "2026-11-01" }
  expect(periodOverlapsSession({ start: "2026-11-01", end: "2026-11-30" }, days)).toBe(true)
  expect(periodOverlapsSession({ start: "2026-11-02", end: "2026-11-30" }, days)).toBe(false)
})
