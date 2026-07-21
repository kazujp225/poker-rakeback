"use server"

import { db } from "@/lib/db"
import { requireAdmin } from "@/lib/auth/require-role"
import type { ActionResult } from "./types"

export async function approvePromoApplication(
  applicationId: string,
): Promise<ActionResult> {
  const admin = await requireAdmin()
  try {
    const application = await db.promoApplication.findUnique({
      where: { id: applicationId },
      select: { playerId: true },
    })
    if (!application) {
      return { success: false, error: "申込が見つかりません" }
    }

    await db.$transaction([
      db.promoApplication.update({
        where: { id: applicationId },
        data: {
          adminStatus: "approved",
          adminReviewedAt: new Date(),
          adminReviewedByAdminId: admin.id,
          adminRejectReason: null,
        },
      }),
      db.player.update({
        where: { id: application.playerId },
        data: { registrationStage: "tier2_approved" },
      }),
    ])
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "承認に失敗しました" }
  }
}

export async function rejectPromoApplication(
  applicationId: string,
  reason?: string,
): Promise<ActionResult> {
  const admin = await requireAdmin()
  try {
    await db.promoApplication.update({
      where: { id: applicationId },
      data: {
        adminStatus: "rejected",
        adminReviewedAt: new Date(),
        adminReviewedByAdminId: admin.id,
        adminRejectReason: reason ?? null,
      },
    })
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "却下に失敗しました" }
  }
}
