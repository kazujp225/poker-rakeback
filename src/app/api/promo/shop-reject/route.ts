import { NextRequest, NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const user = await requireShopStaff();
    const { approvalId, reason } = await req.json();
    if (!approvalId) {
      return NextResponse.json({ error: "approvalId is required" }, { status: 400 });
    }

    const sa = await db.shopApproval.findUnique({ where: { id: approvalId } });
    if (!sa || sa.roomId !== user.scopeId) {
      return NextResponse.json({ error: "権限がありません" }, { status: 403 });
    }

    await db.shopApproval.update({
      where: { id: approvalId },
      data: {
        shopStatus: "rejected",
        shopReviewedAt: new Date(),
        shopReviewedByStaffId: user.id,
        rejectReason: reason || null,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "却下処理に失敗しました";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
