import { NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export async function GET() {
  try {
    const user = await requireShopStaff();
    const rows = await db.pokerTable.findMany({
      where: { roomId: user.scopeId },
      orderBy: { sortOrder: "asc" },
    });
    return NextResponse.json({
      tables: rows.map((t) => ({
        id: t.id, name: t.name, seatCount: t.seatCount,
        sortOrder: t.sortOrder, status: t.status,
      })),
    });
  } catch { return NextResponse.json({ tables: [] }); }
}
