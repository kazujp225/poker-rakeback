import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { AuthError, requireRole } from "@/lib/auth/require-role";

export async function GET() {
  try {
    await requireRole("admin", "shop_staff", "player");
    const rows = await db.pokerRoom.findMany({
      include: { country: { select: { id: true, name: true, code: true } } },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({
      rooms: rows.map((r) => ({
        id: r.id, name: r.name, address: r.address, status: r.status,
        countryId: r.countryId, countryName: r.country.name,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    if (error instanceof AuthError && (error.statusCode === 401 || error.statusCode === 403)) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: "店舗一覧の取得に失敗しました" }, { status: 500 });
  }
}
