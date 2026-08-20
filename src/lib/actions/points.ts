"use server"

import { z } from "zod"
import { db } from "@/lib/db"
import { requireAuth, requireAdmin, requirePlayer } from "@/lib/auth/require-role"
import { calculatePlayerBalance, lockPlayerBalance } from "@/lib/points/balance"
import {
  loadAdminPointPage,
  loadAdminPointSummary,
  type AdminPointPage,
  type AdminPointPageParams,
  type AdminPointSummary,
} from "@/lib/points/admin-point-page"
import type { ActionResult } from "./types"

export type {
  AdminPointEntry,
  AdminPointFilter,
  AdminPointPage,
  AdminPointPageParams,
  AdminPointPageSize,
  AdminPointSummary,
} from "@/lib/points/admin-point-page"

// ---------------------------------------------------------------------------
// Player Balance
// ---------------------------------------------------------------------------

export async function getPlayerBalance(playerId: string): Promise<number> {
  const user = await requireAuth()
  if (user.role !== "admin" && (user.role !== "player" || user.id !== playerId)) {
    throw new Error("この残高を閲覧する権限がありません")
  }
  return calculatePlayerBalance(db, playerId)
}

// ---------------------------------------------------------------------------
// Point History
// ---------------------------------------------------------------------------

export async function getPointHistory(
  playerId: string,
  options?: { limit?: number; cursor?: string },
) {
  const user = await requireAuth()
  if (
    user.role !== "admin" &&
    (user.role !== "player" || user.id !== playerId)
  ) {
    throw new Error("このポイント履歴を閲覧する権限がありません")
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

export async function getAdminPointEntries(
  params: AdminPointPageParams,
): Promise<AdminPointPage> {
  await requireAdmin()

  return loadAdminPointPage(params, {
    runInTransaction: (operation) =>
      db.$transaction(
        async (tx) =>
          operation({
            countEntries: (args) => tx.pointLedgerEntry.count(args),
            findEntries: async (args) => {
              const entries = await tx.pointLedgerEntry.findMany({
                ...args,
                include: {
                  player: { select: { id: true, screenName: true, email: true } },
                  relatedSession: {
                    select: {
                      id: true,
                      roomId: true,
                      startedAt: true,
                      endedAt: true,
                      totalPlayMinutes: true,
                      room: { select: { name: true } },
                    },
                  },
                },
              })
              return entries.map((entry) => ({
                id: entry.id,
                playerId: entry.playerId,
                playerName: entry.player.screenName,
                playerEmail: entry.player.email,
                roomName: entry.relatedSession?.room?.name ?? null,
                sessionId: entry.relatedSession?.id ?? null,
                sessionStartedAt: entry.relatedSession?.startedAt.toISOString() ?? null,
                sessionEndedAt: entry.relatedSession?.endedAt?.toISOString() ?? null,
                sessionPlayMinutes: entry.relatedSession?.totalPlayMinutes ?? null,
                entryType: entry.entryType,
                pointsDelta: entry.pointsDelta,
                balanceAfter: entry.balanceAfter,
                status: entry.status,
                note: entry.note,
                createdAt: entry.createdAt.toISOString(),
                approvedAt: entry.approvedAt?.toISOString() ?? null,
                approvedByActorType: entry.approvedByActorType,
                effectiveAt: entry.effectiveAt.toISOString(),
              }))
            },
            findConfirmedLedgerEntries: (args) => tx.pointLedgerEntry.findMany(args),
          }),
        { isolationLevel: "RepeatableRead" },
      ),
  })
}

export async function getAdminPointSummary(): Promise<AdminPointSummary> {
  await requireAdmin()

  return loadAdminPointSummary(new Date(), {
    countPendingEntries: (args) => db.pointLedgerEntry.count(args),
    aggregateTodayPendingPoints: (args) => db.pointLedgerEntry.aggregate(args),
  })
}

// 後方互換 — shop側の getPendingPoints はそのまま残す
export async function getPendingPoints(roomId?: string) {
  const user = await requireAuth()
  if (user.role === "player") {
    throw new Error("この操作の権限がありません")
  }
  if (user.role === "shop_staff" && !user.scopeId) {
    throw new Error("店舗スコープが設定されていません")
  }

  const scopedRoomId =
    user.role === "shop_staff" ? user.scopeId : roomId
  if (user.role === "shop_staff") {
    const activeStaff = await db.shopStaff.findFirst({
      where: {
        id: user.id,
        roomId: user.scopeId,
        status: "active",
        room: { status: "active" },
      },
      select: { id: true },
    })
    if (!activeStaff) throw new Error("店舗アカウントが無効です")
  }

  return db.pointLedgerEntry.findMany({
    where: {
      status: "pending",
      entryType: { in: ["grant", "grant_bonus"] },
      ...(scopedRoomId && {
        relatedSession: { roomId: scopedRoomId },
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

export async function getApprovedPointHistory(roomId?: string) {
  const user = await requireAuth()
  if (user.role === "player") {
    throw new Error("この操作の権限がありません")
  }
  if (user.role === "shop_staff" && !user.scopeId) {
    throw new Error("店舗スコープが設定されていません")
  }

  const scopedRoomId = user.role === "shop_staff" ? user.scopeId : roomId
  if (user.role === "shop_staff") {
    const activeStaff = await db.shopStaff.findFirst({
      where: {
        id: user.id,
        roomId: user.scopeId,
        status: "active",
        room: { status: "active" },
      },
      select: { id: true },
    })
    if (!activeStaff) throw new Error("店舗アカウントが無効です")
  }

  return db.pointLedgerEntry.findMany({
    where: {
      status: { in: ["applied", "rejected"] },
      entryType: { in: ["grant", "grant_bonus", "point2_activate"] },
      ...(scopedRoomId && {
        OR: [
          { relatedSession: { roomId: scopedRoomId } },
          { sourceRoomId: scopedRoomId },
        ],
      }),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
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
        where: {
          id: { in: entryIds },
          status: "pending",
          entryType: { in: ["grant", "grant_bonus"] },
        },
        orderBy: { createdAt: "asc" },
        include: {
          relatedSession: { select: { roomId: true } },
        },
      })

      if (entries.length === 0) {
        throw new Error("承認対象のポイントがありません")
      }

      // shop_staffは有効な自店舗セッションに紐づくエントリだけを承認できる。
      // セッション未紐付けのボーナス等は管理者承認に限定する。
      if (user.role === "shop_staff") {
        if (!user.scopeId) {
          throw new Error("店舗スコープが設定されていません")
        }
        const activeStaff = await tx.shopStaff.findFirst({
          where: {
            id: user.id,
            roomId: user.scopeId,
            status: "active",
            room: { status: "active" },
          },
          select: { id: true },
        })
        if (!activeStaff) throw new Error("店舗アカウントが無効です")

        const outOfScope = entries.some(
          (entry) => entry.relatedSession?.roomId !== user.scopeId,
        )
        if (outOfScope) {
          throw new Error("他店舗のポイントを承認する権限がありません")
        }
      }

      // Group by player and update balances
      const playerUpdates = new Map<string, number>()
      const lockedPlayers = new Set<string>()
      let approvedCount = 0

      for (const entry of entries) {
        if (!lockedPlayers.has(entry.playerId)) {
          await lockPlayerBalance(tx, entry.playerId)
          lockedPlayers.add(entry.playerId)
        }

        // ロック待ちの間に別処理が承認した場合は二重処理しない。
        const freshEntry = await tx.pointLedgerEntry.findUnique({
          where: { id: entry.id },
          include: {
            relatedSession: { select: { roomId: true } },
          },
        })
        if (!freshEntry || freshEntry.status !== "pending") continue
        if (
          user.role === "shop_staff" &&
          freshEntry.relatedSession?.roomId !== user.scopeId
        ) {
          throw new Error("他店舗のポイントを承認する権限がありません")
        }

        const cached = playerUpdates.get(entry.playerId)
        const currentBalance = cached ?? await calculatePlayerBalance(tx, entry.playerId)
        const newBalance = currentBalance + freshEntry.pointsDelta
        playerUpdates.set(entry.playerId, newBalance)

        const updated = await tx.pointLedgerEntry.updateMany({
          where: { id: entry.id, status: "pending" },
          data: {
            status: "applied",
            balanceAfter: newBalance,
            approvedByActorType: user.role,
            approvedByActorId: user.id,
            approvedAt: new Date(),
          },
        })
        if (updated.count !== 1) {
          throw new Error("ポイント承認が競合しました。もう一度お試しください")
        }
        approvedCount += 1
      }

      return approvedCount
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
  if (user.role === "shop_staff") {
    if (!user.scopeId) {
      return { success: false, error: "店舗スコープが設定されていません" }
    }
    const activeStaff = await db.shopStaff.findFirst({
      where: {
        id: user.id,
        roomId: user.scopeId,
        status: "active",
        room: { status: "active" },
      },
      select: { id: true },
    })
    if (!activeStaff) {
      return { success: false, error: "店舗アカウントが無効です" }
    }
    const entries = await db.pointLedgerEntry.findMany({
      where: {
        id: { in: entryIds },
        status: "pending",
        entryType: { in: ["grant", "grant_bonus"] },
      },
      include: { relatedSession: { select: { roomId: true } } },
    })
    const outOfScope = entries.some(
      (entry) => entry.relatedSession?.roomId !== user.scopeId,
    )
    if (outOfScope) {
      return { success: false, error: "他店舗のポイントを却下する権限がありません" }
    }
  }

  const result = await db.pointLedgerEntry.updateMany({
    where: {
      id: { in: entryIds },
      status: "pending",
      entryType: { in: ["grant", "grant_bonus"] },
      ...(user.role === "shop_staff"
        ? { relatedSession: { roomId: user.scopeId } }
        : {}),
    },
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
  if (
    user.role !== "admin" &&
    (user.role !== "player" || user.id !== playerId)
  ) {
    throw new Error("このプレイヤー情報を閲覧する権限がありません")
  }

  const [
    balance,
    pendingGrant,
    pendingBonus,
    earnedGrant,
    earnedBonus,
    latestExpiry,
    promoAllocation,
    activatedPromo,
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
      where: { playerId, expiresAt: { gt: new Date() } },
      orderBy: { expiresAt: "desc" },
      select: { expiresAt: true },
    }),
    // プロモポイント（事前配布の残高）
    db.unapprovedPointAllocation.aggregate({
      where: { playerId, status: "active" },
      _sum: { remainingPoints: true, totalPoints: true },
      _count: true,
    }),
    // 条件達成後に台帳へ確定したプロモポイント
    db.pointLedgerEntry.aggregate({
      where: {
        playerId,
        status: { in: ["approved", "applied"] },
        entryType: "point2_activate",
      },
      _sum: { pointsDelta: true },
    }),
  ])

  const totalBalance = balance
  const activatedPromoPoints = Math.max(0, activatedPromo._sum.pointsDelta ?? 0)
  const promoBalance = Math.min(totalBalance, activatedPromoPoints)
  const normalBalance = totalBalance - promoBalance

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
