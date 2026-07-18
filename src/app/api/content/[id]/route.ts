import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// 30秒キャッシュ
export const revalidate = 30;

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const row = await db.contentItem.findFirst({
      where: {
        id,
        status: "active",
        AND: [
          { OR: [{ displayStart: null }, { displayStart: { lte: today } }] },
          { OR: [{ displayEnd: null }, { displayEnd: { gte: today } }] },
        ],
      },
    });
    if (!row) return NextResponse.json(null, { status: 404 });

    return NextResponse.json({
      id: row.id,
      kind: row.kind as "promo" | "ad",
      title: row.title,
      summary: row.summary ?? null,
      body: row.body ?? null,
      imageKey: row.imageUrl ?? null,
      linkUrl: row.linkUrl ?? null,
      sponsorName: row.sponsor ?? null,
      placement: row.placement as "top_hero" | "inline",
      displayStart: row.displayStart ? row.displayStart.toISOString().slice(0, 10) : "",
      displayEnd: row.displayEnd ? row.displayEnd.toISOString().slice(0, 10) : "",
      sortOrder: row.sortOrder,
      status: "active" as const,
      createdAt: row.createdAt.toISOString(),
    });
  } catch {
    return NextResponse.json(null, { status: 500 });
  }
}
