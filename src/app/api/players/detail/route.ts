import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { apiErrorResponse } from "@/lib/api/error-response";
import { calculatePlayerBalance } from "@/lib/points/balance";
import { toDateOnlyString } from "@/lib/time/zoned-date";
import { playerPaymentHistory } from "@/lib/points/player-payment-history";

// 履歴系の1ページあたり件数。続きは「もっと見る」で別リクエストにする。
const PLAYER_DETAIL_PAGE_SIZE = 100;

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
        accountType: true,
        realNameAlpha: true,
        screenName: true,
        dateOfBirth: true,
        onboardingAnswers: true,
        phone: true,
        status: true,
        registrationStage: true,
        lastActiveAt: true,
        createdAt: true,
      },
    });
    if (!player) return NextResponse.json({ error: "not found" }, { status: 404 });

    // 9本を同時発行すると1リクエストで pg.Pool をほぼ使い切る。
    // 3本ずつ3段に分割し、履歴系には件数上限を付ける。
    const [promos, sessions, ledger] = await Promise.all([
      db.promoApplication.findMany({
        where: { playerId: id },
        include: {
          promotion: { select: { title: true } },
          shopApprovals: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PLAYER_DETAIL_PAGE_SIZE,
      }),
      db.session.findMany({
        where: { playerId: id },
        include: {
          room: { select: { name: true, country: { select: { timezone: true } } } },
          currentTable: { select: { name: true } },
          promoApplication: { select: { promotion: { select: { title: true } } } },
          events: {
            where: { eventType: "end_request" },
            select: { occurredAt: true },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PLAYER_DETAIL_PAGE_SIZE,
      }),
      db.pointLedgerEntry.findMany({
        where: { playerId: id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PLAYER_DETAIL_PAGE_SIZE,
      }),
    ]);

    const [availabilities, allocations, playerCards] = await Promise.all([
      db.playerAvailability.findMany({
        where: { playerId: id },
        orderBy: [{ endDate: "desc" }, { id: "desc" }],
        take: PLAYER_DETAIL_PAGE_SIZE,
      }),
      db.unapprovedPointAllocation.findMany({
        where: { playerId: id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PLAYER_DETAIL_PAGE_SIZE,
      }),
      db.playerCard.findMany({
        where: { playerId: id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PLAYER_DETAIL_PAGE_SIZE,
      }),
    ]);

    const [exchangeRequests, pointPurchases, balance] = await Promise.all([
      db.pointExchangeRequest.findMany({
        where: { playerId: id },
        include: {
          menu: { select: { name: true } },
        },
        orderBy: [{ requestedAt: "desc" }, { id: "desc" }],
        take: PLAYER_DETAIL_PAGE_SIZE,
      }),
      db.pointPurchase.findMany({
        where: { playerId: id },
        include: {
          room: { select: { name: true, country: { select: { timezone: true } } } },
        },
        orderBy: [{ purchasedAt: "desc" }, { id: "desc" }],
        take: PLAYER_DETAIL_PAGE_SIZE,
      }),
      calculatePlayerBalance(db, id),
    ]);
    const pointAdjustments = await db.pointLedgerEntry.findMany({
      where: {
        playerId: id,
        createdByActorType: "admin",
        status: { in: ["applied", "approved"] },
        relatedSessionId: null, relatedRuleId: null, relatedExchangeId: null, relatedPurchaseId: null,
        OR: [{ entryType: "grant", pointsDelta: { gt: 0 } }, { entryType: "adjust", pointsDelta: { lt: 0 } }],
      },
      select: { id: true, pointsDelta: true, note: true, effectiveAt: true },
      orderBy: [{ effectiveAt: "desc" }, { id: "desc" }],
      take: PLAYER_DETAIL_PAGE_SIZE,
    });
    // 利用規約への同意履歴。本番DBに表がまだ無いときは空にして、詳細画面自体は出す。
    const termsConsents = await db.termsConsent
      .findMany({
        where: { playerId: id },
        orderBy: { createdAt: "desc" },
        take: PLAYER_DETAIL_PAGE_SIZE,
      })
      .catch((error: unknown) => {
        console.error("[api/players/detail] terms consents", error instanceof Error ? error.message : error);
        return [];
      });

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
        hasPassport: Boolean(p.passportImageKey),
        hasFlightTicket: Boolean(p.flightTicketImageKey),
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
        roomTimezone: s.room.country?.timezone ?? null,
        status: s.status,
        currentRateLabel: s.currentRateLabel,
        currentRateAmountMinor: s.currentRateAmountMinor,
        currentCurrencyCode: s.currentCurrencyCode,
        startedAt: s.startedAt.toISOString(),
        endedAt: serialize(s.endedAt),
        totalPlayMinutes: s.totalPlayMinutes,
        totalBreakMinutes: s.totalBreakMinutes,
        tableName: s.currentTable?.name ?? null,
        seatNo: s.currentSeatNo,
        promoApplicationId: s.promoApplicationId,
        promoTitle: s.promoApplication?.promotion?.title ?? null,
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
      pointPurchases: playerPaymentHistory(pointPurchases, []),
      pointHistory: playerPaymentHistory(pointPurchases, pointAdjustments),
      termsConsents: termsConsents.map((consent) => ({
        id: consent.id,
        termsVersion: consent.termsVersion,
        context: consent.context,
        agreedItems: Array.isArray(consent.agreedItems)
          ? (consent.agreedItems as { key?: unknown; text?: unknown }[]).map((item) => ({
              key: String(item?.key ?? ""),
              text: String(item?.text ?? ""),
            }))
          : [],
        promotionId: consent.promotionId,
        promoApplicationId: consent.promoApplicationId,
        pointPurchaseId: consent.pointPurchaseId,
        conditionsSnapshot: consent.conditionsSnapshot,
        ipAddress: consent.ipAddress,
        createdAt: consent.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return apiErrorResponse("api/players/detail", error, "プレイヤー詳細の取得に失敗しました");
  }
}
