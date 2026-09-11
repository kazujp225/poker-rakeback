import { calculateBalanceDetail, type BalanceEntry } from "./balance-calculation"

export type LedgerRow = BalanceEntry & { playerId: string; balanceAfter: number; approvedAt?: Date | null }

export function findPlayersWithDebt(rows: LedgerRow[], now = new Date()) {
  const byPlayer = new Map<string, BalanceEntry[]>()
  for (const row of rows) {
    const bucket = byPlayer.get(row.playerId) ?? []
    bucket.push(row)
    byPlayer.set(row.playerId, bucket)
  }

  const offenders: Array<{ playerId: string; debt: number }> = []
  for (const [playerId, entries] of byPlayer) {
    const detail = calculateBalanceDetail(entries, now)
    if (detail.debt > 0) offenders.push({ playerId, debt: detail.debt })
  }
  return offenders.sort((left, right) => right.debt - left.debt)
}

/**
 * balanceAfter は承認/記帳時点のスナップショットであり、現在残高ではない。
 * 過去のeffectiveAtを持つ申請が後から承認された場合も、承認時刻で最後を選ぶ。
 * 同一トランザクションで複数行を承認した場合はapprovedAtが共通になるので、
 * そのバッチに最終残高のスナップショットがあることを検証する。
 * 期限切れ後の現在残高は、上のdebt検査とは別に扱う。
 */
export function findBalanceSnapshotDrift(rows: LedgerRow[], now = new Date()) {
  const byPlayer = new Map<string, LedgerRow[]>()
  for (const row of rows) {
    const bucket = byPlayer.get(row.playerId) ?? []
    bucket.push(row)
    byPlayer.set(row.playerId, bucket)
  }

  const drifted: Array<{ playerId: string; recorded: number; recalculated: number }> = []
  for (const [playerId, entries] of byPlayer) {
    const recordedAt = (entry: LedgerRow) => (entry.approvedAt ?? entry.createdAt).getTime()
    const latestTime = entries.reduce((latest, entry) => Math.max(latest, recordedAt(entry)), -Infinity)
    const latestBatch = entries.filter(entry => recordedAt(entry) === latestTime)
    const asOf = new Date(Math.min(latestTime, now.getTime()))
    const detail = calculateBalanceDetail(entries, asOf)
    const recalculated = detail.available - detail.debt
    if (!latestBatch.some(entry => entry.balanceAfter === recalculated)) {
      drifted.push({ playerId, recorded: latestBatch[latestBatch.length - 1].balanceAfter, recalculated })
    }
  }
  return drifted.sort((left, right) => left.playerId.localeCompare(right.playerId))
}
