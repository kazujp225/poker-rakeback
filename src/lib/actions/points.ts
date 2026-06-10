"use server"

import { z } from "zod"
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
  client: { pointLedgerEntry: typeof db.pointLedgerEntry; unapprovedPointAllocation?: typeof db.unapprovedPointAllocation },
  playerId: string,
): Promise<number> {
  // 1. 承認済みの台帳エントリの合計
  const agg = await client.pointLedgerEntry.aggregate({
    where: {
      playerId,
      status: { in: ["approved", "applied"] },
    },
    _sum: { pointsDelta: true },
  })
  const ledgerBalance = agg._sum.pointsDelta ?? 0

  // 2. 事前配布プロモ（アクティブなミッション）の残ポイントを加算
  //    → 稼働後の承認を待たずにプレイヤーが即使用可能
  if (client.unapprovedPointAllocation) {
    const promoAgg = await client.unapprovedPointAllocation.aggregate({
      where: {
        playerId,
        status: "active",
      },
      _sum: { remainingPoints: true },
    })
    return Math.max(0, ledgerBalance + (promoAgg._sum.remainingPoints ?? 0))
  }

  return Math.max(0, ledgerBalance)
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

export type AdminPointEntry = {
  id: string
  playerId: string
  playerName: string
  playerEmail: string
  roomName: string | null
  entryType: string
  pointsDelta: number
  balanceAfter: number
  status: string
  note: string | null
  createdAt: string
  approvedAt: string | null
  approvedByActorType: string | null
  effectiveAt: string
}

type PointFilter = "pending" | "applied" | "rejected" | "all"

export async function getAdminPointEntries(
  filter: PointFilter = "pending",
): Promise<AdminPointEntry[]> {
  const user = await requireAuth()
  if (user.role === "player") {
    throw new Error("この操作の権限がありません")
  }

  const statusFilter =
    filter === "all" ? { in: ["pending", "applied", "rejected", "approved"] } : filter

  const entries = await db.pointLedgerEntry.findMany({
    where: {
      entryType: { in: ["grant", "grant_bonus"] },
      status: statusFilter,
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      player: { select: { id: true, screenName: true, email: true } },
      relatedSession: {
        select: { roomId: true, room: { select: { name: true } } },
      },
    },
  })

  return entries.map((e) => ({
    id: e.id,
    playerId: e.playerId,
    playerName: e.player.screenName,
    playerEmail: e.player.email,
    roomName: e.relatedSession?.room?.name ?? null,
    entryType: e.entryType,
    pointsDelta: e.pointsDelta,
    balanceAfter: e.balanceAfter,
    status: e.status,
    note: e.note,
    createdAt: e.createdAt.toISOString(),
    approvedAt: e.approvedAt?.toISOString() ?? null,
    approvedByActorType: e.approvedByActorType,
    effectiveAt: e.effectiveAt.toISOString(),
  }))
}

// 後方互換 — shop側の getPendingPoints はそのまま残す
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
      player: { select: { id: true, screenName: true, email: true, realNameAlpha: true } },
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
        include: {
          relatedSession: { select: { roomId: true } },
        },
      })

      if (entries.length === 0) {
        throw new Error("承認対象のポイントがありません")
      }

      // shop_staffは自店舗のセッションに紐づくエントリのみ承認可能
      if (user.role === "shop_staff" && user.scopeId) {
        const outOfScope = entries.some(
          (e) => e.relatedSession?.roomId && e.relatedSession.roomId !== user.scopeId,
        )
        if (outOfScope) {
          throw new Error("他店舗のポイントを承認する権限がありません")
        }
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

  // shop_staffは自店舗のセッションに紐づくエントリのみ却下可能
  if (user.role === "shop_staff" && user.scopeId) {
    const entries = await db.pointLedgerEntry.findMany({
      where: { id: { in: entryIds }, status: "pending" },
      include: { relatedSession: { select: { roomId: true } } },
    })
    const outOfScope = entries.some(
      (e) => e.relatedSession?.roomId && e.relatedSession.roomId !== user.scopeId,
    )
    if (outOfScope) {
      return { success: false, error: "他店舗のポイントを却下する権限がありません" }
    }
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

  const [
    balance,
    pendingGrant,
    pendingBonus,
    earnedGrant,
    earnedBonus,
    latestExpiry,
    promoAllocation,
  ] = await Promise.all([
    getPlayerBalance(playerId),
    // 稼働ポイント審査中
    db.pointLedgerEntry.aggregate({
      where: { playerId, status: "pending", entryType: "grant" },
      _sum: { pointsDelta: true },
      _count: true,
    }),
    // ボーナスポイント審査中
    db.pointLedgerEntry.aggregate({
      where: { playerId, status: "pending", entryType: "grant_bonus" },
      _sum: { pointsDelta: true },
      _count: true,
    }),
    // 稼働ポイント承認済み累計
    db.pointLedgerEntry.aggregate({
      where: { playerId, status: { in: ["approved", "applied"] }, entryType: "grant" },
      _sum: { pointsDelta: true },
    }),
    // ボーナスポイント承認済み累計
    db.pointLedgerEntry.aggregate({
      where: { playerId, status: { in: ["approved", "applied"] }, entryType: "grant_bonus" },
      _sum: { pointsDelta: true },
    }),
    // 有効期限
    db.pointLedgerEntry.findFirst({
      where: { playerId, expiresAt: { not: null } },
      orderBy: { expiresAt: "desc" },
      select: { expiresAt: true },
    }),
    // プロモポイント（事前配布の残高）
    db.unapprovedPointAllocation.aggregate({
      where: { playerId, status: "active" },
      _sum: { remainingPoints: true, totalPoints: true },
      _count: true,
    }),
  ])

  // 台帳のみの合計（通常ポイント）
  const ledgerAgg = await db.pointLedgerEntry.aggregate({
    where: {
      playerId,
      status: { in: ["approved", "applied"] },
    },
    _sum: { pointsDelta: true },
  })
  const rawNormalBalance = ledgerAgg._sum.pointsDelta ?? 0
  const rawPromoBalance = promoAllocation._sum.remainingPoints ?? 0
  // 通常ポイントがマイナスになる場合（交換・失効等で超過消費）は0にフロアし、
  // その差分をプロモ側に吸収させる
  const normalBalance = Math.max(0, rawNormalBalance)
  const promoBalance = Math.max(0, rawPromoBalance + Math.min(0, rawNormalBalance))

  return {
    currentBalance: balance,
    // 通常ポイント vs プロモポイント
    normalBalance,
    promoBalance,
    promoTotalAllocated: promoAllocation._sum.totalPoints ?? 0,
    promoActiveCount: promoAllocation._count,
    // 稼働ポイント（プレイ時間ベース）
    pendingPlaytime: pendingGrant._sum.pointsDelta ?? 0,
    pendingPlaytimeCount: pendingGrant._count,
    earnedPlaytime: earnedGrant._sum.pointsDelta ?? 0,
    // ボーナスポイント（キャンペーン達成）
    pendingBonus: pendingBonus._sum.pointsDelta ?? 0,
    pendingBonusCount: pendingBonus._count,
    earnedBonus: earnedBonus._sum.pointsDelta ?? 0,
    // 後方互換
    pendingPoints: (pendingGrant._sum.pointsDelta ?? 0) + (pendingBonus._sum.pointsDelta ?? 0),
    pendingCount: pendingGrant._count + pendingBonus._count,
    totalEarned: (earnedGrant._sum.pointsDelta ?? 0) + (earnedBonus._sum.pointsDelta ?? 0),
    expiresAt: latestExpiry?.expiresAt ?? null,
  }
}

// ---------------------------------------------------------------------------
// Create Unapproved Point Allocation (Admin Only)
// ---------------------------------------------------------------------------

const createAllocationSchema = z.object({
  playerId: z.string().min(1),
  promotionId: z.string().min(1),
  totalPoints: z.number().int().positive(),
  pointsPerHour: z.number().int().positive(),
  requiredHours: z.number().int().positive(),
})

export async function createUnapprovedPointAllocation(
  input: z.infer<typeof createAllocationSchema>,
): Promise<ActionResult> {
  const user = await requireAdmin()
  const parsed = createAllocationSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: "入力内容を確認してください" }
  }

  const { playerId, promotionId, totalPoints, pointsPerHour, requiredHours } = parsed.data

  try {
    await db.unapprovedPointAllocation.create({
      data: {
        playerId,
        promotionId,
        totalPoints,
        remainingPoints: totalPoints,
        pointsPerHour,
        requiredHours,
        completedHours: 0,
        status: "active",
      },
    })
    return { success: true, data: undefined }
  } catch (e) {
    const message = e instanceof Error ? e.message : "未承認ポイントの付与に失敗しました"
    return { success: false, error: message }
  }
}

export async function getMyUnapprovedAllocations() {
  const user = await requireAuth()
  if (user.role !== "player") {
    throw new Error("この操作の権限がありません")
  }
  return db.unapprovedPointAllocation.findMany({
    where: { playerId: user.id },
    orderBy: { createdAt: "desc" },
  })
}

