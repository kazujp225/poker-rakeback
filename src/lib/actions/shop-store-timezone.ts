"use server";

import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

/**
 * ログイン中の店舗の国のタイムゾーン（IANA 名）。未設定なら null。
 * 店舗画面の「今月」「先月」などの暦日をクライアントで組み立てるために使う。
 * 店舗はクライアントから受け取らず、認証済みの店舗アカウントから決める。
 */
export async function getShopStoreTimezone(): Promise<string | null> {
  const user = await requireShopStaff();
  const room = await db.pokerRoom.findUnique({
    where: { id: user.scopeId },
    select: { country: { select: { timezone: true } } },
  });
  return room?.country?.timezone ?? null;
}
