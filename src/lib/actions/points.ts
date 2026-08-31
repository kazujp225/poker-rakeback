"use server"

import { z } from "zod"
import { db } from "@/lib/db"
import {
  requireAuth,
  requireAdmin,
  requirePlayer,
  requireRole,
} from "@/lib/auth/require-role"
import { calculatePlayerBalance, lockPlayerBalance } from "@/lib/points/balance"
import {
  loadAdminPointPage,
  loadAdminPointSummary,
  type AdminPointPage,
  type AdminPointPageParams,
  type AdminPointSummary,
} from "@/lib/points/admin-point-page"
import type { ActionResult } from "./types"
import { withSerializableRetry } from "@/lib/db/serializable-retry"
import { MAX_BULK_APPROVAL } from "@/lib/points/approval-limits"
import { userFacingMessage } from "@/lib/errors"
import { calculatePlayerBalanceDetail } from "@/lib/points/balance"
import { CONFIRMED_LEDGER_STATUSES, REVIEWED_LEDGER_STATUSES } from "@/lib/points/ledger-status"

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
  const signedBalance = await calculatePlayerBalance(db, playerId)
  return user.role === "player" ? Math.max(0, signedBalance) : signedBalance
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

  const rows = await db.pointLedgerEntry.findMany({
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
  return rows.map(toSerializableLedgerEntry)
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
// 承認フローを通す台帳エントリ種別。ミッション完了ポイントも承認を経て残高へ入る。
const APPROVABLE_ENTRY_TYPES = ["grant", "grant_bonus", "point2_activate"]


/**
 * Prisma Decimal は plain object ではないため、Server Action の戻り値に
 * そのまま含めるとシリアライズに失敗する。境界で number へ落とす。
 */
function toSerializableLedgerEntry<T extends { appliedExchangeRate: unknown }>(entry: T) {
  return {
    ...entry,
    appliedExchangeRate:
      entry.appliedExchangeRate === null || entry.appliedExchangeRate === undefined
        ? null
        : Number(entry.appliedExchangeRate),
  }
}

export async function getPendingPoints(roomId?: string) {
  const user = await requireRole("admin", "shop_staff")

  const scopedRoomId =
    user.role === "shop_staff" ? user.scopeId : roomId

  const rows = await db.pointLedgerEntry.findMany({
    where: {
      status: "pending",
      entryType: { in: APPROVABLE_ENTRY_TYPES },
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
  return rows.map(toSerializableLedgerEntry)
}

export async function getApprovedPointHistory(roomId?: string) {
  const user = await requireRole("admin", "shop_staff")

  const scopedRoomId = user.role === "shop_staff" ? user.scopeId : roomId

  const rows = await db.pointLedgerEntry.findMany({
    where: {
      status: { in: [...REVIEWED_LEDGER_STATUSES] },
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
  return rows.map(toSerializableLedgerEntry)
}

// ---------------------------------------------------------------------------
// Approve Points (batch)
// ---------------------------------------------------------------------------

export async function approvePoints(
  entryIds: string[],
): Promise<ActionResult<{ approvedCount: number }>> {
  const user = await requireRole("admin", "shop_staff")

  // 無制限のループはトランザクション上限を確実に超えて全件ロールバックする。
  if (entryIds.length === 0) {
    return { success: false, error: "承認対象を選択してください" }
  }
  if (entryIds.length > MAX_BULK_APPROVAL) {
    return {
      success: false,
      error: `一度に承認できるのは${MAX_BULK_APPROVAL}件までです`,
    }
  }

  try {
    const result = await withSerializableRetry(() => db.$transaction(async (tx) => {
      const entries = await tx.pointLedgerEntry.findMany({
        where: {
          id: { in: entryIds },
          status: "pending",
          entryType: { in: APPROVABLE_ENTRY_TYPES },
        },
        orderBy: { createdAt: "asc" },
        include: {
          relatedSession: { select: { roomId: true } },
        },
      })

      if (entries.length === 0) {
        throw new Error("すでに処理済みです")
      }

      // shop_staffは有効な自店舗セッションに紐づくエントリだけを承認できる。
      // セッション未紐付けのボーナス等は管理者承認に限定する。
      if (user.role === "shop_staff") {
        if (!user.scopeId) {
          throw new Error("店舗スコープが設定されていません")
        }
        const outOfScope = entries.some(
          (entry) => entry.relatedSession?.roomId !== user.scopeId,
        )
        if (outOfScope) {
          throw new Error("他店舗のポイントを承認する権限がありません")
        }
      }

      // 全プレイヤーをid昇順でロックしてからfresh rowを読む（デッドロック回避）。
      const playerIds = [...new Set(entries.map((entry) => entry.playerId))].sort()
      for (const playerId of playerIds) {
        await lockPlayerBalance(tx, playerId)
      }

      // ロック待ちの間にアカウントが失効している可能性があるため再検証する。
      if (user.role === "shop_staff") {
        const activeStaff = await tx.shopStaff.findFirst({
          where: {
            id: user.id,
            roomId: user.scopeId as string,
            status: "active",
            room: { status: "active" },
          },
          select: { id: true },
        })
        if (!activeStaff) throw new Error("店舗アカウントが無効です")
      } else {
        const activeAdmin = await tx.admin.findFirst({
          where: { id: user.id, status: "active" },
          select: { id: true },
        })
        if (!activeAdmin) throw new Error("管理者アカウントが無効です")
      }

      // ロック取得後の単一時刻を、有効期限判定・残高計算・保存で共有する。
      const asOf = new Date()

      for (const entry of entries) {
        const freshEntry = await tx.pointLedgerEntry.findUnique({
          where: { id: entry.id },
          include: {
            relatedSession: { select: { roomId: true } },
          },
        })

        if (!freshEntry || freshEntry.status !== "pending") {
          throw new Error("すでに処理済みです")
        }
        if (
          user.role === "shop_staff" &&
          freshEntry.relatedSession?.roomId !== user.scopeId
        ) {
          throw new Error("他店舗のポイントを承認する権限がありません")
        }
        if (
          freshEntry.playerId !== entry.playerId ||
          !APPROVABLE_ENTRY_TYPES.includes(freshEntry.entryType) ||
          freshEntry.pointsDelta !== entry.pointsDelta ||
          freshEntry.pointsDelta <= 0 ||
          !Number.isSafeInteger(freshEntry.pointsDelta)
        ) {
          throw new Error("ポイント申請の内容が変更されました。再読み込みしてください")
        }
        if (freshEntry.expiresAt && freshEntry.expiresAt.getTime() <= asOf.getTime()) {
          throw new Error("有効期限切れのため承認できません")
        }

        // 台帳の正本から承認後の残高を再計算する（このエントリを確定分として加算）。
        const balanceAfter = await calculatePlayerBalance(
          tx,
          freshEntry.playerId,
          asOf,
          [freshEntry],
        )

        const updated = await tx.pointLedgerEntry.updateMany({
          where: {
            id: entry.id,
            playerId: freshEntry.playerId,
            status: "pending",
            entryType: freshEntry.entryType,
            pointsDelta: { equals: freshEntry.pointsDelta, gt: 0 },
            ...(freshEntry.expiresAt ? { expiresAt: { gt: asOf } } : {}),
            ...(user.role === "shop_staff"
              ? { relatedSession: { roomId: user.scopeId } }
              : {}),
          },
          data: {
            status: "applied",
            balanceAfter,
            approvedByActorType: user.role,
            approvedByActorId: user.id,
            approvedAt: asOf,
          },
        })
        if (updated.count !== 1) {
          throw new Error("ポイント承認が競合しました。もう一度お試しください")
        }
      }

      return entries.length
    }))

    return { success: true, data: { approvedCount: result } }
  } catch (e) {
    console.error("[points.approvePoints]", {
      actorId: user.id,
      actorType: user.role,
      targetIds: entryIds,
      code: (e as { code?: string })?.code,
      message: e instanceof Error ? e.message : String(e),
    })
    return { success: false, error: userFacingMessage(e, "ポイント承認に失敗しました", { allowPlainError: true }) }
  }
}

// ---------------------------------------------------------------------------
// Reject Points (batch)
// ---------------------------------------------------------------------------

export async function rejectPoints(
  entryIds: string[],
  reason?: string,
): Promise<ActionResult<{ rejectedCount: number }>> {
  const user = await requireRole("admin", "shop_staff")

  // 無制限のループはトランザクション上限を確実に超えて全件ロールバックする（approvePointsと同じ制限）。
  if (entryIds.length === 0) {
    return { success: false, error: "却下対象を選択してください" }
  }
  if (entryIds.length > MAX_BULK_APPROVAL) {
    return {
      success: false,
      error: `一度に却下できるのは${MAX_BULK_APPROVAL}件までです`,
    }
  }

  const rejectionReason = reason?.trim().slice(0, 500) || "理由なし"
  const outcome = await db.$transaction(async (tx) => {
    const entries = await tx.pointLedgerEntry.findMany({
      where: {
        id: { in: entryIds },
        status: "pending",
        entryType: { in: APPROVABLE_ENTRY_TYPES },
      },
      include: { relatedSession: { select: { roomId: true } } },
    })

    // shop_staffは自店舗のセッションに紐づくエントリのみ却下可能
    if (
      user.role === "shop_staff" &&
      entries.some((entry) => entry.relatedSession?.roomId !== user.scopeId)
    ) {
      return { outOfScope: true, rejectedCount: 0 }
    }

    let rejectedCount = 0
    for (const entry of entries) {
      const auditLine = `${rejectionReason}\n[manual-reject:${user.role}:${user.id}]`
      const result = await tx.pointLedgerEntry.updateMany({
        where: {
          id: entry.id,
          status: "pending",
          entryType: { in: APPROVABLE_ENTRY_TYPES },
          ...(user.role === "shop_staff"
            ? { relatedSession: { roomId: user.scopeId } }
            : {}),
        },
        data: {
          status: "rejected",
          approvedByActorType: user.role,
          approvedByActorId: user.id,
          approvedAt: new Date(),
          note: entry.note ? `${entry.note}\n${auditLine}` : auditLine,
        },
      })
      rejectedCount += result.count
    }
    return { outOfScope: false, rejectedCount }
  })

  if (outcome.outOfScope) {
    return { success: false, error: "他店舗のポイントを却下する権限がありません" }
  }
  if (outcome.rejectedCount === 0) {
    return { success: false, error: "すでに処理済みです" }
  }
  return { success: true, data: { rejectedCount: outcome.rejectedCount } }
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
      where: { playerId, status: { in: [...CONFIRMED_LEDGER_STATUSES] }, entryType: "grant" },
      _sum: { pointsDelta: true },
    }),
    // ボーナスポイント承認済み累計
    db.pointLedgerEntry.aggregate({
      where: { playerId, status: { in: [...CONFIRMED_LEDGER_STATUSES] }, entryType: "grant_bonus" },
      _sum: { pointsDelta: true },
    }),
    // 有効期限
    db.pointLedgerEntry.findFirst({
      // 却下済みやマイナス行の期限を表示しない。最も早く切れる期限を出す。
      where: {
        playerId,
        status: { in: [...CONFIRMED_LEDGER_STATUSES] },
        pointsDelta: { gt: 0 },
        effectiveAt: { lte: new Date() },
        expiresAt: { gt: new Date() },
      },
      orderBy: { expiresAt: "asc" },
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
        status: { in: [...CONFIRMED_LEDGER_STATUSES] },
        entryType: "point2_activate",
      },
      _sum: { pointsDelta: true },
    }),
  ])

  // 内訳は「使い切った過去のプロモ累計」ではなく、FIFO 消費後の
  // バケット由来から算出する（内訳の合計は必ず総残高と一致する）。
  const detail = await calculatePlayerBalanceDetail(db, playerId)
  const promoBalance = detail.availableByOrigin.promo
  const normalBalance = Math.max(0, detail.available - detail.debt - promoBalance)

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
    // 存在しない・アーカイブ済みのプロモを根拠にポイントを確定させない。
    const promotion = await db.contentItem.findFirst({
      where: { id: promotionId, kind: "promo", status: { not: "archived" } },
      select: { id: true },
    })
    if (!promotion) {
      return { success: false, error: "対象のプロモーションが見つかりません" }
    }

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
    console.error("[points.createUnapprovedPointAllocation]", {
      playerId,
      promotionId,
      code: (e as { code?: string })?.code,
      message: e instanceof Error ? e.message : String(e),
    })
    return {
      success: false,
      error: userFacingMessage(e, "未承認ポイントの付与に失敗しました"),
    }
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
