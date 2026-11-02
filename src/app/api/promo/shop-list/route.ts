import { NextResponse } from "next/server";
import { AuthError, requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { assertPromoScope } from "@/lib/promo/scope";
import { promoApplicationScopeWhere } from "@/lib/promo/shop-scope";
import { apiErrorResponse } from "@/lib/api/error-response";
import { MAX_PAGE_SIZE } from "@/lib/api/pagination";
import { PROMO_APPLICATION_APPROVED_STATUSES } from "@/lib/promo/application-period";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store" } as const;

function emptyResponse() {
  return NextResponse.json({ records: [] }, { headers: PRIVATE_HEADERS });
}

export async function GET() {
  try {
    const user = await requireShopStaff();
    const roomId = user.scopeId;

    const room = await db.pokerRoom.findFirst({
      where: { id: roomId, status: "active" },
      select: { countryId: true, country: { select: { timezone: true } } },
    });
    if (!room) {
      // 店舗が無効化されているのに0件として見せない。
      return NextResponse.json(
        { error: "所属店舗が無効です" },
        { status: 403, headers: PRIVATE_HEADERS },
      );
    }

    const rows = await db.promoApplication.findMany({
      take: MAX_PAGE_SIZE,
      where: {
        adminStatus: { in: PROMO_APPLICATION_APPROVED_STATUSES },
        ...promoApplicationScopeWhere(roomId, room.countryId),
      },
      include: {
        shopApprovals: { where: { roomId }, select: { id: true }, take: 1 },
        player: {
          select: {
            id: true,
            screenName: true,
            realNameAlpha: true,
            // 本人確認は審査で承認された記録があるかで判定する（登録段階とは別物）。
            kycVerifications: { where: { status: "approved" }, select: { id: true }, take: 1 },
            status: true,
            lastActiveAt: true,
            createdAt: true,
          },
        },
        promotion: {
          select: {
            title: true,
            targetAllRooms: true,
            targetRoomIds: true,
          },
        },
      },
      orderBy: { adminReviewedAt: "desc" },
    });

    // 来店実績は player 経由でしか辿れないため、対象プレイヤーだけをまとめて引く。
    const allRoomPlayerIds = Array.from(
      new Set(
        rows
          .filter((app) => app.promotion?.targetAllRooms && app.shopApprovals.length === 0)
          .map((app) => app.playerId),
      ),
    );
    const visitedPlayerIds = new Set(
      allRoomPlayerIds.length
        ? (
            await db.session.findMany({
              where: { roomId, playerId: { in: allRoomPlayerIds } },
              select: { playerId: true },
              distinct: ["playerId"],
            })
          ).map((session) => session.playerId)
        : [],
    );

    for (const application of rows) {
      if (application.adminStatus !== "approved") {
        throw new AuthError("このプロモ申込を処理する権限がありません", 403);
      }
      assertPromoScope(
        user,
        {
          ...application,
          ownRoomRelated:
            application.shopApprovals.length > 0 ||
            visitedPlayerIds.has(application.playerId),
        },
        { roomId, countryId: room.countryId },
        { requireOwnRoomRelation: true },
      );
    }

    const targetRoomIds = Array.from(
      new Set(rows.flatMap((app) => app.promotion?.targetRoomIds ?? [])),
    );
    const countryIds = Array.from(new Set(rows.map((app) => app.countryId)));
    const [targetRooms, countries] = await Promise.all([
      targetRoomIds.length
        ? db.pokerRoom.findMany({
          where: { id: { in: targetRoomIds } },
          select: { id: true, name: true, country: { select: { name: true } } },
        })
        : Promise.resolve([]),
      countryIds.length
        ? db.country.findMany({
            where: { id: { in: countryIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
    ]);
    const roomNames = new Map(
      targetRooms.map((targetRoom) => [
        targetRoom.id,
        `${targetRoom.name}（${targetRoom.country.name}）`,
      ]),
    );
    const countryNames = new Map(countries.map((country) => [country.id, country.name]));

    const records = rows.map((app) => ({
      id: app.id,
      approvedAt: (app.adminReviewedAt ?? app.updatedAt).toISOString(),
      application: {
        hasPassport: Boolean(app.passportImageKey),
        hasFlightTicket: Boolean(app.flightTicketImageKey),
        id: app.id,
        playerId: app.playerId,
        promotionId: app.promotionId,
        promotionTitle: app.promotion?.title ?? "従来の特典申込",
        venue: app.promotion?.targetAllRooms
          ? "全店舗"
          : app.promotion?.targetRoomIds
              .map((targetRoomId) => roomNames.get(targetRoomId) ?? targetRoomId)
              .join("、") || "従来の対象地域",
        countryId: app.countryId,
        countryName: countryNames.get(app.countryId) ?? app.countryId,
        visitStartDate: app.visitStartDate,
        visitEndDate: app.visitEndDate,
        createdAt: app.createdAt.toISOString(),
        // 署名URLの一括先出しはせず、都度認可する書類エンドポイントだけを返す。
        passportImageUrl:
          app.passportImageKey ? `/api/promo/document?applicationId=${encodeURIComponent(app.id)}&type=passport` : "",
        flightTicketImageUrl:
          app.flightTicketImageKey ? `/api/promo/document?applicationId=${encodeURIComponent(app.id)}&type=flight` : "",
        player: {
          id: app.player.id,
          screenName: app.player.screenName,
          realNameAlpha: app.player.realNameAlpha,
          // 生年月日・メール・電話は店舗へ返さない。本人確認の可否だけを渡す。
          identityVerified: app.player.kycVerifications.length > 0,
          status: app.player.status,
          lastActiveAt: app.player.lastActiveAt,
          createdAt: app.player.createdAt,
        },
      },
    }));

    // 日時は店舗の国の時刻で表示するため、自店舗のタイムゾーンを返す。
    return NextResponse.json(
      { records, roomTimezone: room.country?.timezone ?? null },
      { headers: PRIVATE_HEADERS },
    );
  } catch (error) {
    const response = apiErrorResponse("api/promo/shop-list", error);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}
