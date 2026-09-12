"use server";

import { requireShopContext } from "@/lib/auth/require-role";
import { getApprovedPointHistory, getPendingPoints } from "@/lib/actions/points";

/**
 * 店舗ポイント承認画面の読み取りを1リクエストに束ねる。
 * Server Action はクライアントで直列実行されるため、2件を別々に呼ぶと待ちが積み上がる。
 */
export async function getShopPointApprovalsData(roomId: string) {
  await requireShopContext(roomId);
  const [pending, history] = await Promise.all([
    getPendingPoints(roomId),
    getApprovedPointHistory(roomId),
  ]);
  return { pending, history };
}
