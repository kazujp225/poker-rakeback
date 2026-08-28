import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { calculatePlayerBalance } from "@/lib/points/balance";
import { toDateOnlyString } from "@/lib/date-only";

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

    const [
      promos,
      sessions,
      ledger,
      availabilities,
      allocations,
      playerCards,
      exchangeRequests,
      pointPurchases,
      balance,
    ] = await Promise.all([
      db.promoApplication.findMany({
        where: { playerId: id },
        include: {
          promotion: { select: { title: true } },
          shopApprovals: true,
        },
        orderBy: { createdAt: "desc" },
      }),
      db.session.findMany({
        where: { playerId: id },
        include: {
          room: { select: { name: true } },
          events: {
            where: { eventType: "end_request" },
            select: { occurredAt: true },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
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
      db.pointExchangeRequest.findMany({
        where: { playerId: id },
        include: {
          menu: { select: { name: true } },
        },
        orderBy: { requestedAt: "desc" },
      }),
      db.pointPurchase.findMany({
        where: { playerId: id },
        include: {
          room: { select: { name: true } },
        },
        orderBy: { purchasedAt: "desc" },
      }),
      calculatePlayerBalance(db, id),
    ]);

    const serialize = (d: Date | null | undefined) => d?.toISOString() ?? null;

    return NextResponse.json({
      player: {
        ...player,
        dateOfBirth: toDateOnlyString(player.dateOfBirth),
        lastActiveAt: serialize(player.lastActiveAt),
        createdAt: player.createdAt.toISOString(),
      },
      balance,
      promos: promos.map((p) => ({
        id: p.id,
        promotionTitle: p.promotion?.title ?? "従来の特典申込",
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
        endRequestAt: s.events[0]?.occurredAt?.toISOString() ?? null,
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
      exchangeRequests: exchangeRequests.map((request) => ({
        id: request.id,
        menuName: request.menu.name,
        pointsUsed: request.pointsUsed,
        status: request.status,
        verificationCode: request.verificationCode,
        requestedAt: request.requestedAt.toISOString(),
        processedAt: serialize(request.processedAt),
        note: request.note,
      })),
      pointPurchases: pointPurchases.map((purchase) => ({
        id: purchase.id,
        roomName: purchase.room.name,
        productName: purchase.productName,
        productCategory: purchase.productCategory,
        pointsUsed: purchase.pointsUsed,
        status: purchase.status,
        purchasedAt: purchase.purchasedAt.toISOString(),
        voidedAt: serialize(purchase.voidedAt),
        voidReason: purchase.voidReason,
      })),
    });
  } catch {
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
