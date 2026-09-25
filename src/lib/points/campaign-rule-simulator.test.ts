import { expect, test } from "vitest"
import { simulateContinuousRule } from "./campaign-rule-simulator"

test("到達した段階の単価を稼働時間すべてに掛ける", () => {
  const params = {
    tiers: [
      { minHours: 1, intervalMinutes: 60, points: 50 },
      { minHours: 6, intervalMinutes: 60, points: 100 },
      { minHours: 8, intervalMinutes: 60, points: 150 },
    ],
  }
  const pts = (h: number) => simulateContinuousRule(h * 60, params).totalPoints
  expect([0.5, 1, 5, 6, 7, 8, 5.9].map(pts)).toEqual([0, 50, 250, 600, 700, 1200, 250])
})
