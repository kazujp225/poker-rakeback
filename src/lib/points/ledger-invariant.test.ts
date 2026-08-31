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

type LedgerRow = BalanceEntry & { playerId: string; balanceAfter: number }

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
    }>(
      `SELECT id, "playerId", "entryType", "pointsDelta", "balanceAfter",
              "effectiveAt", "expiresAt", "createdAt"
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
 * 最終行の balanceAfter が再計算した残高と一致するか（R-02 の完了判定）。
 * 台帳スナップショットの乖離は debt だけでは検出できない。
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
    const last = entries[entries.length - 1]
    if (!last) continue
    const detail = calculateBalanceDetail(entries, now)
    const recalculated = detail.available - detail.debt
    if (last.balanceAfter !== recalculated) {
      drifted.push({ playerId, recorded: last.balanceAfter, recalculated })
    }
  }
  return drifted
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
