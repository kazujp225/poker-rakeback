import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { createPromoDocumentUrlMap } from "@/lib/promo/document-urls";

export async function GET() {
  try {
    await requireAdmin();
    const rows = await db.promoApplication.findMany({
      include: {
        player: { select: { screenName: true, realNameAlpha: true, email: true } },
        promotion: {
          select: {
            title: true,
            targetAllRooms: true,
            targetRoomIds: true,
          },
        },
        shopApprovals: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const targetRoomIds = Array.from(
      new Set(rows.flatMap((row) => row.promotion?.targetRoomIds ?? [])),
    );
    const [targetRooms, documentUrls] = await Promise.all([
      targetRoomIds.length
        ? db.pokerRoom.findMany({
            where: { id: { in: targetRoomIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
      createPromoDocumentUrlMap(
        rows.flatMap((row) => [row.passportImageKey, row.flightTicketImageKey]),
      ),
    ]);
    const targetRoomNames = new Map(targetRooms.map((room) => [room.id, room.name]));

    const records = rows.map((r) => ({
      id: r.id,
      playerId: r.playerId,
      promotionId: r.promotionId,
      promotionTitle: r.promotion?.title ?? "従来のプロモ申込",
      promotionVenue: r.promotion?.targetAllRooms
        ? "全店舗"
        : r.promotion?.targetRoomIds
            .map((roomId) => targetRoomNames.get(roomId) ?? roomId)
            .join("、") || "会場未設定",
      countryId: r.countryId,
      passportImageKey: r.passportImageKey,
      flightTicketImageKey: r.flightTicketImageKey,
      passportImageUrl:
        documentUrls.get(r.passportImageKey) ??
        `/api/promo/document?applicationId=${encodeURIComponent(r.id)}&type=passport`,
      flightTicketImageUrl:
        documentUrls.get(r.flightTicketImageKey) ??
        `/api/promo/document?applicationId=${encodeURIComponent(r.id)}&type=flight`,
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
