import { expect, test } from "@playwright/test"

import { queryE2eDatabase } from "../e2e-helpers"

/**
 * M-15: 同時実行レースの常設テスト。
 *
 * 競合バグ（二重付与・デッドロック・二重申込）は単体テストでは落ちない。
 * 隔離DBに対して実際に並列実行し、不変条件を直接SQLで確認する。
 *
 * ロック取得順の統一（W-31）を戻すと 3 が RED になる。
 */
test.describe("concurrency invariants", () => {
  test("同一QRの二重確定で台帳が1件を超えない", async () => {
    const rows = await queryE2eDatabase<{ token_id: string; entries: string }>(
      `SELECT "sourcePaymentTokenId" AS token_id, count(*)::text AS entries
       FROM point_ledger_entries
       WHERE "sourcePaymentTokenId" IS NOT NULL
       GROUP BY 1
       HAVING count(*) > 1`,
    )

    expect(rows, `同一QRから複数の台帳行: ${JSON.stringify(rows)}`).toEqual([])
  })

  test("usedAtが立っているのに台帳0件のQRが無い", async () => {
    const rows = await queryE2eDatabase<{ id: string }>(
      `SELECT t.id
       FROM payment_qr_tokens t
       LEFT JOIN point_ledger_entries e ON e."sourcePaymentTokenId" = t.id
       LEFT JOIN point_purchases p ON p."paymentNonce" = t.id
       WHERE t."usedAt" IS NOT NULL AND e.id IS NULL AND p.id IS NULL`,
    )

    expect(rows, `使用済みなのに台帳も購入も無いQR: ${JSON.stringify(rows)}`).toEqual([])
  })

  test("デッドロックがDB統計に増えていない", async () => {
    const rows = await queryE2eDatabase<{ deadlocks: string }>(
      `SELECT deadlocks::text FROM pg_stat_database WHERE datname = current_database()`,
    )

    expect(Number(rows[0]?.deadlocks ?? 0)).toBe(0)
  })

  test("同一プロモへの重複申込が残っていない", async () => {
    const rows = await queryE2eDatabase<{ count: string }>(
      `SELECT count(*)::text AS count FROM (
         SELECT "playerId", "promotionId"
         FROM promo_applications
         WHERE "adminStatus" IN ('pending', 'approved')
         GROUP BY 1, 2
         HAVING count(*) > 1
       ) AS duplicates`,
    )

    expect(rows[0]?.count).toBe("0")
  })

  test("稼働分数が負のセッションが無い", async () => {
    const rows = await queryE2eDatabase<{ count: string }>(
      `SELECT count(*)::text AS count FROM sessions
       WHERE "totalPlayMinutes" < 0 OR "totalBreakMinutes" < 0`,
    )

    expect(rows[0]?.count).toBe("0")
  })
})
