/**
 * R-01 / R-24 / R-30 のデータ修復。
 *
 * 既定は dry-run。実際に書き込むには --apply を付ける。
 * --apply 時は、変更前の該当行を JSON でバックアップしてから
 * 1つのトランザクションで適用する。
 *
 *   DB_SSL_NO_VERIFY=1 DATABASE_URL=... npx tsx scripts/repair-production-data.ts
 *   DB_SSL_NO_VERIFY=1 DATABASE_URL=... npx tsx scripts/repair-production-data.ts --apply
 *
 * 方針（監査チェックリストの「直し方」に従う）:
 *  - 台帳の既存行は書き換えない。是正は entryType='adjust' の追記で表す
 *  - idempotencyKey を決定的に付け、二重実行しても増えないようにする
 */
import { writeFileSync } from "node:fs";

import pg from "pg";

import {
  calculateBalanceDetail,
  type BalanceEntry,
} from "../src/lib/points/balance-calculation";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set");

const apply = process.argv.includes("--apply");

/** 運用スクリプト限定の SSL 緩和（アプリ本体では禁止）。 */
function poolConfig(connectionString: string): pg.PoolConfig {
  if (process.env.DB_SSL_NO_VERIFY !== "1") return { connectionString, max: 2 };
  const url = new URL(connectionString);
  url.searchParams.delete("sslmode");
  return { connectionString: url.toString(), max: 2, ssl: { rejectUnauthorized: false } };
}

type LedgerRow = BalanceEntry & { playerId: string; balanceAfter: number };

async function main() {
  const pool = new pg.Pool(poolConfig(databaseUrl));
  const now = new Date();
  const backup: Record<string, unknown> = { takenAt: now.toISOString() };
  const plan: string[] = [];

  try {
    // ---- R-01: 負残高を adjust 行で 0 へ戻す --------------------------------
    const { rows: ledger } = await pool.query<LedgerRow>(
      `SELECT id, "playerId", "entryType", "pointsDelta", "balanceAfter",
              "effectiveAt", "expiresAt", "createdAt"
       FROM point_ledger_entries
       WHERE status IN ('approved', 'applied')
       ORDER BY "playerId", "effectiveAt", "createdAt", id`,
    );
    const byPlayer = new Map<string, LedgerRow[]>();
    for (const row of ledger) {
      const bucket = byPlayer.get(row.playerId) ?? [];
      bucket.push(row);
      byPlayer.set(row.playerId, bucket);
    }
    const debtFixes: Array<{ playerId: string; debt: number; balanceAfter: number }> = [];
    for (const [playerId, entries] of byPlayer) {
      const detail = calculateBalanceDetail(entries, now);
      if (detail.debt <= 0) continue;
      // 是正後の残高（available はそのまま、debt が 0 になる）
      debtFixes.push({ playerId, debt: detail.debt, balanceAfter: detail.available });
      plan.push(`R-01 adjust +${detail.debt} → player ${playerId}`);
    }
    backup.R01_players = debtFixes;

    // ---- R-24: 重複した為替レートの片方を空区間にして重なりを解消 ------------
    const { rows: overlaps } = await pool.query<{ keep_id: string; close_id: string }>(
      `SELECT a.id AS keep_id, b.id AS close_id
       FROM exchange_rates a
       JOIN exchange_rates b ON a."countryId" = b."countryId" AND a.id < b.id
       AND tsrange(a."effectiveFrom", COALESCE(a."effectiveTo", 'infinity'::timestamp))
        && tsrange(b."effectiveFrom", COALESCE(b."effectiveTo", 'infinity'::timestamp))`,
    );
    const rateIds = overlaps.flatMap((row) => [row.keep_id, row.close_id]);
    const { rows: rateBackup } = rateIds.length
      ? await pool.query(`SELECT * FROM exchange_rates WHERE id = ANY($1::text[])`, [rateIds])
      : { rows: [] };
    backup.R24_rates = rateBackup;
    for (const row of overlaps) {
      plan.push(`R-24 close ${row.close_id}（${row.keep_id} を残す）`);
    }

    // ---- R-30: 孤児プロモを参照する配布 -------------------------------------
    const { rows: orphanAllocations } = await pool.query(
      `SELECT * FROM unapproved_point_allocations u
       WHERE NOT EXISTS (SELECT 1 FROM content_items c WHERE c.id = u."promotionId")`,
    );
    backup.R30_allocations = orphanAllocations;
    const orphanPromotionIds = [
      ...new Set(orphanAllocations.map((row) => String(row.promotionId))),
    ];
    for (const promotionId of orphanPromotionIds) {
      plan.push(`R-30 placeholder ContentItem ${promotionId}（archived）を作成`);
    }
    if (orphanAllocations.length > 0) {
      plan.push(`R-30 孤児配布 ${orphanAllocations.length} 件を cancelled へ`);
    }

    console.log("=== 実行計画 ===");
    for (const line of plan) console.log(" -", line);
    if (plan.length === 0) console.log(" （修復対象なし）");

    if (!apply) {
      console.log("");
      console.log("dry-run（既定）。実際に書き込むには --apply を付ける。");
      return;
    }

    const backupPath = `repair-backup-${now.toISOString().replace(/[:.]/g, "-")}.json`;
    writeFileSync(backupPath, JSON.stringify(backup, null, 2));
    console.log("");
    console.log(`変更前の該当行を ${backupPath} に保存した。`);

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      for (const fix of debtFixes) {
        await client.query(
          `INSERT INTO point_ledger_entries
             (id, "playerId", "entryType", "pointsDelta", "balanceAfter", status,
              "idempotencyKey", "effectiveAt", "createdAt", "updatedAt", note)
           VALUES (gen_random_uuid()::text, $1, 'adjust', $2, $3, 'applied',
                   $4, now(), now(), now(), $5)
           ON CONFLICT ("idempotencyKey") DO NOTHING`,
          [
            fix.playerId,
            fix.debt,
            fix.balanceAfter,
            `sys:repair:R-01:${fix.playerId}`,
            `監査修復 R-01: 未返済 ${fix.debt}pt を是正（既存行は変更せず追記で表現）`,
          ],
        );
      }

      for (const row of overlaps) {
        // 開始と同時刻を終了に設定すると空区間になり、重なりが解消される。
        await client.query(
          `UPDATE exchange_rates SET "effectiveTo" = "effectiveFrom"
           WHERE id = $1 AND "effectiveTo" IS NULL`,
          [row.close_id],
        );
      }

      for (const promotionId of orphanPromotionIds) {
        // FK を張れるようにするための、参照専用のアーカイブ済みプレースホルダ。
        await client.query(
          `INSERT INTO content_items
             (id, kind, title, status, placement, "sortOrder",
              "targetAllRooms", "targetRoomIds", "createdAt", "updatedAt")
           VALUES ($1, 'promo', $2, 'archived', 'inline', 999, true, '{}', now(), now())
           ON CONFLICT (id) DO NOTHING`,
          [promotionId, `【監査修復】欠落プロモ ${promotionId}`],
        );
      }
      if (orphanAllocations.length > 0) {
        await client.query(
          `UPDATE unapproved_point_allocations SET status = 'cancelled'
           WHERE id = ANY($1::text[]) AND status <> 'cancelled'`,
          [orphanAllocations.map((row) => String(row.id))],
        );
      }

      await client.query("COMMIT");
      console.log("適用完了。preflight を再実行して確認すること。");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
