"use server";

import { requireAdmin } from "@/lib/auth/require-role";
import { getAdminPointEntries, getAdminPointSummary } from "@/lib/actions/points";
import { getAdminTodayPurchases } from "@/lib/actions/point-payments";
import {
  getAdminActiveSessions,
  getAdminSessionBuyins,
  getPendingSessionCorrectionRequests,
} from "@/lib/actions/sessions";

type Settled<T> = { ok: true; value: T } | { ok: false };

async function settle<T>(source: string, load: () => Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: true, value: await load() };
  } catch (error) {
    // 呼び出し元は「どのソースが落ちたか」だけを使う。詳細はサーバー側のログに残す。
    console.error(`[admin-dashboard] ${source} failed`, error);
    return { ok: false };
  }
}

/**
 * 管理ダッシュボードの読み取りを1リクエストに束ねる。
 * Next.js のクライアントは Server Action を1件ずつ直列に送るため、
 * 個別に呼ぶとウォーターフォールになる。サーバー側で並列化して1往復にする。
 * 失敗はソース単位で保持し、部分失敗UIの挙動を変えない。
 */
export async function getAdminDashboardBundle() {
  await requireAdmin();

  const [points, purchases, sessions, sessionCorrections] = await Promise.all([
    settle("points", async () => {
      const [page, summary, buyins] = await Promise.all([
        getAdminPointEntries({ filter: "pending", page: 1, pageSize: 50 }),
        getAdminPointSummary(),
        getAdminSessionBuyins({ pendingOnly: true }),
      ]);
      const pendingBuyins = buyins.filter((buyin) => buyin.status === "pending");
      return {
        entries: page.items,
        buyins: pendingBuyins,
        summary: {
          ...summary,
          pendingCount: summary.pendingCount + pendingBuyins.length,
        },
      };
    }),
    settle("purchases", () => getAdminTodayPurchases()),
    settle("sessions", () => getAdminActiveSessions()),
    settle("session-corrections", () => getPendingSessionCorrectionRequests()),
  ]);

  return {
    points,
    purchases,
    sessions,
    "session-corrections": sessionCorrections,
  };
}
