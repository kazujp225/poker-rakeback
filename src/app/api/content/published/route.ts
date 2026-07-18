import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// 管理画面で公開した内容をプレイヤー画面へ即時反映する
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const rows = await db.contentItem.findMany({
      where: {
        status: "active",
        AND: [
          { OR: [{ displayStart: null }, { displayStart: { lte: today } }] },
          { OR: [{ displayEnd: null }, { displayEnd: { gte: today } }] },
        ],
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    });

    const items = rows.map((row) => ({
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
    }));

    return NextResponse.json(items);
  } catch {
    return NextResponse.json([]);
  }
}
