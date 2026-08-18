"use server"

import { db } from "@/lib/db"
import { AuthError, requireAdmin } from "@/lib/auth/require-role"
import {
  approvePromoApplicationCore,
  PromoApplicationAlreadyProcessedError,
  PromoApplicationNotFoundError,
} from "@/lib/promo/approve-application"
import type { ActionResult } from "./types"

export async function approvePromoApplication(
  applicationId: string,
): Promise<ActionResult> {
  try {
    const admin = await requireAdmin()
    await approvePromoApplicationCore(
      { applicationId, reviewedByAdminId: admin.id },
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
