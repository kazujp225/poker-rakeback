import { NextRequest, NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    const user = await requireShopStaff();
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

    const session = await db.session.findUnique({
      where: { id },
      include: {
        player: { select: { screenName: true, realNameAlpha: true } },
        room: { select: { name: true } },
        currentTable: { select: { name: true } },
        events: { orderBy: { occurredAt: "asc" } },
      },
    });

    if (!session || session.roomId !== user.scopeId) {
      return NextResponse.json({ error: "not found" }, { status: 404 });
    }

    return NextResponse.json({
      session: {
        id: session.id, playerId: session.playerId,
        playerName: session.player.screenName,
        roomName: session.room.name,
        status: session.status,
        startedAt: session.startedAt.toISOString(),
        endedAt: session.endedAt?.toISOString() ?? null,
        totalPlayMinutes: session.totalPlayMinutes,
        totalBreakMinutes: session.totalBreakMinutes,
        currentTableName: session.currentTable?.name ?? null,
        currentRateLabel: session.currentRateLabel,
        currentSeatNo: session.currentSeatNo,
      },
      events: session.events.map((e) => ({
        id: e.id, eventType: e.eventType,
        occurredAt: e.occurredAt.toISOString(),
        tableName: null, // would need join
        rateLabel: e.rateLabel, seatNo: e.seatNo,
        note: e.note,
      })),
    });
  } catch { return NextResponse.json({ error: "failed" }, { status: 500 }); }
}
