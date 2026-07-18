import { NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function GET() {
  try {
    const user = await requireShopStaff();
    const roomId = user.scopeId;

    const rows = await db.shopApproval.findMany({
      where: { roomId },
      include: {
        promoApplication: {
          include: {
            player: { select: { screenName: true, realNameAlpha: true, email: true } },
            promotion: { select: { title: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const records = rows.map((sa) => ({
      id: sa.id,
      roomId: sa.roomId,
      shopStatus: sa.shopStatus,
      rejectReason: sa.rejectReason,
      createdAt: sa.createdAt.toISOString(),
      application: {
        id: sa.promoApplication.id,
        playerId: sa.promoApplication.playerId,
        promotionId: sa.promoApplication.promotionId,
        promotionTitle: sa.promoApplication.promotion?.title ?? "従来のプロモ申込",
        countryId: sa.promoApplication.countryId,
        visitStartDate: sa.promoApplication.visitStartDate,
        visitEndDate: sa.promoApplication.visitEndDate,
        passportImageKey: sa.promoApplication.passportImageKey,
        flightTicketImageKey: sa.promoApplication.flightTicketImageKey,
        player: sa.promoApplication.player,
      },
    }));

    return NextResponse.json({ records });
  } catch {
    return NextResponse.json({ records: [] });
  }
}
