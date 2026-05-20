import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAdmin();
    const { kycId } = await req.json();
    if (!kycId) {
      return NextResponse.json({ error: "kycId is required" }, { status: 400 });
    }

    await db.kycVerification.update({
      where: { id: kycId },
      data: {
        status: "approved",
        reviewedAt: new Date(),
        reviewedByAdminId: user.id,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "承認処理に失敗しました";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
