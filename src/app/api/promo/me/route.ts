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

    const applications = apps.map((app) => ({
      id: app.id,
      promotionId: app.promotionId,
      promotionTitle: app.promotion?.title ?? "プロモーション申込",
      promotionSummary: app.promotion?.summary ?? null,
      promotionImageUrl: app.promotion?.imageUrl ?? null,
      promotionDisplayEnd: app.promotion?.displayEnd?.toISOString().slice(0, 10) ?? null,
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
