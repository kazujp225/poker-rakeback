"use server"

import { db } from "@/lib/db"
import { requirePlayer } from "@/lib/auth/require-role"
import type { ActionResult } from "./types"

export async function registerPlayerCard(
  roomId: string,
  cardNumber: string
): Promise<ActionResult<{ cardId: string }>> {
  const user = await requirePlayer()

  try {
    const card = await db.$transaction(async (tx) => {
      const card = await tx.playerCard.upsert({
        where: {
          playerId_roomId: {
            playerId: user.id,
            roomId,
          },
        },
        update: {
          cardNumber,
          registeredByActorType: "player",
          registeredByActorId: user.id,
        },
        create: {
          playerId: user.id,
          roomId,
          cardNumber,
          registeredByActorType: "player",
          registeredByActorId: user.id,
        },
      })

      await tx.player.update({
        where: { id: user.id },
        data: { registrationStage: "tier3" },
      })

      return card
    })

    return { success: true, data: { cardId: card.id } }
  } catch (e) {
    const message = e instanceof Error ? e.message : "カード番号の登録に失敗しました"
    return { success: false, error: message }
  }
}

export async function getMyPlayerCards() {
  const user = await requirePlayer()

  return db.playerCard.findMany({
    where: { playerId: user.id },
  })
}
