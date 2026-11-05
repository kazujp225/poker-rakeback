type MergeableRecord = {
  sessionId: string
  promoTitle: string
  reward: number
  note: string | null
  month: string
  date: string
  startTime: string
}

/**
 * 店舗の稼働シートは、1回の稼働を1行で出す。
 * 特典を指定していない過去の稼働は期間が重なる特典ごとにレポートへ載るため、
 * そのまま並べると同じ稼働が特典の数だけ重複して見える。特典名は「／」で並べてまとめる。
 * 並びは稼働の開始順（店舗の現地日付・時刻）。
 */
export function mergeShopReportRecordsBySession<T extends MergeableRecord>(records: T[]): T[] {
  const bySession = new Map<string, T>()
  for (const record of records) {
    const existing = bySession.get(record.sessionId)
    if (!existing) {
      bySession.set(record.sessionId, { ...record })
      continue
    }
    const titles = existing.promoTitle.split("／")
    if (!titles.includes(record.promoTitle)) existing.promoTitle = [...titles, record.promoTitle].join("／")
    // 付与ポイントは特典ごとに付くので合計する。稼働時間・バイイン数は同じ稼働なので重ねない。
    existing.reward += record.reward
    if (!existing.note && record.note) existing.note = record.note
  }
  const sortKey = (record: T) =>
    `${record.month}-${record.date} ${record.startTime}`
  return [...bySession.values()].sort((left, right) => sortKey(left).localeCompare(sortKey(right)))
}
