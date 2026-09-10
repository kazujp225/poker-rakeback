"use server"

import { db } from "@/lib/db"
import { requireAdmin, requireAuth, requirePlayer, requireRole } from "@/lib/auth/require-role"
import { z } from "zod"
import type { ActionResult } from "./types"
import { calculatePlayerBalance, lockPlayerBalance } from "@/lib/points/balance"
import { assertPointBalanceRange, MAX_POINT_BALANCE } from "@/lib/points/balance-limits"
import { AppError, userFacingMessage } from "@/lib/errors"

// ---------------------------------------------------------------------------
// 交換メニューマスタ管理 (Admin / General)
// ---------------------------------------------------------------------------

const menuSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(400).optional(),
  pricePoints: z.number().int().positive().max(MAX_POINT_BALANCE),
  category: z.enum(["lodging", "meal", "other"]),
  status: z.enum(["active", "archived"]),
  sortOrder: z.number().int().min(0).max(2_147_483_647),
})

type MenuInput = z.infer<typeof menuSchema>

export async function getExchangeMenus() {
  await requireRole("admin", "shop_staff", "player")
  return db.exchangeMenu.findMany({
    where: { status: "active" },
    orderBy: { sortOrder: "asc" },
  })
}

export async function getAdminExchangeMenus() {
  const user = await requireAuth()
  if (user.role !== "admin") {
    throw new AppError("この操作の権限がありません")
  }
  return db.exchangeMenu.findMany({
    orderBy: { sortOrder: "asc" },
  })
}

export async function createExchangeMenu(input: MenuInput): Promise<ActionResult<{ id: string }>> {
  const user = await requireAuth()
  if (user.role !== "admin") {
    return { success: false, error: "この操作の権限がありません" }
  }

  const parsed = menuSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: "入力内容を確認してください" }
  }

  const d = parsed.data
  try {
    const item = await db.exchangeMenu.create({
      data: {
        name: d.name,
        description: d.description || null,
        pricePoints: d.pricePoints,
        category: d.category,
        status: d.status,
        sortOrder: d.sortOrder,
      },
    })
    return { success: true, data: { id: item.id } }
  } catch (e) {
    return { success: false, error: userFacingMessage(e, "作成に失敗しました") }
  }
}

export async function updateExchangeMenu(id: string, input: MenuInput): Promise<ActionResult> {
  const user = await requireAuth()
  if (user.role !== "admin") {
    return { success: false, error: "この操作の権限がありません" }
  }

  const parsed = menuSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: "入力内容を確認してください" }
  }

  const d = parsed.data
  try {
    await db.exchangeMenu.update({
      where: { id },
      data: {
        name: d.name,
        description: d.description || null,
        pricePoints: d.pricePoints,
        category: d.category,
        status: d.status,
        sortOrder: d.sortOrder,
      },
    })
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: userFacingMessage(e, "更新に失敗しました") }
  }
}

export async function deleteExchangeMenu(id: string): Promise<ActionResult> {
  const user = await requireAuth()
  if (user.role !== "admin") {
    return { success: false, error: "この操作の権限がありません" }
  }

  try {
    await db.exchangeMenu.delete({
      where: { id },
    })
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: userFacingMessage(e, "削除に失敗しました") }
  }
}

// ---------------------------------------------------------------------------
// 申請 (Player)
// ---------------------------------------------------------------------------

export async function createExchangeRequest(
  menuId: string,
  pointsUsed: number,
  menuName: string
): Promise<ActionResult<{ requestId: string }>> {
  await requirePlayer()
  void menuId
  void pointsUsed
  void menuName

  // 旧画面を保持したブラウザからServer Actionが再送されても、
  // チケット交換用の残高予約を新規作成しない。
  return {
    success: false,
    error: "ポイント交換制度は終了しました。プレイヤー画面の「PAY / 使う」からQR決済をご利用ください",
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
    include: {
      menu: true,
    },
  })
}

// ---------------------------------------------------------------------------
// 履歴取得 (Admin)
// ---------------------------------------------------------------------------

export async function getAdminExchangeRequests(filter: string = "requested") {
  await requireAdmin()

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
      menu: true,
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
      if (!request) throw new AppError("申請が見つかりません")
      if (request.status !== "requested") throw new AppError("すでに処理済みの申請です")

      await lockPlayerBalance(tx, request.playerId)
      const now = new Date()
      const reserveCount = await tx.pointLedgerEntry.count({
        where: {
          playerId: request.playerId,
          relatedExchangeId: requestId,
          entryType: "exchange_reserve",
          pointsDelta: -request.pointsUsed,
          status: { in: ["approved", "applied"] },
        },
      })
      if (reserveCount !== 1) {
        throw new AppError("旧交換申請のポイント予約を確認できないため処理を停止しました")
      }

      // 1. 申請ステータスを approved に更新、照合用コードを自動生成
      const verificationCode = "#" + Math.floor(1000 + Math.random() * 9000).toString()
      const updated = await tx.pointExchangeRequest.updateMany({
        where: { id: requestId, status: "requested" },
        data: {
          status: "approved",
          verificationCode,
          processedAt: now,
          processedByAdminId: user.id,
        },
      })
      if (updated.count !== 1) throw new AppError("すでに処理済みの申請です")

      // 2. 最新の残高を取得して confirm 台帳を記録（差分0、残高維持）
      const currentBalance = await calculatePlayerBalance(tx, request.playerId, now)
      assertPointBalanceRange(currentBalance)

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
    const message = userFacingMessage(e, "承認処理に失敗しました")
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
      if (!request) throw new AppError("申請が見つかりません")
      if (request.status !== "requested") throw new AppError("すでに処理済みの申請です")

      await lockPlayerBalance(tx, request.playerId)
      const now = new Date()
      const reserveEntries = await tx.pointLedgerEntry.findMany({
        where: {
          playerId: request.playerId,
          relatedExchangeId: requestId,
          entryType: "exchange_reserve",
          pointsDelta: -request.pointsUsed,
          status: { in: ["approved", "applied"] },
        },
        select: { expiresAt: true },
      })
      if (reserveEntries.length !== 1) {
        throw new AppError("旧交換申請のポイント予約を確認できないため返金を停止しました")
      }
      // 返却は「予約当時の有効期限」で戻す。now+365日を付けると
      // 失効済みポイントが新品の期限で復活してしまう。
      const refundExpiresAt =
        request.pointsExpireAt ?? reserveEntries[0].expiresAt ?? now
      const refundIsSpendable = refundExpiresAt > now
      const refundable = refundIsSpendable ? request.pointsUsed : 0

      // 1. 申請ステータスを rejected に更新
      const updated = await tx.pointExchangeRequest.updateMany({
        where: { id: requestId, status: "requested" },
        data: {
          status: "rejected",
          processedAt: now,
          processedByAdminId: user.id,
          note: reason,
        },
      })
      if (updated.count !== 1) throw new AppError("すでに処理済みの申請です")

      // 2. 最新の残高を取得
      const currentBalance = await calculatePlayerBalance(tx, request.playerId, now)

      // 3. cancel 台帳を記録（ポイント返却、残高加算）
      const newBalance = currentBalance + refundable
      assertPointBalanceRange(newBalance)
      await tx.pointLedgerEntry.create({
        data: {
          playerId: request.playerId,
          entryType: "exchange_cancel",
          pointsDelta: refundable,
          balanceAfter: newBalance,
          relatedExchangeId: requestId,
          status: "applied",
          effectiveAt: now,
          expiresAt: refundExpiresAt,
          approvedByActorType: "admin",
          approvedByActorId: user.id,
          approvedAt: now,
          note: refundIsSpendable
            ? reason || "管理者による却下"
            : `${reason || "管理者による却下"}（期限切れのため返却なし）`,
        },
      })
    })

    return { success: true, data: undefined }
  } catch (e) {
    const message = userFacingMessage(e, "却下処理に失敗しました")
    return { success: false, error: message }
  }
}

// ---------------------------------------------------------------------------
// マイチケット (Player) — 承認済み / 使用済みチケット一覧
// ---------------------------------------------------------------------------

export async function getMyTickets() {
  const user = await requirePlayer()
  return db.pointExchangeRequest.findMany({
    where: {
      playerId: user.id,
      status: { in: ["approved", "completed"] },
    },
    orderBy: { requestedAt: "desc" },
    include: {
      menu: true,
    },
  })
}

// ---------------------------------------------------------------------------
// 使用済みにする (Player)
// ---------------------------------------------------------------------------

export async function markTicketAsUsed(
  requestId: string
): Promise<ActionResult<undefined>> {
  const user = await requirePlayer()

  try {
    await db.$transaction(async (tx) => {
      const request = await tx.pointExchangeRequest.findUnique({
        where: { id: requestId },
      })
      if (!request) throw new AppError("チケットが見つかりません")
      if (request.playerId !== user.id) throw new AppError("このチケットの操作権限がありません")
      if (request.status !== "approved") throw new AppError("このチケットは使用できません")

      await tx.pointExchangeRequest.update({
        where: { id: requestId },
        data: {
          status: "completed",
          processedAt: new Date(),
          note: (request.note ? request.note + " / " : "") + "プレイヤーが使用済みに変更",
        },
      })
    })

    return { success: true, data: undefined }
  } catch (e) {
    const message = userFacingMessage(e, "使用済みへの変更に失敗しました")
    return { success: false, error: message }
  }
}
