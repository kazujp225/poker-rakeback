import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAdmin();
    const { applicationId, reason } = await req.json();
    if (!applicationId) {
      return NextResponse.json({ error: "applicationId is required" }, { status: 400 });
    }

    const rejected = await db.promoApplication.updateMany({
      where: { id: applicationId, adminStatus: "pending" },
      data: {
        adminStatus: "rejected",
        adminReviewedAt: new Date(),
        adminReviewedByAdminId: user.id,
        adminRejectReason: reason || null,
      },
    });
    if (rejected.count !== 1) {
      return NextResponse.json(
        { error: "この申込はすでに処理されています" },
        { status: 409 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: "却下処理に失敗しました" }, { status: 500 });
  }
}
