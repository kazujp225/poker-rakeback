import { expect, test } from "@playwright/test";
import {
  earnedAchievementRewards,
  simulateAchievementRule,
  simulateContinuousRule,
} from "../src/lib/points/campaign-rule-simulator";
import { calculateSessionPointsV2 } from "../src/lib/points/calculate";

test.describe("キャンペーンポイントルール", () => {
  test("継続付与型はティアごとの時間帯を別レートで計算する", () => {
    const params = {
      tiers: [
        { minHours: 0, intervalMinutes: 60, points: 10 },
        {
          minHours: 5,
          intervalMinutes: 30,
          points: 10,
          specialReward: "コンドミニアム宿泊",
        },
      ],
    };

    const result = simulateContinuousRule(7 * 60, params);
    expect(result.totalPoints).toBe(90);
    expect(result.breakdown).toHaveLength(2);
    expect(result.specialRewards).toEqual([
      "5時間到達: コンドミニアム宿泊",
    ]);
    expect(simulateContinuousRule(5 * 60, params).specialRewards).toEqual([
      "5時間到達: コンドミニアム宿泊",
    ]);
  });

  test("実際の通常ポイント計算もティア配列を使用する", () => {
    const result = calculateSessionPointsV2(
      7 * 60,
      [],
      [
        {
          id: "tier-rule",
          campaignId: "campaign",
          type: "continuous",
          params: {
            minutesPerPoint: 60,
            pointsPerUnit: 10,
            tiers: [
              { minHours: 0, intervalMinutes: 60, points: 10 },
              { minHours: 5, intervalMinutes: 30, points: 10 },
            ],
          },
          status: "active",
          createdAt: new Date().toISOString(),
        },
      ],
    );

    expect(result.regularGrant?.points).toBe(90);
  });

  test("達成報酬型は複数マイルストーンとループ回数を合算する", () => {
    const params = {
      milestones: [
        { thresholdHours: 2, points: 50 },
        { thresholdHours: 4, points: 100 },
      ],
      loop: {
        enabled: true,
        startHours: 4,
        intervalHours: 2,
        points: 25,
      },
    };

    const result = simulateAchievementRule(9 * 60, params);
    expect(result.totalPoints).toBe(200);
    expect(result.breakdown).toHaveLength(4);
    expect(earnedAchievementRewards(4 * 60, params)).toHaveLength(2);
  });

  test("従来の単一条件パラメータも引き続き計算できる", () => {
    expect(
      simulateContinuousRule(120, {
        minutesPerPoint: 30,
        pointsPerUnit: 5,
      }).totalPoints,
    ).toBe(20);
    expect(
      simulateAchievementRule(600, {
        thresholdMinutes: 600,
        bonusPoints: 500,
      }).totalPoints,
    ).toBe(500);
  });
});
