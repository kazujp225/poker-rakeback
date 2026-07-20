type RuleTargetSource = {
  targetRoomId?: string | null;
  targetRoomIds?: string[] | null;
  params?: unknown;
};

function normalizeRoomIds(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return [
    ...new Set(
      values.filter(
        (value): value is string =>
          typeof value === "string" && value.trim().length > 0,
      ),
    ),
  ];
}

export function getPointRuleTargetRoomIds(rule: RuleTargetSource): string[] {
  const direct = normalizeRoomIds(rule.targetRoomIds);
  if (direct.length > 0) return direct;

  if (rule.params && typeof rule.params === "object" && !Array.isArray(rule.params)) {
    const params = rule.params as { targetRoomIds?: unknown };
    const stored = normalizeRoomIds(params.targetRoomIds);
    if (stored.length > 0) return stored;
  }

  return rule.targetRoomId ? [rule.targetRoomId] : [];
}

export function pointRuleAppliesToRoom(
  rule: RuleTargetSource,
  roomId: string,
): boolean {
  const targetRoomIds = getPointRuleTargetRoomIds(rule);
  return targetRoomIds.length === 0 || targetRoomIds.includes(roomId);
}

export function isAllRoomsPointRule(rule: RuleTargetSource): boolean {
  return getPointRuleTargetRoomIds(rule).length === 0;
}
