import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function GET() {
  try {
    await requireAdmin();
    const rows = await db.promoApplication.findMany({
      include: {
        player: { select: { screenName: true, realNameAlpha: true, email: true } },
        promotion: { select: { title: true } },
        shopApprovals: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const records = rows.map((r) => ({
      id: r.id,
      playerId: r.playerId,
      promotionId: r.promotionId,
      promotionTitle: r.promotion?.title ?? "従来のプロモ申込",
      countryId: r.countryId,
      passportImageKey: r.passportImageKey,
      flightTicketImageKey: r.flightTicketImageKey,
      visitStartDate: r.visitStartDate,
      visitEndDate: r.visitEndDate,
      adminStatus: r.adminStatus,
      adminReviewedAt: r.adminReviewedAt?.toISOString() ?? null,
      adminRejectReason: r.adminRejectReason,
      createdAt: r.createdAt.toISOString(),
      player: r.player,
      shopApprovals: r.shopApprovals.map((sa) => ({
        id: sa.id,
        roomId: sa.roomId,
        shopStatus: sa.shopStatus,
        rejectReason: sa.rejectReason,
        createdAt: sa.createdAt.toISOString(),
      })),
    }));

    return NextResponse.json({ records });
  } catch {
    return NextResponse.json({ records: [] });
  }
}
