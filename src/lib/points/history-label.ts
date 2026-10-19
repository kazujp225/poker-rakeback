export function manualPointHistoryLabel(entry: {
  entryType: string; pointsDelta: number; createdByActorType?: string | null;
  relatedSessionId?: string | null; relatedRuleId?: string | null;
  relatedExchangeId?: string | null; relatedPurchaseId?: string | null;
}): string | null {
  if (entry.createdByActorType !== "admin" || entry.relatedSessionId || entry.relatedRuleId || entry.relatedExchangeId || entry.relatedPurchaseId) return null;
  if (entry.entryType === "grant" && entry.pointsDelta > 0) return "管理者によるポイント付与";
  if (entry.entryType === "adjust" && entry.pointsDelta < 0) return "管理者によるポイント減算";
  return null;
}
