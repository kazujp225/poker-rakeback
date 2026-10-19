import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// 30秒キャッシュ
export const revalidate = 30;

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const row = await db.contentItem.findFirst({
      where: {
        id,
        status: "active",
        AND: [
          { OR: [{ displayStart: null }, { displayStart: { lte: today } }] },
          { OR: [{ displayEnd: null }, { displayEnd: { gte: today } }] },
        ],
      },
    });
    if (!row) return NextResponse.json({ error: "コンテンツが見つかりません" }, { status: 404 });

    const roomRows = row.targetRoomIds.length
      ? await db.pokerRoom.findMany({
          where: { id: { in: row.targetRoomIds }, status: "active" },
          select: {
            id: true,
            name: true,
            countryId: true,
            country: { select: { name: true } },
          },
        })
      : [];
    const roomsById = new Map(roomRows.map((room) => [room.id, room]));
    const targetRooms = row.targetRoomIds
      .map((roomId) => roomsById.get(roomId))
      .filter((room): room is NonNullable<typeof room> => Boolean(room))
      .map((room) => ({
        id: room.id,
        name: room.name,
        countryId: room.countryId,
        countryName: room.country.name,
      }));

    return NextResponse.json({
      id: row.id,
      kind: row.kind as "promo" | "ad",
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
    });
  } catch (error) {
    console.error("[api/content/[id]]", error);
    return NextResponse.json({ error: "コンテンツの取得に失敗しました" }, { status: 500 });
  }
}
