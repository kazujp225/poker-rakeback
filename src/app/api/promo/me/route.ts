import { NextResponse } from "next/server";
import { requirePlayer } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function GET() {
  try {
    const user = await requirePlayer();
    const app = await db.promoApplication.findFirst({
      where: {
        playerId: user.id,
        adminStatus: { in: ["pending", "approved"] },
      },
      include: {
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

    if (!app) {
      return NextResponse.json({ application: null });
    }

    return NextResponse.json({
      application: {
        id: app.id,
        countryId: app.countryId,
        visitStartDate: app.visitStartDate,
        visitEndDate: app.visitEndDate,
        adminStatus: app.adminStatus,
        shopApprovals: app.shopApprovals,
      },
    });
  } catch {
    return NextResponse.json({ application: null });
  }
}
