/**
 * R-01 / R-02: ポイント台帳の突合（読み取り専用）。
 *
 * 台帳を正本の順序（effectiveAt → createdAt → id）で走査し、
 *   - 負残高（debt > 0）
 *   - 最終行の balanceAfter と再計算値の乖離
 * を検出して CSV を出力する。書き込みは一切しない。
 *
 *   DATABASE_URL=postgresql://... npx tsx scripts/audit-ledger.ts > audit-ledger.csv
 *
 * 修復は本スクリプトの結果を根拠に、entryType='adjust' の是正行を
 * 追記する形で行う（既存行は書き換えない）。修復後に再実行して
 * 0件になることをもって R-01 / R-02 の完了とする。
 */
import pg from "pg";

import {
  calculateBalanceDetail,
  type BalanceEntry,
} from "../src/lib/points/balance-calculation";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set");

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

type LedgerRow = BalanceEntry & {
  playerId: string;
  balanceAfter: number;
  status: string;
};

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

async function main() {
  const pool = new pg.Pool(poolConfig(databaseUrl));
  const now = new Date();

  try {
    const { rows } = await pool.query<LedgerRow>(
      `SELECT id, "playerId", "entryType", "pointsDelta", "balanceAfter", status,
              "effectiveAt", "expiresAt", "createdAt"
       FROM point_ledger_entries
       WHERE status IN ('approved', 'applied')
       ORDER BY "playerId", "effectiveAt", "createdAt", id`,
    );

    const byPlayer = new Map<string, LedgerRow[]>();
    for (const row of rows) {
      const bucket = byPlayer.get(row.playerId) ?? [];
      bucket.push(row);
      byPlayer.set(row.playerId, bucket);
    }

    console.log(
      [
        "playerId",
        "entries",
        "recalculatedAvailable",
        "recalculatedDebt",
        "recalculatedSigned",
        "recordedBalanceAfter",
        "balanceAfterDrift",
        "issues",
      ].join(","),
    );

    let debtPlayers = 0;
    let driftPlayers = 0;

    for (const [playerId, entries] of byPlayer) {
      const detail = calculateBalanceDetail(entries, now);
      const signed = detail.available - detail.debt;
      const last = entries[entries.length - 1];
      const recorded = last?.balanceAfter ?? 0;
      const drift = recorded - signed;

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
          recorded,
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
      console.error("adjust 行での是正が必要。修復後に再実行して0件を確認すること。");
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
