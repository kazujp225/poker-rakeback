import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAdmin();
    const { applicationId } = await req.json();
    if (!applicationId) {
      return NextResponse.json({ error: "applicationId is required" }, { status: 400 });
    }

    const app = await db.promoApplication.findUnique({ where: { id: applicationId } });
    if (!app) {
      return NextResponse.json({ error: "申込が見つかりません" }, { status: 404 });
    }

    // Get all active rooms in the target country
    const rooms = await db.pokerRoom.findMany({
      where: { countryId: app.countryId, status: "active" },
    });

    // Update application + create shop approvals + update player stage in transaction
    await db.$transaction([
      db.promoApplication.update({
        where: { id: applicationId },
        data: {
          adminStatus: "approved",
          adminReviewedAt: new Date(),
          adminReviewedByAdminId: user.id,
        },
      }),
      ...rooms.map((room) =>
        db.shopApproval.create({
          data: {
            promoApplicationId: applicationId,
            roomId: room.id,
            shopStatus: "pending",
          },
        })
      ),
      db.player.update({
        where: { id: app.playerId },
        data: { registrationStage: "tier2_approved" },
      }),
    ]);

    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "承認処理に失敗しました";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
