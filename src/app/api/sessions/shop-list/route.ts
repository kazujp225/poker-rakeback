import { NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { apiErrorResponse } from "@/lib/api/error-response";

export async function GET() {
  try {
    const user = await requireShopStaff();
    const rows = await db.session.findMany({
      where: { roomId: user.scopeId },
      include: {
        player: { select: { screenName: true, realNameAlpha: true } },
        currentTable: { select: { name: true } },
        events: {
          where: { eventType: "end_request" },
          select: { occurredAt: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return NextResponse.json({
      sessions: rows.map((s) => ({
        id: s.id, playerId: s.playerId,
        playerName: s.player.screenName,
        playerRealName: s.player.realNameAlpha,
        status: s.status,
        startedAt: s.startedAt.toISOString(),
        endedAt: s.endedAt?.toISOString() ?? null,
        totalPlayMinutes: s.totalPlayMinutes,
        totalBreakMinutes: s.totalBreakMinutes,
        currentTableName: s.currentTable?.name ?? null,
        currentRateLabel: s.currentRateLabel,
        currentSeatNo: s.currentSeatNo,
        endRequestAt: s.events[0]?.occurredAt?.toISOString() ?? null,
      })),
    });
  } catch (error) {
    return apiErrorResponse("api/sessions/shop-list", error);
  }
}
