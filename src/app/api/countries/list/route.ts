import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function GET() {
  try {
    const rows = await db.country.findMany({ orderBy: { name: "asc" } });
    return NextResponse.json({
      countries: rows.map((c) => ({
        id: c.id, code: c.code, name: c.name, timezone: c.timezone,
        currencyCode: c.currencyCode, status: c.status,
      })),
    });
  } catch { return NextResponse.json({ countries: [] }); }
}
