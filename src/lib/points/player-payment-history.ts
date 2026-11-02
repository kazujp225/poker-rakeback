type Purchase = {
  id: string; room: { name: string; country?: { timezone: string } | null }; productName: string; productCategory: string;
  pointsUsed: number; status: string; purchasedAt: Date; voidedAt: Date | null; voidReason: string | null;
};
type Adjustment = {
  id: string; pointsDelta: number; note: string | null; effectiveAt: Date;
};

export function playerPaymentHistory(purchases: Purchase[], adjustments: Adjustment[]) {
  return [
    ...purchases.map((purchase) => ({
      id: purchase.id,
      roomName: purchase.room.name,
      // 決済は店舗で行うため、時刻は店舗の国の現地時刻で表示する。
      roomTimezone: purchase.room.country?.timezone ?? null,
      productName: purchase.productName,
      productCategory: purchase.productCategory,
      pointsUsed: purchase.pointsUsed,
      pointsDelta: -purchase.pointsUsed,
      status: purchase.status,
      purchasedAt: purchase.purchasedAt.toISOString(),
      voidedAt: purchase.voidedAt?.toISOString() ?? null,
      voidReason: purchase.voidReason,
      note: null as string | null,
    })),
    ...adjustments.map((entry) => ({
      id: `ledger:${entry.id}`,
      roomName: "管理者",
      // 管理者の調整は店舗に紐づかないため日本時間で表示する。
      roomTimezone: null as string | null,
      productName: entry.pointsDelta < 0 ? "管理者によるポイント減算" : "管理者によるポイント付与",
      productCategory: "admin_adjustment",
      pointsUsed: Math.abs(entry.pointsDelta),
      pointsDelta: entry.pointsDelta,
      status: "completed",
      purchasedAt: entry.effectiveAt.toISOString(),
      voidedAt: null,
      voidReason: null,
      note: entry.note,
    })),
  ].sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt) || b.id.localeCompare(a.id));
}
