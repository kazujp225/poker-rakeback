import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { toDateOnlyString } from "@/lib/date-only";

export async function GET() {
  try {
    await requireAdmin();
    const rows = await db.kycVerification.findMany({
      include: {
        player: {
          select: {
            screenName: true,
            realNameAlpha: true,
            email: true,
            dateOfBirth: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const records = rows.map((r) => ({
      id: r.id,
      playerId: r.playerId,
      passportImageKey: r.passportImageKey,
      selfieImageKey: r.selfieImageKey,
      status: r.status,
      reviewedAt: r.reviewedAt?.toISOString() ?? null,
      reviewedByAdminId: r.reviewedByAdminId,
      rejectReason: r.rejectReason,
      createdAt: r.createdAt.toISOString(),
      player: { ...r.player, dateOfBirth: toDateOnlyString(r.player.dateOfBirth) },
    }));

    return NextResponse.json({ records });
  } catch {
    return NextResponse.json({ records: [] });
  }
}
