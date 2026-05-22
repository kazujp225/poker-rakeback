import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function GET() {
  try {
    await requireAdmin();
    const rows = await db.pointLedgerEntry.findMany({
      where: { status: { in: ["pending", "approved"] } },
      include: {
        player: { select: { screenName: true, realNameAlpha: true } },
        relatedSession: { select: { roomId: true, room: { select: { name: true } } } },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({
      entries: rows.map((e) => ({
        id: e.id, playerId: e.playerId,
        playerName: e.player.screenName,
        playerRealName: e.player.realNameAlpha,
        entryType: e.entryType,
        pointsDelta: e.pointsDelta,
        balanceAfter: e.balanceAfter,
        status: e.status,
        roomName: e.relatedSession?.room?.name ?? null,
        note: e.note,
        createdAt: e.createdAt.toISOString(),
        approvedAt: e.approvedAt?.toISOString() ?? null,
      })),
    });
  } catch { return NextResponse.json({ entries: [] }); }
}
