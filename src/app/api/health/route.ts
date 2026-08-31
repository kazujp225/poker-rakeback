import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// ヘルスチェックはキャッシュせず、常に実DBへ最小クエリを投げる。
export const dynamic = "force-dynamic";

/**
 * Render の healthCheckPath 用。SELECT 1 と適用済みマイグレーション名だけを返す軽量ルート。
 * 認証不要（middleware の PUBLIC_PATHS に含める）。
 */
export async function GET() {
  try {
    const rows = await db.$queryRaw<Array<{ migration_name: string }>>`
      SELECT migration_name
      FROM _prisma_migrations
      WHERE finished_at IS NOT NULL
      ORDER BY finished_at DESC
      LIMIT 1
    `;
    return NextResponse.json(
      { status: "ok", migration: rows[0]?.migration_name ?? null },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[api/health]", error);
    return NextResponse.json(
      { status: "error" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
