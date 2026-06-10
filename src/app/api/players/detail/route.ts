import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    await requireAdmin();
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

    const player = await db.player.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        realNameAlpha: true,
        screenName: true,
        dateOfBirth: true,
        phone: true,
        status: true,
        registrationStage: true,
        lastActiveAt: true,
        createdAt: true,
      },
    });
    if (!player) return NextResponse.json({ error: "not found" }, { status: 404 });

    const [promos, kyc, sessions, ledger, availabilities, allocations, playerCards] = await Promise.all([
      db.promoApplication.findMany({
        where: { playerId: id },
        include: { shopApprovals: true },
        orderBy: { createdAt: "desc" },
      }),
      db.kycVerification.findMany({
        where: { playerId: id },
        orderBy: { createdAt: "desc" },
      }),
      db.session.findMany({
        where: { playerId: id },
        include: { room: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
      }),
      db.pointLedgerEntry.findMany({
        where: { playerId: id },
        orderBy: { createdAt: "desc" },
      }),
      db.playerAvailability.findMany({
        where: { playerId: id },
        orderBy: { endDate: "desc" },
      }),
      db.unapprovedPointAllocation.findMany({
        where: { playerId: id },
        orderBy: { createdAt: "desc" },
      }),
      db.playerCard.findMany({
        where: { playerId: id },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const serialize = (d: Date | null | undefined) => d?.toISOString() ?? null;

    return NextResponse.json({
      player: {
        ...player,
        lastActiveAt: serialize(player.lastActiveAt),
        createdAt: player.createdAt.toISOString(),
      },
      promos: promos.map((p) => ({
        id: p.id,
        countryId: p.countryId,
        visitStartDate: p.visitStartDate,
        visitEndDate: p.visitEndDate,
        adminStatus: p.adminStatus,
        adminRejectReason: p.adminRejectReason,
        createdAt: p.createdAt.toISOString(),
        reviewedAt: serialize(p.adminReviewedAt),
        shopApprovals: p.shopApprovals.map((sa) => ({
          id: sa.id,
          roomId: sa.roomId,
          shopStatus: sa.shopStatus,
        })),
      })),
      kyc: kyc.map((k) => ({
        id: k.id,
        status: k.status,
        createdAt: k.createdAt.toISOString(),
        reviewedAt: serialize(k.reviewedAt),
      })),
      sessions: sessions.map((s) => ({
        id: s.id,
        roomName: s.room.name,
        status: s.status,
        currentRateLabel: s.currentRateLabel,
        currentRateAmountMinor: s.currentRateAmountMinor,
        currentCurrencyCode: s.currentCurrencyCode,
        startedAt: s.startedAt.toISOString(),
        endedAt: serialize(s.endedAt),
        totalPlayMinutes: s.totalPlayMinutes,
        totalBreakMinutes: s.totalBreakMinutes,
      })),
      ledger: ledger.map((e) => ({
        id: e.id,
        entryType: e.entryType,
        pointsDelta: e.pointsDelta,
        balanceAfter: e.balanceAfter,
        status: e.status,
        createdAt: e.createdAt.toISOString(),
      })),
      availabilities: availabilities.map((a) => ({
        id: a.id,
        playerId: a.playerId,
        countryId: a.countryId,
        startDate: a.startDate.toISOString().slice(0, 10),
        endDate: a.endDate.toISOString().slice(0, 10),
        timeSlots: a.timeSlots,
        createdAt: a.createdAt.toISOString(),
        updatedAt: a.updatedAt.toISOString(),
      })),
      allocations: allocations.map((a) => ({
        id: a.id,
        promotionId: a.promotionId,
        totalPoints: a.totalPoints,
        remainingPoints: a.remainingPoints,
        pointsPerHour: a.pointsPerHour,
        requiredHours: a.requiredHours,
        completedHours: a.completedHours,
        status: a.status,
        activatedAt: serialize(a.activatedAt),
        createdAt: a.createdAt.toISOString(),
      })),
      playerCards: playerCards.map((c) => ({
        id: c.id,
        roomId: c.roomId,
        cardNumber: c.cardNumber,
        registeredByActorType: c.registeredByActorType,
        registeredByActorId: c.registeredByActorId,
        createdAt: c.createdAt.toISOString(),
      })),
    });
  } catch {
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
