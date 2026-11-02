import { NextRequest, NextResponse } from "next/server";
import { requirePlayer } from "@/lib/auth/require-role";
import { hasCurrentKeyConsent } from "@/lib/terms/consent";
import { db } from "@/lib/db";
import { apiErrorResponse } from "@/lib/api/error-response";
import { getPointRuleTargetRoomIds } from "@/lib/points/rule-targets";
import { getPointRuleTargetRateLabels } from "@/lib/points/rule-rates";
import { visitCountryToday } from "@/lib/promo/application-period";
import { addDays } from "@/lib/time/zoned-date";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await requirePlayer();
    const promotionId = req.nextUrl.searchParams.get("promotionId");
    // 訪問期間は訪問国の暦日。DB では全タイムゾーンを含む広めの範囲（UTC の前日以降）で絞り、
    // 各申込の訪問国の「今日」で最終判定する。
    const earliestToday = addDays(new Date().toISOString().slice(0, 10), -1);
    const [reusableCandidates, apps, allocations] = await Promise.all([
      // 申込フォーム用: 別の特典で提出済みの書類（訪問期間がまだ終わっていない直近の申込）。
      promotionId
        ? db.promoApplication.findMany({
            where: {
              playerId: user.id,
              adminStatus: { in: ["pending", "approved"] },
              visitEndDate: { gte: earliestToday },
            },
            select: {
              id: true, countryId: true, visitStartDate: true, visitEndDate: true,
              country: { select: { timezone: true } },
            },
            orderBy: { createdAt: "desc" },
            take: 20,
          })
        : [],
      db.promoApplication.findMany({
        where: {
          playerId: user.id,
          ...(promotionId ? { promotionId } : {}),
          adminStatus: { in: ["pending", "approved"] },
          // 管理者が非公開（下書き・アーカイブ）にした特典は、稼働開始・訪問予定に出さない。
          OR: [{ promotionId: null }, { promotion: { status: "active" } }],
        },
        include: {
          country: { select: { timezone: true } },
          promotion: {
            select: {
              id: true,
              title: true,
              summary: true,
              body: true,
              imageUrl: true,
              displayEnd: true,
              displayStart: true,
              targetAllRooms: true,
              targetRoomIds: true,
              pointCampaign: { select: {
                status: true, startDate: true, endDate: true,
                rules: { where: { type: "per_buyin", status: "active" }, select: {
                  type: true, status: true, targetRoomId: true,
                  targetRateLabel: true, targetRateLabels: true, params: true,
                } },
              } },
            },
          },
          shopApprovals: {
            select: {
              id: true,
              roomId: true,
              shopStatus: true,
              rejectReason: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.unapprovedPointAllocation.findMany({
        where: {
          playerId: user.id,
          status: { in: ["active", "completed"] },
        },
        select: {
          promotionId: true,
          totalPoints: true,
          remainingPoints: true,
          completedHours: true,
          requiredHours: true,
          status: true,
        },
      }),
    ]);

    const reusableSource = reusableCandidates.find(
      (candidate) => candidate.visitEndDate >= visitCountryToday(candidate.country?.timezone),
    );
    const reusable = reusableSource
      ? {
          id: reusableSource.id,
          countryId: reusableSource.countryId,
          visitStartDate: reusableSource.visitStartDate,
          visitEndDate: reusableSource.visitEndDate,
        }
      : null;

    const missionByPromotionId = new Map<
      string,
      {
        totalPoints: number;
        remainingPoints: number;
        earnedPoints: number;
        completedHours: number;
        requiredHours: number;
      }
    >();
    for (const allocation of allocations) {
      const current = missionByPromotionId.get(allocation.promotionId) ?? {
        totalPoints: 0,
        remainingPoints: 0,
        earnedPoints: 0,
        completedHours: 0,
        requiredHours: 0,
      };
      current.totalPoints += allocation.totalPoints;
      current.remainingPoints += allocation.remainingPoints;
      current.earnedPoints += allocation.status === "completed" ? allocation.totalPoints : 0;
      current.completedHours += allocation.completedHours;
      current.requiredHours += allocation.requiredHours;
      missionByPromotionId.set(allocation.promotionId, current);
    }

    const targetRoomIds = Array.from(
      new Set(apps.flatMap((app) => app.promotion?.targetRoomIds ?? [])),
    );
    const targetRooms = targetRoomIds.length
      ? await db.pokerRoom.findMany({
          where: { id: { in: targetRoomIds } },
          select: { id: true, name: true, country: { select: { name: true } } },
        })
      : [];
    const roomNames = new Map(
      targetRooms.map((room) => [room.id, `${room.name}（${room.country.name}）`]),
    );

    const applications = apps.map((app) => ({
      id: app.id,
      promotionId: app.promotionId,
      promotionTitle: app.promotion?.title ?? "会員限定特典申込",
      promotionSummary: app.promotion?.summary ?? null,
      promotionBody: app.promotion?.body ?? null,
      promotionImageUrl: app.promotion?.imageUrl ?? null,
      promotionDisplayEnd: app.promotion?.displayEnd?.toISOString().slice(0, 10) ?? null,
      promotionDisplayStart: app.promotion?.displayStart?.toISOString().slice(0, 10) ?? null,
      promotionVenue: app.promotion?.targetAllRooms
        ? "全店舗"
        : app.promotion?.targetRoomIds
            .map((roomId) => roomNames.get(roomId) ?? roomId)
            .join("、") || (app.promotion ? "会場未設定" : null),
      countryId: app.countryId,
      // 訪問国のタイムゾーン。訪問期間と「今日」の比較に使う。
      countryTimezone: app.country?.timezone ?? null,
      // プロモの対象店舗（稼働開始で店舗を自動選択するために使う）
      targetAllRooms: app.promotion?.targetAllRooms ?? false,
      targetRoomIds: app.promotion?.targetAllRooms ? [] : (app.promotion?.targetRoomIds ?? []),
      timedCashCampaign: app.promotion?.pointCampaign ? {
        status: app.promotion.pointCampaign.status,
        startDate: app.promotion.pointCampaign.startDate,
        endDate: app.promotion.pointCampaign.endDate,
        rules: app.promotion.pointCampaign.rules.map(rule => ({
          type: rule.type, status: rule.status,
          targetRoomIds: getPointRuleTargetRoomIds(rule),
          targetRateLabels: getPointRuleTargetRateLabels(rule),
        })),
      } : null,
      visitStartDate: app.visitStartDate,
      visitEndDate: app.visitEndDate,
      adminStatus: app.adminStatus,
      mission: app.promotionId ? missionByPromotionId.get(app.promotionId) ?? null : null,
      shopApprovals: app.shopApprovals,
      createdAt: app.createdAt.toISOString(),
    }));

    return NextResponse.json({
      application: applications[0] ?? null,
      applications,
      reusableDocuments: reusable,
      // 現行版の利用規約の重要事項にまだ同意していなければ、申し込み時に6項目の同意を求める。
      termsConsent: { needsKeyConsent: !(await hasCurrentKeyConsent(user.id)) },
    });
  } catch (error) {
    return apiErrorResponse("api/promo/me", error);
  }
}
