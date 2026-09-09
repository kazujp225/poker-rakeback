import { describe, expect, test } from "vitest"
import pg from "pg"
import { calculateBalanceDetail, type BalanceEntry } from "./balance-calculation"
import { CONFIRMED_LEDGER_STATUSES } from "./ledger-status"

/**
 * M-25: 台帳の不変条件「全プレイヤーで debt = 0」。
 *
 * R-01 / R-02 のデータ修復は、このテストが GREEN になることをもって
 * 完了と判定する。CI では隔離DBの seed データに対して実行する。
 * LEDGER_INVARIANT_DATABASE_URL が無い環境ではスキップする。
 */
const databaseUrl = process.env.LEDGER_INVARIANT_DATABASE_URL

type LedgerRow = BalanceEntry & { playerId: string; balanceAfter: number; approvedAt?: Date | null }

async function loadConfirmedLedger(connectionString: string): Promise<LedgerRow[]> {
  const pool = new pg.Pool({ connectionString, max: 2 })
  try {
    const { rows } = await pool.query<{
      id: string
      playerId: string
      entryType: string
      pointsDelta: number
      balanceAfter: number
      effectiveAt: Date
      expiresAt: Date | null
      createdAt: Date
      approvedAt: Date | null
    }>(
      `SELECT id, "playerId", "entryType", "pointsDelta", "balanceAfter",
              "effectiveAt", "expiresAt", "createdAt", "approvedAt"
       FROM point_ledger_entries
       WHERE status = ANY($1::text[])
       ORDER BY "playerId", "effectiveAt", "createdAt", id`,
      [[...CONFIRMED_LEDGER_STATUSES]],
    )
    return rows
  } finally {
    await pool.end()
  }
}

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
    const latestTime = Math.max(...entries.map(recordedAt))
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

describe("ledger invariant", () => {
  test("負債を持つプレイヤーを検出できる（検出ロジック自体の確認）", () => {
    const now = new Date("2026-08-28T00:00:00.000Z")
    const rows: LedgerRow[] = [
      {
        id: "spend-1",
        playerId: "player-broken",
        entryType: "purchase",
        pointsDelta: -500,
        balanceAfter: -500,
        effectiveAt: new Date("2026-08-01T00:00:00.000Z"),
        expiresAt: null,
        createdAt: new Date("2026-08-01T00:00:00.000Z"),
      },
      {
        id: "grant-1",
        playerId: "player-ok",
        entryType: "grant",
        pointsDelta: 100,
        balanceAfter: 100,
        effectiveAt: new Date("2026-08-01T00:00:00.000Z"),
        expiresAt: null,
        createdAt: new Date("2026-08-01T00:00:00.000Z"),
      },
    ]

    expect(findPlayersWithDebt(rows, now)).toEqual([
      { playerId: "player-broken", debt: 500 },
    ])
  })

  test("balanceAfter の乖離を検出できる", () => {
    const now = new Date("2026-08-28T00:00:00.000Z")
    const rows: LedgerRow[] = [
      {
        id: "grant-1",
        playerId: "player-drift",
        entryType: "grant",
        pointsDelta: 100,
        balanceAfter: 999,
        effectiveAt: new Date("2026-08-01T00:00:00.000Z"),
        expiresAt: null,
        createdAt: new Date("2026-08-01T00:00:00.000Z"),
      },
    ]

    expect(findBalanceSnapshotDrift(rows, now)).toEqual([
      { playerId: "player-drift", recorded: 999, recalculated: 100 },
    ])
  })

  test("過去日付の申請を後から承認した時は承認時点の最終残高を使う", () => {
    const first: LedgerRow = {
      id: "first", playerId: "player", entryType: "grant", pointsDelta: 100,
      balanceAfter: 100, effectiveAt: new Date("2026-08-01"),
      createdAt: new Date("2026-08-01"), approvedAt: new Date("2026-08-01"), expiresAt: null,
    }
    const backdated: LedgerRow = {
      ...first, id: "backdated", pointsDelta: 50, balanceAfter: 150,
      effectiveAt: new Date("2026-07-31"), createdAt: new Date("2026-07-31"),
      approvedAt: new Date("2026-08-02"),
    }
    expect(findBalanceSnapshotDrift([backdated, first], new Date("2026-08-03"))).toEqual([])
    expect(findBalanceSnapshotDrift([{ ...backdated, balanceAfter: 149 }, first], new Date("2026-08-03")))
      .toEqual([{ playerId: "player", recorded: 149, recalculated: 150 }])
  })

  test("記帳後の期限切れを過去のスナップショット破損と誤検知しない", () => {
    const row: LedgerRow = {
      id: "expired", playerId: "player", entryType: "grant", pointsDelta: 100,
      balanceAfter: 100, effectiveAt: new Date("2026-08-01"),
      createdAt: new Date("2026-08-01"), expiresAt: new Date("2026-08-02"),
    }
    expect(findBalanceSnapshotDrift([row], new Date("2026-08-03"))).toEqual([])
  })

  test("同時承認バッチに最終残高が必要で、入力順に依存しない", () => {
    const row: LedgerRow = {
      id: "one", playerId: "player", entryType: "grant", pointsDelta: 100,
      balanceAfter: 100, effectiveAt: new Date("2026-08-01"),
      createdAt: new Date("2026-08-01"), approvedAt: new Date("2026-08-02"), expiresAt: null,
    }
    const final = { ...row, id: "two", balanceAfter: 200 }
    expect(findBalanceSnapshotDrift([final, row], new Date("2026-08-03"))).toEqual([])
    expect(findBalanceSnapshotDrift([row, { ...final, balanceAfter: 199 }], new Date("2026-08-03")))
      .toEqual([{ playerId: "player", recorded: 199, recalculated: 200 }])
  })

  test.skipIf(!databaseUrl)(
    "全プレイヤーで debt = 0（LEDGER_INVARIANT_DATABASE_URL 指定時のみ）",
    async () => {
      const rows = await loadConfirmedLedger(databaseUrl as string)
      const offenders = findPlayersWithDebt(rows)
      const drifted = findBalanceSnapshotDrift(rows)

      expect(
        offenders,
        `debt > 0 のプレイヤー: ${offenders.map((o) => `${o.playerId}=${o.debt}`).join(", ")}`,
      ).toEqual([])
      expect(
        drifted,
        `balanceAfter が乖離: ${drifted.map((d) => `${d.playerId}:${d.recorded}!=${d.recalculated}`).join(", ")}`,
      ).toEqual([])
    },
    60_000,
  )
})
