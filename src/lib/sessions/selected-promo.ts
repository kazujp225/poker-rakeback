/**
 * 稼働をどの特典申込に計上するか。
 *
 * 開始画面で選んだ特典は Session.promoApplicationId に保存する。
 * null / undefined は、選択を保存していなかった既存稼働。
 * 当時は期間が重なる承認済み特典すべてに計上していたので、その挙動を維持する。
 * 選択がある稼働は、その申込以外にはレポート・付与・達成集計へ出さない。
 */
export function sessionCountsTowardApplication(
  selectedApplicationId: string | null | undefined,
  applicationId: string | null | undefined,
): boolean {
  if (!selectedApplicationId) return true
  return selectedApplicationId === applicationId
}

/** 選択と、管理者が外した申込の両方を見る。除外が無ければ従来の判定だけ。 */
export function sessionVisibleOnApplication(
  selectedApplicationId: string | null | undefined,
  applicationId: string | null | undefined,
  excludedApplicationIds?: Iterable<string> | null,
): boolean {
  if (!sessionCountsTowardApplication(selectedApplicationId, applicationId)) return false
  if (!applicationId || !excludedApplicationIds) return true
  for (const excludedId of excludedApplicationIds) {
    if (excludedId === applicationId) return false
  }
  return true
}
