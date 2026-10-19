import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { apiErrorResponse } from "@/lib/api/error-response";

// ビルド時プリレンダを避ける。DBの無いビルド環境では取得に失敗し、
// その 500 レスポンスが静的出力として焼き付いてデプロイ後も配信されるため。
// DB直撃の回避は Cache-Control（s-maxage）でCDN側に任せる。
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // 公開日は日付だけの値なので、当日中に公開されるよう日単位で判定する
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const rows = await db.contentItem.findMany({
      where: {
        status: "active",
        // 公開中のコンテンツをすべて取得（promo, ad, news, feature）
        kind: { in: ["promo", "ad", "news", "feature"] },
        AND: [
          { OR: [{ displayStart: null }, { displayStart: { lte: endOfToday } }] },
          { OR: [{ displayEnd: null }, { displayEnd: { gte: startOfToday } }] },
        ],
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    });

    const roomIds = Array.from(new Set(rows.flatMap((row) => row.targetRoomIds)));
    const roomRows = roomIds.length
      ? await db.pokerRoom.findMany({
          where: { id: { in: roomIds }, status: "active" },
          select: {
            id: true,
            name: true,
            countryId: true,
            country: { select: { name: true } },
          },
        })
      : [];
    const roomsById = new Map(roomRows.map((room) => [room.id, room]));

    const items = rows.map((row) => {
      const targetRooms = row.targetRoomIds
        .map((roomId) => roomsById.get(roomId))
        .filter((room): room is NonNullable<typeof room> => Boolean(room))
        .map((room) => ({
          id: room.id,
          name: room.name,
          countryId: room.countryId,
          countryName: room.country.name,
        }));
      return {
        id: row.id,
        kind: row.kind as "promo" | "ad" | "news" | "feature",
        title: row.title,
        summary: row.summary ?? null,
        body: row.body ?? null,
        imageKey: row.imageUrl ?? null,
        sponsorName: row.sponsor ?? null,
        placement: row.placement,
        displayStart: row.displayStart ? row.displayStart.toISOString().slice(0, 10) : "",
        displayEnd: row.displayEnd ? row.displayEnd.toISOString().slice(0, 10) : "",
        targetAllRooms: row.targetAllRooms,
        requiresPassport: row.requiresPassport,
        requiresFlightTicket: row.requiresFlightTicket,
        targetRoomIds: row.targetRoomIds,
        targetRooms,
        rooms: row.targetAllRooms
          ? "全店舗"
          : targetRooms.map((room) => `${room.name}（${room.countryName}）`).join("、") || "会場未設定",
        sortOrder: row.sortOrder,
        status: "active" as const,
        createdAt: row.createdAt.toISOString(),
      };
    });

    return NextResponse.json(items, {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch (error) {
    return apiErrorResponse("api/content/published", error);
  }
}
