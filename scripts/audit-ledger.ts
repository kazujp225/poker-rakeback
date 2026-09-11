/**
 * R-01 / R-02: ポイント台帳の突合（読み取り専用）。
 * 現在の負債と、最新承認バッチの記録時点における残高の乖離を検出する。
 * balanceAfter は過去のスナップショットなので現在残高とは直接比較しない。
 *
 *   DATABASE_URL=postgresql://... npx tsx scripts/audit-ledger.ts > audit-ledger.csv
 *
 * R-02 は記録時点の不一致を示し、残高調整が必要であることを意味しない。
 * 検出内容と元取引を確認して原因を調査する。既存行の更新や是正行の追加は行わない。
 */
import pg from "pg";

import { calculateBalanceDetail } from "../src/lib/points/balance-calculation";

import { findBalanceSnapshotDrift, type LedgerRow } from "../src/lib/points/ledger-audit";
import { CONFIRMED_LEDGER_STATUSES } from "../src/lib/points/ledger-status";

/**
 * マネージドPostgres（Supabase pooler 等）は中間CAが既定のトラストストアに
 * 無く、証明書検証で接続できないことがある。運用時の読み取り専用スクリプトに
 * 限り DB_SSL_NO_VERIFY=1 で検証を外せるようにする（通信自体は暗号化される）。
 * アプリ本体では I-06 / W-07 のとおり検証なしの接続を禁止している。
 */
function poolConfig(connectionString: string): pg.PoolConfig {
  const noVerify = process.env.DB_SSL_NO_VERIFY === "1";
  if (!noVerify) return { connectionString, max: 2 };

  const url = new URL(connectionString);
  url.searchParams.delete("sslmode");
  return {
    connectionString: url.toString(),
    max: 2,
    ssl: { rejectUnauthorized: false },
  };
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set");
  const pool = new pg.Pool(poolConfig(databaseUrl));
  const now = new Date();

  try {
    const { rows } = await pool.query<LedgerRow>(
      `SELECT id, "playerId", "entryType", "pointsDelta", "balanceAfter", status,
              "effectiveAt", "expiresAt", "createdAt", "approvedAt"
       FROM point_ledger_entries
       WHERE status = ANY($1::text[])
       ORDER BY "playerId", "effectiveAt", "createdAt", id`,
      [[...CONFIRMED_LEDGER_STATUSES]],
    );

    const byPlayer = new Map<string, LedgerRow[]>();
    for (const row of rows) {
      const bucket = byPlayer.get(row.playerId) ?? [];
      bucket.push(row);
      byPlayer.set(row.playerId, bucket);
    }

    const snapshotDrift = new Map(findBalanceSnapshotDrift(rows, now).map(row => [row.playerId, row]));

    console.log(
      [
        "playerId",
        "entries",
        "recalculatedAvailable",
        "recalculatedDebt",
        "recalculatedSigned",
        "recordedBalanceAfter",
        "recalculatedSnapshot",
        "balanceAfterDrift",
        "issues",
      ].join(","),
    );

    let debtPlayers = 0;
    let driftPlayers = 0;

    for (const [playerId, entries] of byPlayer) {
      const detail = calculateBalanceDetail(entries, now);
      const signed = detail.available - detail.debt;
      const snapshot = snapshotDrift.get(playerId);
      // Snapshot values are populated only for R-02 findings; R-01 uses current debt.
      const drift = snapshot ? snapshot.recorded - snapshot.recalculated : 0;

      const issues: string[] = [];
      if (detail.debt > 0) {
        issues.push("R-01:debt");
        debtPlayers += 1;
      }
      if (drift !== 0) {
        issues.push("R-02:drift");
        driftPlayers += 1;
      }
      if (issues.length === 0) continue;

      console.log(
        [
          playerId,
          entries.length,
          detail.available,
          detail.debt,
          signed,
          snapshot?.recorded,
          snapshot?.recalculated,
          drift,
          issues.join("|"),
        ]
          .map(csvCell)
          .join(","),
      );
    }

    console.error("");
    console.error(`players scanned : ${byPlayer.size}`);
    console.error(`R-01 debt > 0   : ${debtPlayers}`);
    console.error(`R-02 drift != 0 : ${driftPlayers}`);
    if (debtPlayers > 0 || driftPlayers > 0) {
      console.error("検出内容と元取引を確認し、原因を調査してください。R-02 の乖離だけを根拠に残高を調整しないでください。");
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
