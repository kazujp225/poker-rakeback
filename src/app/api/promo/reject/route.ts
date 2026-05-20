import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAdmin();
    const { applicationId, reason } = await req.json();
    if (!applicationId) {
      return NextResponse.json({ error: "applicationId is required" }, { status: 400 });
    }

    await db.promoApplication.update({
      where: { id: applicationId },
      data: {
        adminStatus: "rejected",
        adminReviewedAt: new Date(),
        adminReviewedByAdminId: user.id,
        adminRejectReason: reason || null,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "却下処理に失敗しました";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
