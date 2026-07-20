import { NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { createPromoDocumentUrlMap } from "@/lib/promo/document-urls";

export async function GET() {
  try {
    const user = await requireShopStaff();
    const roomId = user.scopeId;

    const room = await db.pokerRoom.findFirst({
      where: { id: roomId, status: "active" },
      select: { countryId: true },
    });
    if (!room) {
      return NextResponse.json({ records: [] });
    }

    const rows = await db.promoApplication.findMany({
      where: {
        adminStatus: "approved",
        OR: [
          { promotion: { is: { targetAllRooms: true } } },
          { promotion: { is: { targetRoomIds: { has: roomId } } } },
          {
            countryId: room.countryId,
            promotion: {
              is: { targetAllRooms: false, targetRoomIds: { isEmpty: true } },
            },
          },
          { promotionId: null, countryId: room.countryId },
        ],
      },
      include: {
        player: {
          select: {
            id: true,
            screenName: true,
            realNameAlpha: true,
            email: true,
            phone: true,
            dateOfBirth: true,
            registrationStage: true,
            status: true,
            lastActiveAt: true,
            createdAt: true,
          },
        },
        promotion: {
          select: {
            title: true,
            targetAllRooms: true,
            targetRoomIds: true,
          },
        },
      },
      orderBy: { adminReviewedAt: "desc" },
    });

    const targetRoomIds = Array.from(
      new Set(rows.flatMap((app) => app.promotion?.targetRoomIds ?? [])),
    );
    const countryIds = Array.from(new Set(rows.map((app) => app.countryId)));
    const [targetRooms, countries, documentUrls] = await Promise.all([
      targetRoomIds.length
        ? db.pokerRoom.findMany({
          where: { id: { in: targetRoomIds } },
          select: { id: true, name: true, country: { select: { name: true } } },
        })
        : Promise.resolve([]),
      countryIds.length
        ? db.country.findMany({
            where: { id: { in: countryIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
      createPromoDocumentUrlMap(
        rows.flatMap((app) => [app.passportImageKey, app.flightTicketImageKey]),
      ),
    ]);
    const roomNames = new Map(
      targetRooms.map((targetRoom) => [
        targetRoom.id,
        `${targetRoom.name}（${targetRoom.country.name}）`,
      ]),
    );
    const countryNames = new Map(countries.map((country) => [country.id, country.name]));

    const records = rows.map((app) => ({
      id: app.id,
      approvedAt: (app.adminReviewedAt ?? app.updatedAt).toISOString(),
      application: {
        id: app.id,
        playerId: app.playerId,
        promotionId: app.promotionId,
        promotionTitle: app.promotion?.title ?? "従来のプロモ申込",
        venue: app.promotion?.targetAllRooms
          ? "全店舗"
          : app.promotion?.targetRoomIds
              .map((targetRoomId) => roomNames.get(targetRoomId) ?? targetRoomId)
              .join("、") || "従来の対象地域",
        countryId: app.countryId,
        countryName: countryNames.get(app.countryId) ?? app.countryId,
        visitStartDate: app.visitStartDate,
        visitEndDate: app.visitEndDate,
        createdAt: app.createdAt.toISOString(),
        passportImageUrl:
          documentUrls.get(app.passportImageKey) ??
          `/api/promo/document?applicationId=${encodeURIComponent(app.id)}&type=passport`,
        flightTicketImageUrl:
          documentUrls.get(app.flightTicketImageKey) ??
          `/api/promo/document?applicationId=${encodeURIComponent(app.id)}&type=flight`,
        player: app.player,
      },
    }));

    return NextResponse.json({ records });
  } catch {
    return NextResponse.json({ records: [] });
  }
}
