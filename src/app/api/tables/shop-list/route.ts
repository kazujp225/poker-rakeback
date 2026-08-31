import { NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import { apiErrorResponse } from "@/lib/api/error-response";
import { MAX_PAGE_SIZE } from "@/lib/api/pagination";

export async function GET() {
  try {
    const user = await requireShopStaff();
    const rows = await db.pokerTable.findMany({
      where: { roomId: user.scopeId },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      take: MAX_PAGE_SIZE,
    });
    return NextResponse.json({
      tables: rows.map((t) => ({
        id: t.id, name: t.name, seatCount: t.seatCount,
        sortOrder: t.sortOrder, status: t.status,
      })),
    });
  } catch (error) {
    return apiErrorResponse("api/tables/shop-list", error);
  }
}
