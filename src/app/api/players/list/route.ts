import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { calculateAvailableBalance } from "@/lib/points/balance-calculation";
import { dashboardApiErrorStatus } from "@/lib/admin/dashboard-data";

export async function GET() {
  try {
    await requireAdmin();
    const now = new Date();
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
            totalPlayMinutes: true,
            room: { select: { name: true } },
          },
        },
        ledger: {
          where: {
            status: { in: ["approved", "applied"] },
            effectiveAt: { lte: now },
          },
          orderBy: [
            { effectiveAt: "asc" },
            { createdAt: "asc" },
            { id: "asc" },
          ],
          select: {
            id: true,
            entryType: true,
            pointsDelta: true,
            effectiveAt: true,
            expiresAt: true,
            createdAt: true,
          },
        },
        _count: {
          select: {
            exchangeRequests: true,
            pointPurchases: true,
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
        balance: calculateAvailableBalance(p.ledger, now),
        exchangeHistoryCount:
          p._count.exchangeRequests + p._count.pointPurchases,
        promoHistoryCount: p._count.promoApplications,
        cumulativePlayMinutes: p.sessions.reduce(
          (total, session) => total + (session.totalPlayMinutes ?? 0),
          0,
        ),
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
  } catch (error) {
    return NextResponse.json(
      { error: "プレイヤー一覧の取得に失敗しました" },
      { status: dashboardApiErrorStatus(error) },
    );
  }
}
