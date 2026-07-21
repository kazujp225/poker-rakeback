import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { buildPlayerPlayTimeSummary } from "@/lib/sessions/play-time-summary";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    const requestedPlayerId = request.nextUrl.searchParams.get("playerId") ?? "";
    const playerId = user.role === "player" ? user.id : requestedPlayerId;

    if (!playerId) {
      return NextResponse.json({ error: "playerId is required" }, { status: 400 });
    }
    if (user.role === "player" && requestedPlayerId && requestedPlayerId !== user.id) {
      return NextResponse.json({ error: "この情報を閲覧する権限がありません" }, { status: 403 });
    }

    const player = await db.player.findUnique({
      where: { id: playerId },
      select: { id: true },
    });
    if (!player) {
      return NextResponse.json({ error: "プレイヤーが見つかりません" }, { status: 404 });
    }

    const scopeRoom = user.role === "shop_staff"
      ? await db.pokerRoom.findFirst({
          where: { id: user.scopeId, status: "active" },
          select: {
            id: true,
            name: true,
            countryId: true,
            country: { select: { timezone: true } },
          },
        })
      : null;
    if (user.role === "shop_staff" && !scopeRoom) {
      return NextResponse.json({ error: "店舗アカウントが無効です" }, { status: 403 });
    }

    const shopPromoScope = scopeRoom
      ? {
          OR: [
            { promotion: { is: { targetAllRooms: true } } },
            { promotion: { is: { targetRoomIds: { has: scopeRoom.id } } } },
            {
              countryId: scopeRoom.countryId,
              promotion: {
                is: { targetAllRooms: false, targetRoomIds: { isEmpty: true } },
              },
            },
            { promotionId: null, countryId: scopeRoom.countryId },
          ],
        }
      : {};

    const [applications, sessions] = await Promise.all([
      db.promoApplication.findMany({
        where: {
          playerId,
          adminStatus: "approved",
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
              targetAllRooms: true,
              targetRoomIds: true,
            },
          },
        },
        orderBy: { visitStartDate: "desc" },
      }),
      db.session.findMany({
        where: {
          playerId,
          ...(scopeRoom ? { roomId: scopeRoom.id } : {}),
        },
        select: {
          id: true,
          roomId: true,
          status: true,
          startedAt: true,
          endedAt: true,
          totalPlayMinutes: true,
          currentRateLabel: true,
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
          },
        },
        orderBy: { startedAt: "desc" },
      }),
    ]);

    // 店舗スタッフは、自店舗での履歴または自店舗対象の承認済みプロモがある
    // プレイヤーだけを閲覧できる。別店舗の存在や時間はレスポンスへ含めない。
    if (scopeRoom && applications.length === 0 && sessions.length === 0) {
      return NextResponse.json({ error: "このプレイヤーを閲覧する権限がありません" }, { status: 403 });
    }

    const targetRoomIds = Array.from(
      new Set(applications.flatMap((application) => application.promotion?.targetRoomIds ?? [])),
    );
    const sessionRoomIds = new Set(sessions.map((session) => session.roomId));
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
    for (const session of sessions) {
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

    const summary = buildPlayerPlayTimeSummary({
      playerId,
      applications: applications.map((application) => ({
        id: application.id,
        promotionId: application.promotionId,
        promotionTitle: application.promotion?.title ?? "従来のプロモ申込",
        countryId: application.countryId,
        countryName: countryNames.get(application.countryId),
        visitStartDate: application.visitStartDate,
        visitEndDate: application.visitEndDate,
        targetAllRooms: application.promotion?.targetAllRooms ?? false,
        targetRoomIds: application.promotion?.targetRoomIds ?? [],
      })),
      sessions: sessions.map((session) => ({
        id: session.id,
        roomId: session.roomId,
        status: session.status,
        startedAt: session.startedAt,
        endedAt: session.endedAt,
        totalPlayMinutes: session.totalPlayMinutes,
        currentRateLabel: session.currentRateLabel,
        events: session.events,
      })),
      rooms: Array.from(rooms.values()),
      now: new Date(),
      scopeRoomId: scopeRoom?.id,
    });

    return NextResponse.json(summary, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "稼働時間の取得に失敗しました";
    const status = error instanceof Error && error.name === "AuthError" ? 403 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
