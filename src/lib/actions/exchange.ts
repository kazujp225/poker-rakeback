"use server"

import { db } from "@/lib/db"
import { requireAuth, requirePlayer } from "@/lib/auth/require-role"
import { z } from "zod"
import type { ActionResult } from "./types"

// ---------------------------------------------------------------------------
// 交換メニューマスタ管理 (Admin / General)
// ---------------------------------------------------------------------------

const menuSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(400).optional(),
  pricePoints: z.number().int().positive(),
  category: z.enum(["lodging", "meal", "other"]),
  status: z.enum(["active", "archived"]),
  sortOrder: z.number().int().min(0),
})

type MenuInput = z.infer<typeof menuSchema>

export async function getExchangeMenus() {
  return db.exchangeMenu.findMany({
    where: { status: "active" },
    orderBy: { sortOrder: "asc" },
  })
}

export async function getAdminExchangeMenus() {
  const user = await requireAuth()
  if (user.role !== "admin") {
    throw new Error("この操作の権限がありません")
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
    return { success: false, error: e instanceof Error ? e.message : "作成に失敗しました" }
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
    return { success: false, error: e instanceof Error ? e.message : "更新に失敗しました" }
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
    return { success: false, error: e instanceof Error ? e.message : "削除に失敗しました" }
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
  const user = await requirePlayer()

  try {
    const result = await db.$transaction(async (tx) => {
      // 0. メニューの検証 (DBの正しい値を確認)
      const menu = await tx.exchangeMenu.findUnique({
        where: { id: menuId },
      })
      if (!menu) {
        throw new Error("メニューが見つかりません")
      }
      if (menu.status !== "active") {
        throw new Error("このメニューは現在無効です")
      }
      if (menu.pricePoints !== pointsUsed) {
        throw new Error("ポイント数が一致しません")
      }

      // 1. 最新の残高を取得（プロモポイント含む）
      const ledgerAgg = await tx.pointLedgerEntry.aggregate({
        where: {
          playerId: user.id,
          status: { in: ["approved", "applied"] },
        },
        _sum: { pointsDelta: true },
      })
      const ledgerBalance = ledgerAgg._sum.pointsDelta ?? 0

      // 事前配布プロモ（アクティブ）の残ポイントを加算
      const promoAgg = await tx.unapprovedPointAllocation.aggregate({
        where: {
          playerId: user.id,
          status: "active",
        },
        _sum: { remainingPoints: true },
      })
      const currentBalance = ledgerBalance + (promoAgg._sum.remainingPoints ?? 0)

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

      // 3. PointLedgerEntryを作成 (残残高差し引きの予約)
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
          note: menu.name, // DBからの正しい名前を使用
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
    include: {
      menu: true,
    },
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
      if (!request) throw new Error("申請が見つかりません")
      if (request.status !== "requested") throw new Error("すでに処理済みの申請です")

      const now = new Date()

      // 1. 申請ステータスを approved に更新、照合用コードを自動生成
      const verificationCode = "#" + Math.floor(1000 + Math.random() * 9000).toString()
      await tx.pointExchangeRequest.update({
        where: { id: requestId },
        data: {
          status: "approved",
          verificationCode,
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
      if (!request) throw new Error("チケットが見つかりません")
      if (request.playerId !== user.id) throw new Error("このチケットの操作権限がありません")
      if (request.status !== "approved") throw new Error("このチケットは使用できません")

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
    const message = e instanceof Error ? e.message : "使用済みへの変更に失敗しました"
    return { success: false, error: message }
  }
}
