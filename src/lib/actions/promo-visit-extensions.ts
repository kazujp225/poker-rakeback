"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdmin, requirePlayer } from "@/lib/auth/require-role";
import { AppError, actionErrorMessage } from "@/lib/errors";
import { visitCountryToday } from "@/lib/promo/application-period";
import { isRealVisitDate, validateVisitExtension } from "@/lib/promo/visit-schedule";
import type { ActionResult } from "./types";
import { MAX_BULK_APPROVAL } from "@/lib/points/approval-limits";

const requestSchema = z.object({
  applicationId: z.string().trim().min(1).max(191),
  requestedEndDate: z.string().refine(isRealVisitDate),
  reason: z.string().trim().max(500).optional(),
});
const reviewSchema = z.object({
  requestId: z.string().trim().min(1).max(191),
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().trim().max(500).optional(),
});

export async function requestMyVisitExtension(input: z.infer<typeof requestSchema>): Promise<ActionResult> {
  try {
    const player = await requirePlayer();
    const parsed = requestSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: "延長後の終了日と申請理由を確認してください" };
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM promo_applications WHERE id = ${parsed.data.applicationId} AND "playerId" = ${player.id} FOR UPDATE`;
      const app = await tx.promoApplication.findFirst({
        where: { id: parsed.data.applicationId, playerId: player.id, adminStatus: "approved" },
        include: { promotion: { select: { status: true } }, country: { select: { timezone: true } } },
      });
      if (!app || (app.promotion && app.promotion.status !== "active")) throw new AppError("延長できる特典申込が見つかりません");
      // 訪問期間は訪問国の暦日。「今日」も訪問国の日付で判定する。
      const today = visitCountryToday(app.country?.timezone);
      if (app.visitEndDate < today) throw new AppError("訪問期間が終了する前に延長を申請してください");
      const error = validateVisitExtension(app.visitStartDate, app.visitEndDate, parsed.data.requestedEndDate, today);
      if (error) throw new AppError(error);
      const pending = await tx.promoVisitExtensionRequest.findFirst({ where: { promoApplicationId: app.id, status: "pending" } });
      if (pending) throw new AppError("この特典の延長申請は確認中です");
      await tx.promoVisitExtensionRequest.create({ data: {
        promoApplicationId: app.id,
        originalEndDate: app.visitEndDate,
        requestedEndDate: parsed.data.requestedEndDate,
        reason: parsed.data.reason || null,
      } });
    });
    return { success: true, data: undefined };
  } catch (error) {
    return { success: false, error: actionErrorMessage("requestMyVisitExtension", error, "訪問予定の延長申請に失敗しました") };
  }
}

export async function getMyVisitExtensions() {
  const player = await requirePlayer();
  const rows = await db.promoVisitExtensionRequest.findMany({
    where: { promoApplication: { playerId: player.id } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    distinct: ["promoApplicationId"],
    take: 200,
  });
  return rows.map((row) => ({
    id: row.id, applicationId: row.promoApplicationId,
    originalEndDate: row.originalEndDate, requestedEndDate: row.requestedEndDate,
    status: row.status, reason: row.reason, rejectReason: row.rejectReason,
    createdAt: row.createdAt.toISOString(), reviewedAt: row.reviewedAt?.toISOString() ?? null,
  }));
}

export async function getPendingVisitExtensions() {
  await requireAdmin();
  const rows = await db.promoVisitExtensionRequest.findMany({
    where: { status: "pending" },
    include: { promoApplication: { include: {
      player: { select: { screenName: true, realNameAlpha: true } },
      promotion: { select: { title: true } },
    } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: 200,
  });
  return rows.map((row) => ({
    id: row.id, applicationId: row.promoApplicationId,
    playerName: row.promoApplication.player.screenName,
    realName: row.promoApplication.player.realNameAlpha,
    promotionTitle: row.promoApplication.promotion?.title ?? "会員限定特典",
    visitStartDate: row.promoApplication.visitStartDate,
    currentEndDate: row.promoApplication.visitEndDate,
    originalEndDate: row.originalEndDate, requestedEndDate: row.requestedEndDate,
    reason: row.reason, createdAt: row.createdAt.toISOString(),
  }));
}

export async function reviewVisitExtension(input: z.infer<typeof reviewSchema>): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    const parsed = reviewSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: "申請と審査内容を確認してください" };
    await db.$transaction(async (tx) => {
      const initial = await tx.promoVisitExtensionRequest.findUnique({ where: { id: parsed.data.requestId }, select: { promoApplicationId: true } });
      if (!initial) throw new AppError("延長申請が見つかりません");
      await tx.$queryRaw`SELECT id FROM promo_applications WHERE id = ${initial.promoApplicationId} FOR UPDATE`;
      const request = await tx.promoVisitExtensionRequest.findUnique({
        where: { id: parsed.data.requestId },
        include: { promoApplication: { include: { promotion: { select: { status: true } }, country: { select: { timezone: true } } } } },
      });
      if (!request || request.status !== "pending") throw new AppError("この延長申請はすでに処理済みです");
      if (parsed.data.decision === "approved") {
        const app = request.promoApplication;
        if (app.adminStatus !== "approved" || (app.promotion && app.promotion.status !== "active")) throw new AppError("現在この特典の訪問予定は延長できません");
        if (app.visitEndDate !== request.originalEndDate) throw new AppError("訪問予定が変更されています。延長申請を確認してください");
        const error = validateVisitExtension(app.visitStartDate, app.visitEndDate, request.requestedEndDate, visitCountryToday(app.country?.timezone));
        if (error) throw new AppError(error);
        const updated = await tx.promoApplication.updateMany({
          where: { id: app.id, adminStatus: "approved", visitEndDate: request.originalEndDate },
          data: { visitEndDate: request.requestedEndDate },
        });
        if (updated.count !== 1) throw new AppError("訪問予定が変更されています。もう一度確認してください");
      }
      const updated = await tx.promoVisitExtensionRequest.updateMany({
        where: { id: request.id, status: "pending" },
        data: { status: parsed.data.decision, reviewedByAdminId: admin.id, reviewedAt: new Date(), rejectReason: parsed.data.decision === "rejected" ? parsed.data.reason || null : null },
      });
      if (updated.count !== 1) throw new AppError("この延長申請はすでに処理済みです");
    });
    return { success: true, data: undefined };
  } catch (error) {
    return { success: false, error: actionErrorMessage("reviewVisitExtension", error, "延長申請の審査に失敗しました") };
  }
}

export async function reviewVisitExtensions(input: { requestIds: string[]; decision: "approved" | "rejected"; reason?: string }) {
  await requireAdmin();
  const parsed = reviewSchema.omit({ requestId: true }).extend({
    requestIds: z.array(z.string().trim().min(1).max(191)).min(1).max(MAX_BULK_APPROVAL),
  }).parse(input);
  const processedIds: string[] = [];
  const failed: { id: string; error: string }[] = [];
  for (const requestId of new Set(parsed.requestIds)) {
    const result = await reviewVisitExtension({ requestId, decision: parsed.decision, reason: parsed.reason });
    if (result.success) processedIds.push(requestId);
    else failed.push({ id: requestId, error: result.error });
  }
  return { processedIds, failed };
}
