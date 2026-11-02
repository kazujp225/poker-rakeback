"use server";

import { requireShopContext } from "@/lib/auth/require-role";
import { getApprovedPointHistory, getPendingPoints } from "@/lib/actions/points";
import { db } from "@/lib/db";

/**
 * 店舗ポイント承認画面の読み取りを1リクエストに束ねる。
 * Server Action はクライアントで直列実行されるため、2件を別々に呼ぶと待ちが積み上がる。
 */
export async function getShopPointApprovalsData(roomId: string) {
  await requireShopContext(roomId);
  const [pending, history, room] = await Promise.all([
    getPendingPoints(roomId),
    getApprovedPointHistory(roomId),
    // 日時は店舗の国の時刻で表示する。roomId は requireShopContext で照合済み。
    db.pokerRoom.findUnique({ where: { id: roomId }, select: { country: { select: { timezone: true } } } }),
  ]);
  return { pending, history, roomTimezone: room?.country?.timezone ?? null };
}
