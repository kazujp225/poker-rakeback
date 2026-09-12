import { NextResponse } from "next/server";
import { requireShopStaff } from "@/lib/auth/require-role";
import { getRoomFloorStatus } from "@/lib/actions/sessions";
import { apiErrorStatus } from "@/lib/api/error-status";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };

/**
 * 店舗ダッシュボードの30秒ポーリング用。Server Action はクライアントで直列実行され、
 * 実行中のポーリングがスタッフの操作送信を待たせるため、GET で取得する。
 */
export async function GET() {
  try {
    const user = await requireShopStaff();
    const tables = await getRoomFloorStatus(user.scopeId);
    return NextResponse.json({ tables }, { headers: NO_STORE });
  } catch (error) {
    const status = apiErrorStatus(error);
    if (status === 500) console.error("[api/shop/floor-status] failed", error);
    return NextResponse.json(
      { error: "座席状況を取得できませんでした" },
      { status, headers: NO_STORE },
    );
  }
}
