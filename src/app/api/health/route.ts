import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// ヘルスチェックはキャッシュせず、常に実DBへ最小クエリを投げる。
export const dynamic = "force-dynamic";

/**
 * Render の healthCheckPath 用。適用済みmigrationと固定認証protocol・検証済みrevisionを返す。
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
    await db.$queryRaw`SELECT "pending" FROM "login_attempts" LIMIT 0`;
    const commit = process.env.RENDER_GIT_COMMIT;
    const revision = commit && commit.length === 40 && /^[a-f0-9]{40}$/i.test(commit) ? commit.toLowerCase() : null;
    return NextResponse.json(
      {
        status: "ok",
        migration: rows[0]?.migration_name ?? null,
        authProtocol: "pending-aware-serial-v1",
        revision,
      },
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
