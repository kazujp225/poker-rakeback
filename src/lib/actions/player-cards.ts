"use server"

import { db } from "@/lib/db"
import { AuthError, requireAuth, requireRole } from "@/lib/auth/require-role"
import type { ActionResult } from "./types"
import { z } from "zod"
import { userFacingMessage } from "@/lib/errors"

const cardNumberSchema = z
  .string()
  .trim()
  .min(4)
  .max(32)
  .regex(/^[A-Za-z0-9-]+$/)

export async function registerPlayerCard(
  playerId: string,
  roomId: string,
  cardNumber: string
): Promise<ActionResult<{ cardId: string }>> {
  const parsedCardNumber = cardNumberSchema.safeParse(cardNumber)
  if (!parsedCardNumber.success) {
    return { success: false, error: "カード番号を確認してください" }
  }

  try {
    const user = await requireRole("admin", "shop_staff", "player")

    // 権限チェック
    if (user.role === "player" && user.id !== playerId) {
      return { success: false, error: "他のプレイヤーのデータは編集できません" }
    }
    if (user.role === "shop_staff" && user.scopeId !== roomId) {
      return { success: false, error: "自店舗以外のデータは編集できません" }
    }
    if (user.role !== "player" && user.role !== "admin" && user.role !== "shop_staff") {
      return { success: false, error: "この操作の権限がありません" }
    }

    const scopedRoomId = user.role === "shop_staff" ? user.scopeId : roomId
    const room = await db.pokerRoom.findFirst({
      where: { id: scopedRoomId, status: "active" },
      select: { id: true },
    })
    if (!room || room.id !== roomId) {
      return { success: false, error: "店舗が見つかりません" }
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
          cardNumber: parsedCardNumber.data,
          registeredByActorType: user.role,
          registeredByActorId: user.id,
        },
        create: {
          playerId,
          roomId,
          cardNumber: parsedCardNumber.data,
          registeredByActorType: user.role,
          registeredByActorId: user.id,
        },
      })

      if (user.role !== "player") {
        await tx.player.updateMany({
          where: { id: playerId, registrationStage: "tier2_approved" },
          data: { registrationStage: "tier3" },
        })
      }

      return savedCard
    })

    return { success: true, data: { cardId: card.id } }
  } catch (e) {
    if (e instanceof AuthError) {
      return { success: false, error: e.message }
    }
    console.error("[player-cards.registerPlayerCard]", {
      roomId,
      playerId,
      code: (e as { code?: string })?.code,
      message: e instanceof Error ? e.message : String(e),
    })
    return {
      success: false,
      error: userFacingMessage(e, "カード番号の登録に失敗しました"),
    }
  }
}

export async function getMyPlayerCards() {
  const user = await requireAuth()
  if (user.role !== "player") return []

  return db.playerCard.findMany({
    where: { playerId: user.id },
  })
}
