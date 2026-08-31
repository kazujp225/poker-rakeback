import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { AuthError, requireRole } from "@/lib/auth/require-role";

export async function GET() {
  try {
    await requireRole("admin", "shop_staff", "player");
    const rows = await db.country.findMany({ orderBy: { name: "asc" } });
    return NextResponse.json({
      countries: rows.map((c) => ({
        id: c.id, code: c.code, name: c.name, timezone: c.timezone,
        currencyCode: c.currencyCode, status: c.status,
      })),
    });
  } catch (error) {
    if (error instanceof AuthError && (error.statusCode === 401 || error.statusCode === 403)) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: "国一覧の取得に失敗しました" }, { status: 500 });
  }
}
