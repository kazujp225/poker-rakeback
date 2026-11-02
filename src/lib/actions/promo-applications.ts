"use server"

import { actionErrorMessage } from "@/lib/errors"
import { db } from "@/lib/db"
import { AuthError, requireAdmin, requirePlayer } from "@/lib/auth/require-role"
import {
  approvePromoApplicationCore,
  PromoApplicationAlreadyProcessedError,
  PromoApplicationNotFoundError,
} from "@/lib/promo/approve-application"
import type { ActionResult } from "./types"
import { z } from "zod"
import { MAX_VISIT_DAYS, isRealVisitDate as isRealDate } from "@/lib/promo/visit-schedule"
import { visitCountryToday } from "@/lib/promo/application-period"

const updateMyScheduleSchema = z.object({
  applicationId: z.string().min(1),
  visitStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isRealDate),
  visitEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isRealDate),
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
  // 訪問期間は訪問国の暦日。「今日」も申込の訪問国の日付で判定する。
  const application = await db.promoApplication.findFirst({
    where: { id: parsed.data.applicationId, playerId: player.id },
    select: { country: { select: { timezone: true } } },
  })
  const today = visitCountryToday(application?.country?.timezone)
  if (parsed.data.visitStartDate < today) {
    return { success: false, error: "開始日は今日以降を指定してください" }
  }
  const spanDays = Math.round(
    (Date.parse(`${parsed.data.visitEndDate}T00:00:00.000Z`) -
      Date.parse(`${parsed.data.visitStartDate}T00:00:00.000Z`)) /
      86_400_000,
  )
  if (spanDays > MAX_VISIT_DAYS) {
    return { success: false, error: `訪問期間は最大${MAX_VISIT_DAYS}日です` }
  }

  try {
    const updated = await db.promoApplication.updateMany({
      where: {
        id: parsed.data.applicationId,
        playerId: player.id,
        // 承認済みの期間を後から伸ばせないよう pending のみ変更を許可する。
        adminStatus: "pending",
      },
      data: {
        visitStartDate: parsed.data.visitStartDate,
        visitEndDate: parsed.data.visitEndDate,
      },
    })
    if (updated.count !== 1) {
      return {
        success: false,
        error: "変更できる特典申込が見つかりません（承認済みの申込は変更できません）",
      }
    }
    return { success: true, data: undefined }
  } catch (error) {
    return {
      success: false,
      error: actionErrorMessage("promo-applications.updateMyPromoApplicationSchedule", error, "訪問予定の変更に失敗しました", { allowPlainError: true }),
    }
  }
}

export async function approvePromoApplication(
  applicationId: string,
): Promise<ActionResult> {
  try {
    const reviewer = await requireAdmin()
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
  try {
    const reviewer = await requireAdmin()
    const rejected = await db.promoApplication.updateMany({
      where: { id: applicationId, adminStatus: "pending" },
      data: {
        adminStatus: "rejected",
        adminReviewedAt: new Date(),
        adminReviewedByAdminId: reviewer.id,
        adminRejectReason: reason ?? null,
      },
    })
    if (rejected.count !== 1) {
      throw new PromoApplicationAlreadyProcessedError()
    }
    return { success: true, data: undefined }
  } catch (e) {
    if (
      e instanceof AuthError ||
      e instanceof PromoApplicationNotFoundError ||
      e instanceof PromoApplicationAlreadyProcessedError
    ) {
      return { success: false, error: e.message }
    }
    return { success: false, error: "却下に失敗しました" }
  }
}
