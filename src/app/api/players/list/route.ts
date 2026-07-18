import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function GET() {
  try {
    await requireAdmin();
    const rows = await db.player.findMany({
      select: {
        id: true,
        email: true,
        realNameAlpha: true,
        screenName: true,
        status: true,
        registrationStage: true,
        lastActiveAt: true,
        createdAt: true,
        playerCards: {
          select: { room: { select: { name: true } } },
        },
        sessions: {
          select: {
            startedAt: true,
            endedAt: true,
            room: { select: { name: true } },
          },
        },
        ledger: {
          where: { status: { in: ["approved", "applied"] } },
          select: { pointsDelta: true },
        },
        allocations: {
          where: { status: "active" },
          select: { remainingPoints: true },
        },
        _count: {
          select: {
            exchangeRequests: true,
            promoApplications: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      players: rows.map((p) => ({
        id: p.id,
        email: p.email,
        realNameAlpha: p.realNameAlpha,
        screenName: p.screenName,
        status: p.status,
        registrationStage: p.registrationStage,
        usedStores: [
          ...new Set([
            ...p.playerCards.map((card) => card.room.name),
            ...p.sessions.map((session) => session.room.name),
          ]),
        ],
        balance: Math.max(
          0,
          p.ledger.reduce((sum, entry) => sum + entry.pointsDelta, 0) +
            p.allocations.reduce(
              (sum, allocation) => sum + allocation.remainingPoints,
              0,
            ),
        ),
        exchangeHistoryCount: p._count.exchangeRequests,
        promoHistoryCount: p._count.promoApplications,
        lastActiveAt:
          p.lastActiveAt?.toISOString() ??
          p.sessions
            .map((session) => session.endedAt ?? session.startedAt)
            .sort((a, b) => b.getTime() - a.getTime())[0]
            ?.toISOString() ??
          null,
        createdAt: p.createdAt.toISOString(),
      })),
    });
  } catch {
    return NextResponse.json({ players: [] });
  }
}
