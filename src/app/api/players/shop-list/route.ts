import { NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { apiErrorResponse } from "@/lib/api/error-response";
import { promoApplicationScopeWhere } from "@/lib/promo/shop-scope";
import { MAX_PAGE_SIZE } from "@/lib/api/pagination";

export async function GET() {
  try {
    const user = await requireShopStaff();
    const roomId = user.scopeId;

    const room = await db.pokerRoom.findFirst({
      where: { id: roomId, status: "active" },
      select: { id: true, name: true, countryId: true },
    });
    if (!room) {
      // 店舗が無効化されているのに0件として見せない。
      return NextResponse.json({ error: "所属店舗が無効です" }, { status: 403 });
    }

    // 管理者承認済みの訪問者と、実際に来店履歴があるプレイヤーを表示する
    const [approvedApplications, sessionPlayers] = await Promise.all([
      db.promoApplication.findMany({
        where: {
          adminStatus: "approved",
          // (false, []) は「対象店舗なし」。同一国の全店舗へ広げない。
          // 全店舗対象プロモでも申込国が一致するものだけを対象にする。
          // プロモ未紐づけ（promotionId: null）の申込も店舗へは返さない。
          ...promoApplicationScopeWhere(roomId, room.countryId),
        },
        select: { playerId: true },
      }),
      db.session.findMany({
        where: { roomId },
        select: { playerId: true },
        distinct: ["playerId"],
      }),
    ]);

    const playerIds = new Set<string>();
    for (const application of approvedApplications) {
      playerIds.add(application.playerId);
    }
    for (const s of sessionPlayers) playerIds.add(s.playerId);

    if (playerIds.size === 0) {
      return NextResponse.json({ players: [], availabilities: [], room });
    }

    const [players, availabilities, playerCards] = await Promise.all([
      db.player.findMany({
        take: MAX_PAGE_SIZE,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        where: { id: { in: [...playerIds] } },
        select: {
          id: true,
          email: true,
          realNameAlpha: true,
          screenName: true,
          status: true,
          registrationStage: true,
          lastActiveAt: true,
        },
      }),
      db.playerAvailability.findMany({
        where: { playerId: { in: [...playerIds] } },
        orderBy: { endDate: "desc" },
      }),
      db.playerCard.findMany({
        where: {
          playerId: { in: [...playerIds] },
          roomId,
        },
      }),
    ]);

    return NextResponse.json({
      // 画面側が seed から国を引かなくて済むよう、自店舗の情報を返す。
      room,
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
    });
  } catch (error) {
    return apiErrorResponse("api/players/shop-list", error);
  }
}
