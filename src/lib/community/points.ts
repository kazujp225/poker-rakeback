import { db } from "@/lib/db";
import { calculatePlayerBalanceDetail } from "@/lib/points/balance";
import { CONFIRMED_LEDGER_STATUSES } from "@/lib/points/ledger-status";

/**
 * コミュニティサイトへ渡すポイント情報。
 * 残高と獲得合計は、会員本人のマイページ（getPlayerPointsSummary）と同じ定義にそろえる。
 * 店舗・稼働・メモなど、台帳の内部情報は外へ出さない。
 */

export const COMMUNITY_HISTORY_DEFAULT_LIMIT = 20;
export const COMMUNITY_HISTORY_MAX_LIMIT = 100;

/** 獲得合計に数える種類。マイページの「獲得合計」と同じ（稼働による付与と達成ボーナス）。 */
const EARNED_ENTRY_TYPES = ["grant", "grant_bonus"];

export type CommunityHistoryType = "earn" | "use" | "refund" | "adjust" | "expire" | "other";

export type CommunityPoints = {
  balance: number;
  totalEarned: number;
  asOf: Date;
};

export type CommunityHistoryItem = {
  id: string;
  occurredAt: Date;
  type: CommunityHistoryType;
  points: number;
};

export type CommunityHistoryPage =
  | { ok: true; items: CommunityHistoryItem[]; nextCursor: string | null }
  | { ok: false; reason: "invalid_cursor" };

const HISTORY_TYPE_BY_ENTRY_TYPE: Record<string, CommunityHistoryType> = {
  grant: "earn",
  grant_bonus: "earn",
  point2_activate: "earn",
  purchase: "use",
  exchange_reserve: "use",
  exchange_confirm: "use",
  purchase_refund: "refund",
  exchange_cancel: "refund",
  adjust: "adjust",
  expire: "expire",
};

export function communityHistoryType(entryType: string): CommunityHistoryType {
  return HISTORY_TYPE_BY_ENTRY_TYPE[entryType] ?? "other";
}

export async function loadCommunityPoints(playerId: string): Promise<CommunityPoints> {
  return db.$transaction(
    async (tx) => {
      // 残高と獲得合計を同じ時点のスナップショットで読む。
      const asOf = new Date();
      const [detail, earned] = await Promise.all([
        calculatePlayerBalanceDetail(tx, playerId, asOf),
        tx.pointLedgerEntry.aggregate({
          where: {
            playerId,
            entryType: { in: EARNED_ENTRY_TYPES },
            status: { in: [...CONFIRMED_LEDGER_STATUSES] },
          },
          _sum: { pointsDelta: true },
        }),
      ]);
      return {
        // 会員本人に見せる残高と同じく、マイナスは0として返す。
        balance: Math.max(0, detail.available - detail.debt),
        totalEarned: earned._sum.pointsDelta ?? 0,
        asOf,
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

/** 確定済みの付与／利用だけを新しい順に返す。続きは最後の id を cursor に渡す。 */
export async function loadCommunityHistory(
  playerId: string,
  options: { limit: number; cursor: string | null },
): Promise<CommunityHistoryPage> {
  const anchor = options.cursor
    ? await db.pointLedgerEntry.findFirst({
        where: { id: options.cursor, playerId },
        select: { id: true, createdAt: true },
      })
    : null;
  if (options.cursor && !anchor) return { ok: false, reason: "invalid_cursor" };

  const rows = await db.pointLedgerEntry.findMany({
    where: {
      playerId,
      status: { in: [...CONFIRMED_LEDGER_STATUSES] },
      pointsDelta: { not: 0 },
      ...(anchor && {
        OR: [
          { createdAt: { lt: anchor.createdAt } },
          { createdAt: anchor.createdAt, id: { lt: anchor.id } },
        ],
      }),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: options.limit + 1,
    select: { id: true, entryType: true, pointsDelta: true, createdAt: true },
  });
  const page = rows.slice(0, options.limit);
  return {
    ok: true,
    items: page.map((row) => ({
      id: row.id,
      occurredAt: row.createdAt,
      type: communityHistoryType(row.entryType),
      points: row.pointsDelta,
    })),
    nextCursor: rows.length > options.limit ? page[page.length - 1].id : null,
  };
}
