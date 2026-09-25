import { expect, test } from "vitest"
import { simulateAchievementRule, simulateContinuousRule } from "./campaign-rule-simulator"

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

test("達成型は到達した一番上の段階の額が合計になる", () => {
  const params = {
    milestones: [[10, 500], [25, 1500], [50, 4000], [75, 7000], [100, 10000], [125, 13500], [150, 16500], [175, 20000], [200, 24000]]
      .map(([thresholdHours, points]) => ({ thresholdHours, points })),
  }
  const pts = (h: number) => simulateAchievementRule(h * 60, params).totalPoints
  expect([5, 10, 30, 100, 200, 250].map(pts)).toEqual([0, 500, 1500, 10000, 24000, 24000])
})
