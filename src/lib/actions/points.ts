"use server"

import { db } from "@/lib/db"
import { requireAuth, requireAdmin, requirePlayer } from "@/lib/auth/require-role"
import type { ActionResult } from "./types"

// ---------------------------------------------------------------------------
// Player Balance
// ---------------------------------------------------------------------------

export async function getPlayerBalance(playerId: string): Promise<number> {
  return getPlayerBalanceWithTx(db, playerId)
}

async function getPlayerBalanceWithTx(
  client: { pointLedgerEntry: typeof db.pointLedgerEntry },
  playerId: string,
): Promise<number> {
  const latest = await client.pointLedgerEntry.findFirst({
    where: {
      playerId,
      status: { in: ["approved", "applied"] },
    },
    orderBy: { createdAt: "desc" },
    select: { balanceAfter: true },
  })
  return latest?.balanceAfter ?? 0
}

// ---------------------------------------------------------------------------
// Point History
// ---------------------------------------------------------------------------

export async function getPointHistory(
  playerId: string,
  options?: { limit?: number; cursor?: string },
) {
  const user = await requireAuth()
  if (user.role === "player" && user.id !== playerId) {
    throw new Error("他のプレイヤーのポイント履歴は閲覧できません")
  }

  const limit = options?.limit ?? 50

  return db.pointLedgerEntry.findMany({
    where: {
      playerId,
      ...(options?.cursor && {
        createdAt: { lt: new Date(options.cursor) },
      }),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      relatedSession: {
        select: { id: true, roomId: true, startedAt: true },
      },
      relatedRule: {
        select: { id: true, type: true, campaignId: true },
      },
    },
  })
}

// ---------------------------------------------------------------------------
// Pending Points (for approval)
// ---------------------------------------------------------------------------

export async function getPendingPoints(roomId?: string) {
  const user = await requireAuth()
  if (user.role === "player") {
    throw new Error("この操作の権限がありません")
  }

  return db.pointLedgerEntry.findMany({
    where: {
      status: "pending",
      ...(roomId && {
        relatedSession: { roomId },
      }),
    },
    orderBy: { createdAt: "asc" },
    include: {
      player: { select: { id: true, screenName: true, email: true } },
      relatedSession: {
        select: { id: true, roomId: true, room: { select: { name: true } } },
      },
    },
  })
}

// ---------------------------------------------------------------------------
// Approve Points (batch)
// ---------------------------------------------------------------------------

export async function approvePoints(
  entryIds: string[],
): Promise<ActionResult<{ approvedCount: number }>> {
  const user = await requireAuth()
  if (user.role === "player") {
    return { success: false, error: "この操作の権限がありません" }
  }

  try {
    const result = await db.$transaction(async (tx) => {
      const entries = await tx.pointLedgerEntry.findMany({
        where: { id: { in: entryIds }, status: "pending" },
        orderBy: { createdAt: "asc" },
      })

      if (entries.length === 0) {
        throw new Error("承認対象のポイントがありません")
      }

      // Group by player and update balances
      const playerUpdates = new Map<string, number>()

      for (const entry of entries) {
        const cached = playerUpdates.get(entry.playerId)
        const currentBalance = cached ?? await getPlayerBalanceWithTx(tx, entry.playerId)
        const newBalance = currentBalance + entry.pointsDelta
        playerUpdates.set(entry.playerId, newBalance)

        await tx.pointLedgerEntry.update({
          where: { id: entry.id },
          data: {
            status: "applied",
            balanceAfter: newBalance,
            approvedByActorType: user.role,
            approvedByActorId: user.id,
            approvedAt: new Date(),
          },
        })
      }

      return entries.length
    })

    return { success: true, data: { approvedCount: result } }
  } catch (e) {
    const message = e instanceof Error ? e.message : "ポイント承認に失敗しました"
    return { success: false, error: message }
  }
}

// ---------------------------------------------------------------------------
// Reject Points (batch)
// ---------------------------------------------------------------------------

export async function rejectPoints(
  entryIds: string[],
  reason?: string,
): Promise<ActionResult<{ rejectedCount: number }>> {
  const user = await requireAuth()
  if (user.role === "player") {
    return { success: false, error: "この操作の権限がありません" }
  }

  const result = await db.pointLedgerEntry.updateMany({
    where: { id: { in: entryIds }, status: "pending" },
    data: {
      status: "rejected",
      approvedByActorType: user.role,
      approvedByActorId: user.id,
      approvedAt: new Date(),
      note: reason,
    },
  })

  return { success: true, data: { rejectedCount: result.count } }
}

// ---------------------------------------------------------------------------
// Player Points Summary
// ---------------------------------------------------------------------------

export async function getPlayerPointsSummary(playerId: string) {
  const user = await requireAuth()
  if (user.role === "player" && user.id !== playerId) {
    throw new Error("他のプレイヤーの情報は閲覧できません")
  }

  const [balance, pendingEntries, totalEarned] = await Promise.all([
    getPlayerBalance(playerId),
    db.pointLedgerEntry.aggregate({
      where: { playerId, status: "pending", entryType: "grant" },
      _sum: { pointsDelta: true },
      _count: true,
    }),
    db.pointLedgerEntry.aggregate({
      where: {
        playerId,
        status: { in: ["approved", "applied"] },
        entryType: { in: ["grant", "grant_bonus"] },
      },
      _sum: { pointsDelta: true },
    }),
  ])

  return {
    currentBalance: balance,
    pendingPoints: pendingEntries._sum.pointsDelta ?? 0,
    pendingCount: pendingEntries._count,
    totalEarned: totalEarned._sum.pointsDelta ?? 0,
  }
}
