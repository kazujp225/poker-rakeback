"use server"

import { db } from "@/lib/db"
import { requireAuth, requirePlayer } from "@/lib/auth/require-role"
import type { ActionResult } from "./types"

// ---------------------------------------------------------------------------
// 申請 (Player)
// ---------------------------------------------------------------------------

export async function createExchangeRequest(
  menuId: string,
  pointsUsed: number,
  menuName: string
): Promise<ActionResult<{ requestId: string }>> {
  const user = await requirePlayer()

  try {
    const result = await db.$transaction(async (tx) => {
      // 1. 最新の残高を取得
      const latest = await tx.pointLedgerEntry.findFirst({
        where: {
          playerId: user.id,
          status: { in: ["approved", "applied"] },
        },
        orderBy: { createdAt: "desc" },
        select: { balanceAfter: true },
      })
      const currentBalance = latest?.balanceAfter ?? 0

      if (currentBalance < pointsUsed) {
        throw new Error("残高が不足しています")
      }

      // 2. PointExchangeRequestを作成
      const request = await tx.pointExchangeRequest.create({
        data: {
          playerId: user.id,
          menuId,
          pointsUsed,
          status: "requested",
        },
      })

      // 3. PointLedgerEntryを作成 (残高差し引きの予約)
      const balanceAfter = currentBalance - pointsUsed
      await tx.pointLedgerEntry.create({
        data: {
          playerId: user.id,
          entryType: "exchange_reserve",
          pointsDelta: -pointsUsed,
          balanceAfter,
          relatedExchangeId: request.id,
          status: "applied",
          effectiveAt: new Date(),
          note: menuName,
        },
      })

      return request.id
    })

    return { success: true, data: { requestId: result } }
  } catch (e) {
    const message = e instanceof Error ? e.message : "交換申請に失敗しました"
    return { success: false, error: message }
  }
}

// ---------------------------------------------------------------------------
// 履歴取得 (Player)
// ---------------------------------------------------------------------------

export async function getMyExchangeRequests() {
  const user = await requirePlayer()
  return db.pointExchangeRequest.findMany({
    where: { playerId: user.id },
    orderBy: { requestedAt: "desc" },
  })
}

// ---------------------------------------------------------------------------
// 履歴取得 (Admin)
// ---------------------------------------------------------------------------

export async function getAdminExchangeRequests(filter: string = "requested") {
  const user = await requireAuth()
  if (user.role === "player") {
    throw new Error("この操作の権限がありません")
  }

  const statusFilter = filter === "all" ? undefined : filter

  return db.pointExchangeRequest.findMany({
    where: statusFilter ? { status: statusFilter } : {},
    orderBy: { requestedAt: "desc" },
    include: {
      player: {
        select: {
          id: true,
          screenName: true,
          email: true,
        },
      },
    },
  })
}

// ---------------------------------------------------------------------------
// 承認 (Admin)
// ---------------------------------------------------------------------------

export async function approveExchangeRequest(requestId: string): Promise<ActionResult<undefined>> {
  const user = await requireAuth()
  if (user.role !== "admin") {
    return { success: false, error: "この操作の権限がありません" }
  }

  try {
    await db.$transaction(async (tx) => {
      const request = await tx.pointExchangeRequest.findUnique({
        where: { id: requestId },
      })
      if (!request) throw new Error("申請が見つかりません")
      if (request.status !== "requested") throw new Error("すでに処理済みの申請です")

      const now = new Date()

      // 1. 申請ステータスを approved に更新
      await tx.pointExchangeRequest.update({
        where: { id: requestId },
        data: {
          status: "approved",
          processedAt: now,
          processedByAdminId: user.id,
        },
      })

      // 2. 最新の残高を取得して confirm 台帳を記録（差分0、残高維持）
      const latest = await tx.pointLedgerEntry.findFirst({
        where: {
          playerId: request.playerId,
          status: { in: ["approved", "applied"] },
        },
        orderBy: { createdAt: "desc" },
        select: { balanceAfter: true },
      })
      const currentBalance = latest?.balanceAfter ?? 0

      await tx.pointLedgerEntry.create({
        data: {
          playerId: request.playerId,
          entryType: "exchange_confirm",
          pointsDelta: 0,
          balanceAfter: currentBalance,
          relatedExchangeId: requestId,
          status: "applied",
          effectiveAt: now,
          approvedByActorType: "admin",
          approvedByActorId: user.id,
          approvedAt: now,
        },
      })
    })

    return { success: true, data: undefined }
  } catch (e) {
    const message = e instanceof Error ? e.message : "承認処理に失敗しました"
    return { success: false, error: message }
  }
}

// ---------------------------------------------------------------------------
// 却下 (Admin)
// ---------------------------------------------------------------------------

export async function rejectExchangeRequest(
  requestId: string,
  reason?: string
): Promise<ActionResult<undefined>> {
  const user = await requireAuth()
  if (user.role !== "admin") {
    return { success: false, error: "この操作の権限がありません" }
  }

  try {
    await db.$transaction(async (tx) => {
      const request = await tx.pointExchangeRequest.findUnique({
        where: { id: requestId },
      })
      if (!request) throw new Error("申請が見つかりません")
      if (request.status !== "requested") throw new Error("すでに処理済みの申請です")

      const now = new Date()

      // 1. 申請ステータスを rejected に更新
      await tx.pointExchangeRequest.update({
        where: { id: requestId },
        data: {
          status: "rejected",
          processedAt: now,
          processedByAdminId: user.id,
          note: reason,
        },
      })

      // 2. 最新の残高を取得
      const latest = await tx.pointLedgerEntry.findFirst({
        where: {
          playerId: request.playerId,
          status: { in: ["approved", "applied"] },
        },
        orderBy: { createdAt: "desc" },
        select: { balanceAfter: true },
      })
      const currentBalance = latest?.balanceAfter ?? 0

      // 3. cancel 台帳を記録（ポイント返却、残高加算）
      const newBalance = currentBalance + request.pointsUsed
      await tx.pointLedgerEntry.create({
        data: {
          playerId: request.playerId,
          entryType: "exchange_cancel",
          pointsDelta: request.pointsUsed,
          balanceAfter: newBalance,
          relatedExchangeId: requestId,
          status: "applied",
          effectiveAt: now,
          approvedByActorType: "admin",
          approvedByActorId: user.id,
          approvedAt: now,
          note: reason || "管理者による却下",
        },
      })
    })

    return { success: true, data: undefined }
  } catch (e) {
    const message = e instanceof Error ? e.message : "却下処理に失敗しました"
    return { success: false, error: message }
  }
}
