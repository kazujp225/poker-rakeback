import { NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { apiErrorResponse } from "@/lib/api/error-response";
import { APPROVABLE_ENTRY_TYPES } from "@/lib/points/ledger-status";

export async function GET() {
  try {
    const user = await requireShopStaff();
    const rows = await db.pointLedgerEntry.findMany({
      where: {
        status: "pending",
        // 承認画面（getPendingPoints）と同じ種類だけを数える。
        entryType: { in: APPROVABLE_ENTRY_TYPES },
        relatedSession: { roomId: user.scopeId },
      },
      include: {
        player: { select: { screenName: true } },
        relatedSession: { select: { id: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({
      entries: rows.map((e) => ({
        id: e.id, playerId: e.playerId,
        playerName: e.player.screenName,
        entryType: e.entryType,
        pointsDelta: e.pointsDelta,
        status: e.status,
        sessionId: e.relatedSession?.id ?? null,
        createdAt: e.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return apiErrorResponse("api/points/shop-pending", error);
  }
}
