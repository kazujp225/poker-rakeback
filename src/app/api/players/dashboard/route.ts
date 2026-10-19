import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { apiErrorResponse } from "@/lib/api/error-response";

/** Dashboard totals and recent registrations do not need ledger or session histories. */
export async function GET() {
  try {
    await requireAdmin();
    const where = { status: { not: "deleted" } };
    const [total, rows] = await Promise.all([
      db.player.count({ where }),
      db.player.findMany({
        where,
        take: 5,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          screenName: true,
          realNameAlpha: true,
          registrationStage: true,
          status: true,
          createdAt: true,
        },
      }),
    ]);
    return NextResponse.json({
      total,
      players: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiErrorResponse("players.dashboard", error, "プレイヤー概要の取得に失敗しました");
  }
}
