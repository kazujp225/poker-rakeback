export type ContinuousTier = {
  minHours: number;
  intervalMinutes: number;
  points: number;
  specialReward?: string;
};

export type AchievementMilestone = {
  thresholdHours: number;
  points: number;
};

export type AchievementLoop = {
  enabled: boolean;
  startHours: number;
  intervalHours: number;
  points: number;
};

export type PointRuleSimulation = {
  totalPoints: number;
  breakdown: string[];
  specialRewards: string[];
};

export type EarnedAchievementReward = {
  key: string;
  label: string;
  points: number;
};

function objectParams(params: unknown): Record<string, unknown> {
  return params && typeof params === "object" && !Array.isArray(params)
    ? (params as Record<string, unknown>)
    : {};
}

function finiteNumber(value: unknown, fallback = 0) {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function formatHours(hours: number) {
  return Number.isInteger(hours) ? `${hours}` : `${Number(hours.toFixed(2))}`;
}

export function normalizeContinuousTiers(params: unknown): ContinuousTier[] {
  const source = objectParams(params);
  const rows = Array.isArray(source.tiers) ? source.tiers : [];
  const normalized: ContinuousTier[] = rows
    .map<ContinuousTier>((row) => {
      const value = objectParams(row);
      return {
        minHours: Math.max(0, finiteNumber(value.minHours)),
        intervalMinutes: Math.max(0, finiteNumber(value.intervalMinutes)),
        points: Math.max(0, Math.round(finiteNumber(value.points))),
        specialReward:
          typeof value.specialReward === "string" && value.specialReward.trim()
            ? value.specialReward.trim()
            : undefined,
      } satisfies ContinuousTier;
    })
    .filter((tier) => tier.intervalMinutes > 0 && tier.points > 0);

  if (normalized.length === 0) {
    const intervalMinutes = finiteNumber(source.minutesPerPoint);
    const points = Math.round(finiteNumber(source.pointsPerUnit));
    if (intervalMinutes > 0 && points > 0) {
      normalized.push({ minHours: 0, intervalMinutes, points });
    }
  }

  const byThreshold = new Map<number, ContinuousTier>();
  for (const tier of normalized) byThreshold.set(tier.minHours, tier);
  return [...byThreshold.values()].sort((left, right) => left.minHours - right.minHours);
}

export function simulateContinuousRule(
  playMinutes: number,
  params: unknown,
): PointRuleSimulation {
  const safeMinutes = Math.max(0, finiteNumber(playMinutes));
  const tiers = normalizeContinuousTiers(params);
  let totalPoints = 0;
  const breakdown: string[] = [];
  const specialRewards: string[] = [];

  tiers.forEach((tier, index) => {
    const startMinutes = tier.minHours * 60;
    const nextTier = tiers[index + 1];
    const nextStartMinutes = nextTier ? nextTier.minHours * 60 : safeMinutes;
    const tierMinutes = Math.max(
      0,
      Math.min(safeMinutes, nextStartMinutes) - startMinutes,
    );
    if (tier.specialReward && safeMinutes >= startMinutes) {
      specialRewards.push(`${formatHours(tier.minHours)}時間到達: ${tier.specialReward}`);
    }
    if (tierMinutes <= 0) return;

    const intervals = Math.floor(tierMinutes / tier.intervalMinutes);
    const points = intervals * tier.points;
    totalPoints += points;
    const rangeLabel = tiers[index + 1]
      ? `${formatHours(tier.minHours)}〜${formatHours(tiers[index + 1].minHours)}時間`
      : `${formatHours(tier.minHours)}時間以上`;
    breakdown.push(
      `${rangeLabel}: ${intervals}回 × ${tier.points.toLocaleString()}pt = ${points.toLocaleString()}pt`,
    );

  });

  return { totalPoints, breakdown, specialRewards };
}

export function normalizeAchievementMilestones(
  params: unknown,
): AchievementMilestone[] {
  const source = objectParams(params);
  const rows = Array.isArray(source.milestones) ? source.milestones : [];
  const normalized = rows
    .map((row) => {
      const value = objectParams(row);
      return {
        thresholdHours: Math.max(0, finiteNumber(value.thresholdHours)),
        points: Math.max(0, Math.round(finiteNumber(value.points))),
      } satisfies AchievementMilestone;
    })
    .filter((milestone) => milestone.thresholdHours > 0 && milestone.points > 0);

  if (normalized.length === 0) {
    const thresholdMinutes = finiteNumber(source.thresholdMinutes);
    const points = Math.round(finiteNumber(source.bonusPoints));
    if (thresholdMinutes > 0 && points > 0) {
      normalized.push({ thresholdHours: thresholdMinutes / 60, points });
    }
  }

  const byThreshold = new Map<number, AchievementMilestone>();
  for (const milestone of normalized) {
    byThreshold.set(milestone.thresholdHours, milestone);
  }
  return [...byThreshold.values()].sort(
    (left, right) => left.thresholdHours - right.thresholdHours,
  );
}

export function normalizeAchievementLoop(params: unknown): AchievementLoop {
  const source = objectParams(params);
  const loop = objectParams(source.loop);
  return {
    enabled: loop.enabled === true,
    startHours: Math.max(0, finiteNumber(loop.startHours)),
    intervalHours: Math.max(0, finiteNumber(loop.intervalHours)),
    points: Math.max(0, Math.round(finiteNumber(loop.points))),
  };
}

export function earnedAchievementRewards(
  playMinutes: number,
  params: unknown,
): EarnedAchievementReward[] {
  const safeMinutes = Math.max(0, finiteNumber(playMinutes));
  const rewards: EarnedAchievementReward[] = [];

  for (const milestone of normalizeAchievementMilestones(params)) {
    const thresholdMinutes = Math.round(milestone.thresholdHours * 60);
    if (safeMinutes < thresholdMinutes) continue;
    rewards.push({
      key: `milestone:${thresholdMinutes}`,
      label: `${formatHours(milestone.thresholdHours)}時間到達`,
      points: milestone.points,
    });
  }

  const loop = normalizeAchievementLoop(params);
  if (
    loop.enabled &&
    loop.intervalHours > 0 &&
    loop.points > 0 &&
    safeMinutes >= loop.startHours * 60
  ) {
    const completedLoops = Math.min(
      1000,
      Math.floor(
        (safeMinutes - loop.startHours * 60) /
          (loop.intervalHours * 60),
      ),
    );
    for (let index = 1; index <= completedLoops; index += 1) {
      rewards.push({
        key: `loop:${index}`,
        label: `${formatHours(loop.startHours + loop.intervalHours * index)}時間 ループ${index}回目`,
        points: loop.points,
      });
    }
  }

  return rewards;
}

export function simulateAchievementRule(
  playMinutes: number,
  params: unknown,
): PointRuleSimulation {
  const rewards = earnedAchievementRewards(playMinutes, params);
  return {
    totalPoints: rewards.reduce((sum, reward) => sum + reward.points, 0),
    breakdown: rewards.map(
      (reward) => `${reward.label}: ${reward.points.toLocaleString()}pt`,
    ),
    specialRewards: [],
  };
}
