"use server"

import { db } from "@/lib/db"
import { AuthError, requireAdmin, requirePlayer, requireRole } from "@/lib/auth/require-role"
import {
  approvePromoApplicationCore,
  PromoApplicationAlreadyProcessedError,
  PromoApplicationNotFoundError,
} from "@/lib/promo/approve-application"
import type { ActionResult } from "./types"
import { z } from "zod"

const updateMyScheduleSchema = z.object({
  applicationId: z.string().min(1),
  visitStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  visitEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

export async function updateMyPromoApplicationSchedule(
  input: z.infer<typeof updateMyScheduleSchema>,
): Promise<ActionResult> {
  const player = await requirePlayer()
  const parsed = updateMyScheduleSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: "訪問予定日を確認してください" }
  }
  if (parsed.data.visitEndDate <= parsed.data.visitStartDate) {
    return { success: false, error: "終了日は開始日より後にしてください" }
  }

  try {
    const updated = await db.promoApplication.updateMany({
      where: {
        id: parsed.data.applicationId,
        playerId: player.id,
        adminStatus: { in: ["pending", "approved"] },
      },
      data: {
        visitStartDate: parsed.data.visitStartDate,
        visitEndDate: parsed.data.visitEndDate,
      },
    })
    if (updated.count !== 1) {
      return { success: false, error: "変更できるプロモ申込が見つかりません" }
    }
    return { success: true, data: undefined }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "訪問予定の変更に失敗しました",
    }
  }
}

export async function approvePromoApplication(
  applicationId: string,
): Promise<ActionResult> {
  try {
    const reviewer = await requireRole("admin", "shop_staff")
    await approvePromoApplicationCore(
      { applicationId, reviewedByAdminId: reviewer.id },
      (operation) => db.$transaction((tx) => operation(tx)),
    )
    return { success: true, data: undefined }
  } catch (error) {
    if (
      error instanceof PromoApplicationNotFoundError ||
      error instanceof PromoApplicationAlreadyProcessedError ||
      error instanceof AuthError
    ) {
      return { success: false, error: error.message }
    }
    return { success: false, error: "承認処理に失敗しました" }
  }
}

export async function rejectPromoApplication(
  applicationId: string,
  reason?: string,
): Promise<ActionResult> {
  const reviewer = await requireRole("admin", "shop_staff")
  try {
    await db.promoApplication.update({
      where: { id: applicationId },
      data: {
        adminStatus: "rejected",
        adminReviewedAt: new Date(),
        adminReviewedByAdminId: reviewer.id,
        adminRejectReason: reason ?? null,
      },
    })
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "却下に失敗しました" }
  }
}
