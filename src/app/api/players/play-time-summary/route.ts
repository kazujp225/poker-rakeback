import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireRole } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { promoApplicationScopeWhere } from "@/lib/promo/shop-scope";
import { buildPlayerPlayTimeSummary } from "@/lib/sessions/play-time-summary";
import { selectRateScopedRule } from "@/lib/points/rate-segments";
import { sessionLocalDays, periodOverlapsSession, visitOverlapsSession } from "@/lib/promo/visit-overlap";
import { sessionVisibleOnApplication } from "@/lib/sessions/selected-promo";
import { excludedApplicationIds } from "@/lib/sessions/settlement";
import { PROMO_APPLICATION_APPROVED_STATUSES } from "@/lib/promo/application-period";

// 集計対象は直近90日・最大50セッション。ポーリング経路のため上限を設ける。
const PLAY_TIME_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;
const PLAY_TIME_SESSION_LIMIT = 50;
const PLAY_TIME_EVENT_LIMIT = 200;

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  // 認証は必須。失敗を握り潰さず、role に応じて対象プレイヤーを厳密に決める。
  // 未認証で他人の稼働履歴・訪問予定・滞在先が漏れる経路を塞ぐ（監査 I-01）。
  let user;
  try {
    user = await requireRole("admin", "shop_staff", "player");
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json(
      { error: "稼働時間の取得に失敗しました" },
      { status: 500 },
    );
  }

  const requestedPlayerId = request.nextUrl.searchParams.get("playerId") ?? "";

  let targetPlayerId: string;
  switch (user.role) {
    case "player":
      // プレイヤーは自分の履歴のみ。他人の playerId を指定したら拒否する。
      if (requestedPlayerId && requestedPlayerId !== user.id) {
        return NextResponse.json(
          { error: "他のプレイヤーのデータにはアクセスできません" },
          { status: 403 },
        );
      }
      targetPlayerId = user.id;
      break;
    case "shop_staff":
      if (!user.scopeId) {
        return NextResponse.json({ error: "店舗アカウントが無効です" }, { status: 403 });
      }
      // fall through
    case "admin":
      // admin / shop_staff は対象プレイヤーの指定が必須。既定プレイヤーへはフォールバックしない。
      if (!requestedPlayerId) {
        return NextResponse.json({ error: "playerId を指定してください" }, { status: 400 });
      }
      targetPlayerId = requestedPlayerId;
      break;
    default:
      return NextResponse.json({ error: "この操作の権限がありません" }, { status: 403 });
  }

  try {
    const userRole = user.role;
    const userScopeId = user.scopeId;

    const scopeRoom = userRole === "shop_staff" && userScopeId
      ? await db.pokerRoom.findFirst({
          where: { id: userScopeId, status: "active" },
          select: {
            id: true,
            name: true,
            countryId: true,
            country: { select: { timezone: true } },
          },
        })
      : null;
    if (userRole === "shop_staff" && !scopeRoom) {
      return NextResponse.json({ error: "店舗アカウントが無効です" }, { status: 403 });
    }

    if (!scopeRoom) {
      const player = await db.player.findUnique({
        where: { id: targetPlayerId },
        select: { id: true },
      });
      if (!player) {
        return NextResponse.json({ error: "プレイヤーが見つかりません" }, { status: 404 });
      }
    }

    const shopPromoScope = scopeRoom
      ? promoApplicationScopeWhere(scopeRoom.id, scopeRoom.countryId)
      : {};

    const [applications, sessions] = await Promise.all([
      db.promoApplication.findMany({
        where: {
          playerId: targetPlayerId,
          adminStatus: { in: PROMO_APPLICATION_APPROVED_STATUSES },
          ...shopPromoScope,
        },
        select: {
          id: true,
          promotionId: true,
          countryId: true,
          visitStartDate: true,
          visitEndDate: true,
          promotion: {
            select: {
              title: true,
              kind: true,
              status: true,
              targetAllRooms: true,
              targetRoomIds: true,
              pointCampaign: {
                select: {
                  status: true,
                  startDate: true,
                  endDate: true,
                  rules: {
                    where: { status: "active" },
                    orderBy: { createdAt: "desc" },
                  },
                },
              },
            },
          },
        },
        orderBy: { visitStartDate: "desc" },
      }),
      // 全セッション・全イベントの無制限取得はポーリングで毎回フルスキャンになる。
      db.session.findMany({
        where: {
          playerId: targetPlayerId,
          startedAt: { gte: new Date(Date.now() - PLAY_TIME_WINDOW_MS) },
          ...(scopeRoom ? { roomId: scopeRoom.id } : {}),
        },
        take: PLAY_TIME_SESSION_LIMIT,
        select: {
          id: true,
          roomId: true,
          status: true,
          startedAt: true,
          endedAt: true,
          totalPlayMinutes: true,
          currentRateLabel: true,
          promoApplicationId: true,
          room: {
            select: {
              id: true,
              name: true,
              countryId: true,
              country: { select: { timezone: true } },
            },
          },
          events: {
            select: {
              eventType: true,
              occurredAt: true,
              rateLabel: true,
            },
            orderBy: { occurredAt: "asc" },
            take: PLAY_TIME_EVENT_LIMIT,
          },
        },
        orderBy: { startedAt: "desc" },
      }),
    ]);
    const scopedSessions = scopeRoom
      ? sessions.filter((session) => session.roomId === scopeRoom.id)
      : sessions;

    // 店舗スタッフは、自店舗での履歴または自店舗対象の承認済みプロモがある
    // プレイヤーだけを閲覧できる。別店舗の存在や時間はレスポンスへ含めない。
    if (scopeRoom && applications.length === 0 && scopedSessions.length === 0) {
      return NextResponse.json({ error: "このプレイヤーを閲覧する権限がありません" }, { status: 403 });
    }

    const targetRoomIds = Array.from(
      new Set(applications.flatMap((application) => application.promotion?.targetRoomIds ?? [])),
    );
    const sessionRoomIds = new Set(scopedSessions.map((session) => session.roomId));
    const missingTargetRoomIds = targetRoomIds.filter((roomId) => !sessionRoomIds.has(roomId));
    const [targetRooms, countries] = await Promise.all([
      scopeRoom || missingTargetRoomIds.length === 0
        ? Promise.resolve([])
        : db.pokerRoom.findMany({
            where: { id: { in: missingTargetRoomIds } },
            select: {
              id: true,
              name: true,
              countryId: true,
              country: { select: { timezone: true } },
            },
          }),
      db.country.findMany({
        where: { id: { in: Array.from(new Set(applications.map((item) => item.countryId))) } },
        select: { id: true, name: true },
      }),
    ]);
    const countryNames = new Map(countries.map((country) => [country.id, country.name]));
    const rooms = new Map<
      string,
      { id: string; name: string; countryId: string; timezone: string }
    >();
    for (const session of scopedSessions) {
      rooms.set(session.room.id, {
        id: session.room.id,
        name: session.room.name,
        countryId: session.room.countryId,
        timezone: session.room.country.timezone,
      });
    }
    for (const room of targetRooms) {
      rooms.set(room.id, {
        id: room.id,
        name: room.name,
        countryId: room.countryId,
        timezone: room.country.timezone,
      });
    }
    if (scopeRoom) {
      rooms.set(scopeRoom.id, {
        id: scopeRoom.id,
        name: scopeRoom.name,
        countryId: scopeRoom.countryId,
        timezone: scopeRoom.country.timezone,
      });
    }

    const exclusions = await excludedApplicationIds(db, scopedSessions.map((session) => session.id));
    const summary = buildPlayerPlayTimeSummary({
      playerId: targetPlayerId,
      applications: applications.map((application) => ({
        id: application.id,
        promotionId: application.promotionId,
        promotionTitle: application.promotion?.title ?? "従来の特典申込",
        countryId: application.countryId,
        countryName: countryNames.get(application.countryId),
        visitStartDate: application.visitStartDate,
        visitEndDate: application.visitEndDate,
        targetAllRooms: application.promotion?.targetAllRooms ?? false,
        targetRoomIds: scopeRoom
          ? application.promotion?.targetRoomIds.includes(scopeRoom.id)
            ? [scopeRoom.id]
            : []
          : application.promotion?.targetRoomIds ?? [],
      })),
      sessions: scopedSessions.map((session) => ({
        id: session.id,
        roomId: session.roomId,
        status: session.status,
        startedAt: session.startedAt,
        endedAt: session.endedAt,
        totalPlayMinutes: session.totalPlayMinutes,
        currentRateLabel: session.currentRateLabel,
        promoApplicationId: session.promoApplicationId,
        excludedApplicationIds: exclusions.get(session.id),
        events: session.events,
      })),
      rooms: Array.from(rooms.values()),
      now: new Date(),
      scopeRoomId: scopeRoom?.id,
    });

    // 稼働中のセッションについて、各特典が実際にポイント付与の対象かを付ける。
    // 判定は稼働終了時の付与（settlement.ts の eligibleSessionPromotions）と同じ条件:
    // 公開中の特典・有効なキャンペーン・稼働の現地日付が訪問期間とキャンペーン期間にかかる・対象店舗。
    const activeSession = scopedSessions.find(
      (session) => session.status === "active" || session.status === "on_break",
    );
    if (activeSession) {
      // 稼働中は「開始日〜今日」が訪問期間・キャンペーン期間にかかるかで判定する（終了時の付与と同じ基準）。
      const activeDays = sessionLocalDays(activeSession.startedAt, new Date(), activeSession.room.country.timezone);
      const applicationById = new Map(applications.map((application) => [application.id, application]));
      for (const promo of summary.promotions) {
        const application = applicationById.get(promo.applicationId);
        const promotion = application?.promotion;
        const campaign = promotion?.pointCampaign;
        const eligible = Boolean(
          application && promotion && campaign &&
          sessionVisibleOnApplication(activeSession.promoApplicationId, promo.applicationId, exclusions.get(activeSession.id)) &&
          promotion.kind === "promo" &&
          promotion.status === "active" &&
          campaign.status === "active" &&
          periodOverlapsSession({ start: campaign.startDate, end: campaign.endDate }, activeDays) &&
          visitOverlapsSession(application, activeDays) &&
          (promotion.targetAllRooms
            ? application.countryId === activeSession.room.countryId
            : promotion.targetRoomIds.includes(activeSession.roomId)),
        );
        const rule = eligible
          ? selectRateScopedRule(
              campaign!.rules.filter((item) => item.type === "continuous"),
              activeSession.roomId,
              activeSession.currentRateLabel,
            )
          : null;
        promo.activeGrant = { eligible, continuousParams: rule?.params ?? null };
      }
    }

    return NextResponse.json(summary, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    // 認証はハンドラ先頭で済んでいる。ここに来るのは DB エラー等なので、
    // 内部メッセージを露出せず 500 を返す（200 + 空データは返さない）。
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json(
      { error: "稼働時間の取得に失敗しました" },
      { status: 500 },
    );
  }
}
