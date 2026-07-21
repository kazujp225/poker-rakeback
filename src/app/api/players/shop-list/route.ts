import { NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function GET() {
  try {
    const user = await requireShopStaff();
    const roomId = user.scopeId;

    const room = await db.pokerRoom.findFirst({
      where: { id: roomId, status: "active" },
      select: { countryId: true },
    });
    if (!room) {
      return NextResponse.json({ players: [], availabilities: [] });
    }

    // 管理者承認済みの訪問者と、実際に来店履歴があるプレイヤーを表示する
    const [approvedApplications, sessionPlayers] = await Promise.all([
      db.promoApplication.findMany({
        where: {
          adminStatus: "approved",
          OR: [
            { promotion: { is: { targetAllRooms: true } } },
            { promotion: { is: { targetRoomIds: { has: roomId } } } },
            {
              countryId: room.countryId,
              promotion: {
                is: { targetAllRooms: false, targetRoomIds: { isEmpty: true } },
              },
            },
            { promotionId: null, countryId: room.countryId },
          ],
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
      return NextResponse.json({ players: [] });
    }

    const [players, availabilities, playerCards] = await Promise.all([
      db.player.findMany({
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
  } catch {
    return NextResponse.json({ players: [], availabilities: [] });
  }
}
