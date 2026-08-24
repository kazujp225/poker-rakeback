import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// 管理画面で公開した内容をプレイヤー画面へ即時反映する
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const rows = await db.contentItem.findMany({
      where: {
        status: "active",
        AND: [
          { OR: [{ displayStart: null }, { displayStart: { lte: today } }] },
          { OR: [{ displayEnd: null }, { displayEnd: { gte: today } }] },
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
        kind: row.kind as "promo" | "ad",
        title: row.title,
        summary: row.summary ?? null,
        body: row.body ?? null,
        imageKey: row.imageUrl ?? null,
        sponsorName: row.sponsor ?? null,
        placement: row.placement as "top_hero" | "sponsor" | "topics" | "event" | "other" | "inline",
        displayStart: row.displayStart ? row.displayStart.toISOString().slice(0, 10) : "",
        displayEnd: row.displayEnd ? row.displayEnd.toISOString().slice(0, 10) : "",
        targetAllRooms: row.targetAllRooms,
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

    return NextResponse.json(items);
  } catch {
    return NextResponse.json([]);
  }
}
