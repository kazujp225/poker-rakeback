"use server"

import { db } from "@/lib/db"
import { requireAuth } from "@/lib/auth/require-role"
import type { ActionResult } from "./types"

export async function registerPlayerCard(
  playerId: string,
  roomId: string,
  cardNumber: string
): Promise<ActionResult<{ cardId: string }>> {
  try {
    const user = await requireAuth()

    // 権限チェック
    if (user.role === "player" && user.id !== playerId) {
      return { success: false, error: "他のプレイヤーのデータは編集できません" }
    }
    if (user.role === "shop_staff" && user.scopeId !== roomId) {
      return { success: false, error: "自店舗以外のデータは編集できません" }
    }

    const card = await db.$transaction(async (tx) => {
      const savedCard = await tx.playerCard.upsert({
        where: {
          playerId_roomId: {
            playerId,
            roomId,
          },
        },
        update: {
          cardNumber,
          registeredByActorType: user.role as any,
          registeredByActorId: user.id,
        },
        create: {
          playerId,
          roomId,
          cardNumber,
          registeredByActorType: user.role as any,
          registeredByActorId: user.id,
        },
      })

      await tx.player.update({
        where: { id: playerId },
        data: { registrationStage: "tier3" },
      })

      return savedCard
    })

    return { success: true, data: { cardId: card.id } }
  } catch (e) {
    const message = e instanceof Error ? e.message : "カード番号の登録に失敗しました"
    return { success: false, error: message }
  }
}

export async function getMyPlayerCards() {
  const user = await requireAuth()
  if (user.role !== "player") return []

  return db.playerCard.findMany({
    where: { playerId: user.id },
  })
}
