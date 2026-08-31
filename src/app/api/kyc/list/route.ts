import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { apiErrorResponse } from "@/lib/api/error-response";
import { toDateOnlyString } from "@/lib/time/zoned-date";
import { cursorArgs, parsePageParams, slicePage } from "@/lib/api/pagination";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin();
    const { take, cursor } = parsePageParams(request);
    const rows = await db.kycVerification.findMany({
      take: take + 1,
      ...cursorArgs(cursor),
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
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    const { items, nextCursor } = slicePage(rows, take);

    const records = items.map((r) => ({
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

    return NextResponse.json({ records, items: records, nextCursor });
  } catch (error) {
    return apiErrorResponse("api/kyc/list", error);
  }
}
