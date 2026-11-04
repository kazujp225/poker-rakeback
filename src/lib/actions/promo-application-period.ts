"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/require-role";
import { AppError, actionErrorMessage } from "@/lib/errors";
import { MAX_VISIT_DAYS, isRealVisitDate } from "@/lib/promo/visit-schedule";
import { addDays } from "@/lib/time/zoned-date";
import { sessionLocalDays, visitOverlapsSession } from "@/lib/promo/visit-overlap";
import type { ActionResult } from "./types";

// 管理者が特典申込の訪問期間を変更する。本人の日程変更（今日以降のみ）や延長申請（終了日のみ）と違い、
// 開始日を過去にずらせる。例: 現地時刻 11/01 23:16 に始めた稼働を、11/02 開始の申込の対象に含める。
// 訪問期間はポイント付与と稼働レポートの対象日を決めるため、変更は理由つきで記録する。

const MAX_REASON_LENGTH = 500;

const schema = z.object({
  applicationId: z.string().trim().min(1).max(191),
  visitStartDate: z.string().refine(isRealVisitDate, "開始日を確認してください"),
  visitEndDate: z.string().refine(isRealVisitDate, "終了日を確認してください"),
  // 画面で読み込んだ時点の期間。別の管理者・本人の変更を上書きしないために使う。
  expectedStartDate: z.string(),
  expectedEndDate: z.string(),
  reason: z.string().trim().min(1, "変更理由を入力してください").max(MAX_REASON_LENGTH, `変更理由は${MAX_REASON_LENGTH}文字以内で入力してください`),
});

/** 期間を変えたことで新たに対象日に入った、終了済みの稼働。ポイントはセッションログの再計算で付け直す。 */
export type NewlyCoveredSession = {
  id: string;
  roomName: string;
  roomTimezone: string | null;
  startedAt: string;
  endedAt: string | null;
};

export type VisitPeriodChangeResult = {
  visitStartDate: string;
  visitEndDate: string;
  newlyCoveredSessions: NewlyCoveredSession[];
};

const CHANGEABLE_STATUSES = ["pending", "approved"];

export async function updatePromoApplicationVisitPeriod(
  input: z.infer<typeof schema>,
): Promise<ActionResult<VisitPeriodChangeResult>> {
  try {
    const admin = await requireAdmin();
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "入力内容を確認してください" };
    const { applicationId, visitStartDate, visitEndDate, expectedStartDate, expectedEndDate, reason } = parsed.data;
    if (visitEndDate < visitStartDate) return { success: false, error: "終了日は開始日以降にしてください" };
    const days = (Date.parse(`${visitEndDate}T00:00:00Z`) - Date.parse(`${visitStartDate}T00:00:00Z`)) / 86_400_000;
    if (days > MAX_VISIT_DAYS) return { success: false, error: `訪問期間は最大${MAX_VISIT_DAYS}日です` };

    const result = await db.$transaction(async (tx) => {
      // 本人の日程変更・延長申請の承認と競合しないよう、申込の行を先にロックする。
      await tx.$queryRaw`SELECT id FROM promo_applications WHERE id = ${applicationId} FOR UPDATE`;
      const application = await tx.promoApplication.findUnique({
        where: { id: applicationId },
        select: { id: true, playerId: true, adminStatus: true, visitStartDate: true, visitEndDate: true },
      });
      if (!application) throw new AppError("申込が見つかりません");
      if (!CHANGEABLE_STATUSES.includes(application.adminStatus)) {
        throw new AppError("承認待ち・承認済みの申込だけ訪問期間を変更できます");
      }
      if (application.visitStartDate !== expectedStartDate || application.visitEndDate !== expectedEndDate) {
        throw new AppError("訪問期間がほかの操作で変更されています。画面を読み込み直してください");
      }
      if (application.visitStartDate === visitStartDate && application.visitEndDate === visitEndDate) {
        throw new AppError("訪問期間が変わっていません");
      }

      const updated = await tx.promoApplication.updateMany({
        where: { id: applicationId, visitStartDate: expectedStartDate, visitEndDate: expectedEndDate },
        data: { visitStartDate, visitEndDate },
      });
      if (updated.count !== 1) throw new AppError("訪問期間がほかの操作で変更されています。画面を読み込み直してください");

      await tx.promoApplicationPeriodChange.create({
        data: {
          promoApplicationId: applicationId,
          previousStartDate: application.visitStartDate,
          previousEndDate: application.visitEndDate,
          newStartDate: visitStartDate,
          newEndDate: visitEndDate,
          reason,
          changedByAdminId: admin.id,
        },
      });

      // 新しい期間にかかり、元の期間にはかかっていなかった終了済みの稼働（店舗の現地日付で判定）。
      // 前夜に始めて開始日にまたぐ稼働も含めるため、UTC で前2日・後1日まで広く取り、店舗の暦日で絞る。
      const candidates = await tx.session.findMany({
        where: {
          playerId: application.playerId,
          status: { in: ["completed", "force_closed"] },
          startedAt: {
            gte: new Date(`${addDays(visitStartDate, -2)}T00:00:00.000Z`),
            lt: new Date(`${addDays(visitEndDate, 2)}T00:00:00.000Z`),
          },
        },
        select: {
          id: true,
          startedAt: true,
          endedAt: true,
          room: { select: { name: true, country: { select: { timezone: true } } } },
        },
        orderBy: { startedAt: "asc" },
        take: 200,
      });
      const newlyCoveredSessions = candidates
        .filter((session) => {
          const days = sessionLocalDays(session.startedAt, session.endedAt, session.room.country?.timezone);
          const inNew = visitOverlapsSession({ visitStartDate, visitEndDate }, days);
          const inOld = visitOverlapsSession(application, days);
          return inNew && !inOld;
        })
        .map((session) => ({
          id: session.id,
          roomName: session.room.name,
          roomTimezone: session.room.country?.timezone ?? null,
          startedAt: session.startedAt.toISOString(),
          endedAt: session.endedAt?.toISOString() ?? null,
        }));

      return { visitStartDate, visitEndDate, newlyCoveredSessions };
    });

    return { success: true, data: result };
  } catch (error) {
    return { success: false, error: actionErrorMessage("promo-application-period.update", error, "訪問期間を変更できませんでした") };
  }
}
