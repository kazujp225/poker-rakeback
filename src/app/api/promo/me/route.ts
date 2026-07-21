import { NextRequest, NextResponse } from "next/server";
import { requirePlayer } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await requirePlayer();
    const promotionId = req.nextUrl.searchParams.get("promotionId");
    const apps = await db.promoApplication.findMany({
      where: {
        playerId: user.id,
        ...(promotionId ? { promotionId } : {}),
        adminStatus: { in: ["pending", "approved"] },
      },
      include: {
        promotion: {
          select: {
            id: true,
            title: true,
            summary: true,
            imageUrl: true,
            displayEnd: true,
            targetAllRooms: true,
            targetRoomIds: true,
          },
        },
        shopApprovals: {
          select: {
            id: true,
            roomId: true,
            shopStatus: true,
            rejectReason: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const targetRoomIds = Array.from(
      new Set(apps.flatMap((app) => app.promotion?.targetRoomIds ?? [])),
    );
    const targetRooms = targetRoomIds.length
      ? await db.pokerRoom.findMany({
          where: { id: { in: targetRoomIds } },
          select: { id: true, name: true, country: { select: { name: true } } },
        })
      : [];
    const roomNames = new Map(
      targetRooms.map((room) => [room.id, `${room.name}（${room.country.name}）`]),
    );

    const applications = apps.map((app) => ({
      id: app.id,
      promotionId: app.promotionId,
      promotionTitle: app.promotion?.title ?? "プロモーション申込",
      promotionSummary: app.promotion?.summary ?? null,
      promotionImageUrl: app.promotion?.imageUrl ?? null,
      promotionDisplayEnd: app.promotion?.displayEnd?.toISOString().slice(0, 10) ?? null,
      promotionVenue: app.promotion?.targetAllRooms
        ? "全店舗"
        : app.promotion?.targetRoomIds
            .map((roomId) => roomNames.get(roomId) ?? roomId)
            .join("、") || (app.promotion ? "会場未設定" : null),
      countryId: app.countryId,
      visitStartDate: app.visitStartDate,
      visitEndDate: app.visitEndDate,
      adminStatus: app.adminStatus,
      shopApprovals: app.shopApprovals,
      createdAt: app.createdAt.toISOString(),
    }));

    return NextResponse.json({
      application: applications[0] ?? null,
      applications,
    });
  } catch {
    return NextResponse.json({ application: null, applications: [] });
  }
}
