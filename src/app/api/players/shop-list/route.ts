import { NextResponse, type NextRequest } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { apiErrorResponse } from "@/lib/api/error-response";
import { promoApplicationScopeWhere } from "@/lib/promo/shop-scope";
import { cursorArgs, parsePageParams, slicePage } from "@/lib/api/pagination";
import { PROMO_APPLICATION_APPROVED_STATUSES } from "@/lib/promo/application-period";

export async function GET(request: NextRequest) {
  try {
    const user = await requireShopStaff();
    const roomId = user.scopeId;
    const { take, cursor } = parsePageParams(request);

    const room = await db.pokerRoom.findFirst({
      where: { id: roomId, status: "active" },
      select: { id: true, name: true, countryId: true, country: { select: { timezone: true } } },
    });
    if (!room) {
      // 店舗が無効化されているのに0件として見せない。
      return NextResponse.json({ error: "所属店舗が無効です" }, { status: 403 });
    }

    // 管理者承認済みの訪問者と、実際に来店履歴があるプレイヤーを表示する。
    // 対象判定は DB 側の EXISTS で行い、来店履歴・申込を全件読み込まない。
    const rows = await db.player.findMany({
      where: {
        OR: [
          { sessions: { some: { roomId } } },
          {
            promoApplications: {
              some: {
                adminStatus: { in: PROMO_APPLICATION_APPROVED_STATUSES },
                // (false, []) は「対象店舗なし」。同一国の全店舗へ広げない。
                // 全店舗対象プロモでも申込国が一致するものだけを対象にする。
                // プロモ未紐づけ（promotionId: null）の申込も店舗へは返さない。
                ...promoApplicationScopeWhere(roomId, room.countryId),
              },
            },
          },
        ],
      },
      take: take + 1,
      ...cursorArgs(cursor),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        email: true,
        realNameAlpha: true,
        screenName: true,
        status: true,
        registrationStage: true,
        lastActiveAt: true,
      },
    });
    const { items: players, nextCursor } = slicePage(rows, take);
    const playerIds = players.map((p) => p.id);

    // 空き日程・カードは返すページのプレイヤー分だけ読む。
    const [availabilities, playerCards] = await Promise.all([
      db.playerAvailability.findMany({
        where: { playerId: { in: playerIds } },
        orderBy: { endDate: "desc" },
        select: {
          id: true,
          playerId: true,
          countryId: true,
          startDate: true,
          endDate: true,
          timeSlots: true,
          createdAt: true,
        },
      }),
      db.playerCard.findMany({
        where: { playerId: { in: playerIds }, roomId },
        select: {
          id: true,
          playerId: true,
          roomId: true,
          cardNumber: true,
          registeredByActorType: true,
          registeredByActorId: true,
          createdAt: true,
        },
      }),
    ]);

    return NextResponse.json({
      // 画面側が seed から国を引かなくて済むよう、自店舗の情報を返す。
      room: { id: room.id, name: room.name, countryId: room.countryId },
      // 日時は店舗の国の時刻で表示する（日本時間固定にしない）。
      roomTimezone: room.country?.timezone ?? null,
      players: players.map((p) => ({
        ...p,
        lastActiveAt: p.lastActiveAt?.toISOString() ?? null,
      })),
      availabilities: availabilities.map((a) => ({
        id: a.id,
        playerId: a.playerId,
        countryId: a.countryId,
        startDate: a.startDate.toISOString().slice(0, 10),
        endDate: a.endDate.toISOString().slice(0, 10),
        timeSlots: a.timeSlots,
        createdAt: a.createdAt.toISOString(),
      })),
      playerCards: playerCards.map((c) => ({
        id: c.id,
        playerId: c.playerId,
        roomId: c.roomId,
        cardNumber: c.cardNumber,
        registeredByActorType: c.registeredByActorType,
        registeredByActorId: c.registeredByActorId,
        createdAt: c.createdAt.toISOString(),
      })),
      nextCursor,
      hasMore: nextCursor !== null,
    });
  } catch (error) {
    return apiErrorResponse("api/players/shop-list", error);
  }
}
