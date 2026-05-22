import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function GET() {
  try {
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
  } catch { return NextResponse.json({ rooms: [] }); }
}
