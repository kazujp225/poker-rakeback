import { NextResponse } from "next/server";
import { requirePlayer } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function GET() {
  try {
    const user = await requirePlayer();
    const row = await db.kycVerification.findFirst({
      where: { playerId: user.id },
      orderBy: { createdAt: "desc" },
    });

    if (!row) {
      return NextResponse.json({ kyc: null });
    }

    return NextResponse.json({
      kyc: {
        status: row.status,
        rejectReason: row.rejectReason,
      },
    });
  } catch {
    return NextResponse.json({ kyc: null });
  }
}
