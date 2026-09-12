import { NextResponse } from "next/server";
import { requirePlayer } from "@/lib/auth/require-role";
import { getActiveSession } from "@/lib/actions/sessions";
import { apiErrorStatus } from "@/lib/api/error-status";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };

/**
 * プレイヤーフレームの30秒ポーリング用。Server Action はクライアントで直列実行され、
 * 実行中のポーリングがユーザー操作の送信を待たせるため、GET で取得する。
 */
export async function GET() {
  try {
    const user = await requirePlayer();
    const session = await getActiveSession(user.id);
    return NextResponse.json({ session }, { headers: NO_STORE });
  } catch (error) {
    const status = apiErrorStatus(error);
    if (status === 500) console.error("[api/player/active-session] failed", error);
    return NextResponse.json(
      { error: "稼働状況を取得できませんでした" },
      { status, headers: NO_STORE },
    );
  }
}
