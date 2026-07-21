type RuleRateSource = {
  targetRateLabel?: string | null;
  targetRateLabels?: string[] | null;
  params?: unknown;
};

function normalizeRateLabels(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return [
    ...new Set(
      values.flatMap((value) => {
        if (typeof value !== "string") return [];
        const normalized = value.trim();
        return normalized ? [normalized] : [];
      }),
    ),
  ];
}

export function getPointRuleTargetRateLabels(rule: RuleRateSource): string[] {
  const direct = normalizeRateLabels(rule.targetRateLabels);
  if (direct.length > 0) return direct;

  if (rule.params && typeof rule.params === "object" && !Array.isArray(rule.params)) {
    const params = rule.params as { targetRateLabels?: unknown };
    const stored = normalizeRateLabels(params.targetRateLabels);
    if (stored.length > 0) return stored;
  }

  const legacy = rule.targetRateLabel?.trim();
  return legacy ? [legacy] : [];
}

export function pointRuleAppliesToRate(
  rule: RuleRateSource,
  rateLabel: string | null | undefined,
): boolean {
  const targetRateLabels = getPointRuleTargetRateLabels(rule);
  if (targetRateLabels.length === 0) return true;
  const normalizedRateLabel = rateLabel?.trim();
  return Boolean(normalizedRateLabel && targetRateLabels.includes(normalizedRateLabel));
}
