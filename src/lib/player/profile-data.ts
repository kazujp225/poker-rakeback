import { db } from "@/lib/db"
import { toDateOnlyString } from "@/lib/time/zoned-date"

/**
 * 認証済みプレイヤーIDでプロフィールを読む。呼び出し側で requirePlayer 済みであること。
 * "use server" の外に置くのは、引数がクライアント制御になるServer Actionとして公開しないため。
 */
export async function loadPlayerProfile(playerId: string) {
  const player = await db.player.findUnique({
    where: { id: playerId },
    select: {
      id: true,
      email: true,
      realNameAlpha: true,
      dateOfBirth: true,
      screenName: true,
      phone: true,
      status: true,
      registrationStage: true,
      lastActiveAt: true,
      createdAt: true,
    },
  })
  if (!player) return null
  // date 型は ISO 文字列で返ると画面表示が壊れるため YYYY-MM-DD に揃える。
  return { ...player, dateOfBirth: toDateOnlyString(player.dateOfBirth) }
}
