import { NextResponse, type NextRequest } from "next/server"
import { auth } from "@/lib/auth"
import { resolveAuthOrigin } from "@/lib/auth-origin"
import { sharedSessionReturnUrl } from "@/lib/auth/shared-session"

// サブドメインの別アプリの「ログイン」ボタンの行き先。
//   https://<本体>/api/auth/return?to=<別アプリのURL>
// ログイン済みなら to へ戻す。未ログインなら本体のログイン画面へ送り、ログイン後にここへ戻す。
// to は SHARED_SESSION_ORIGINS の origin に限る（それ以外は本体のトップへ）。

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  const origin = resolveAuthOrigin()
  const to = sharedSessionReturnUrl(request.nextUrl.searchParams.get("to"))
  const headers = { "Cache-Control": "no-store, private" }
  if (!to) return NextResponse.redirect(new URL("/", origin), { status: 303, headers })

  const session = await auth()
  if (session?.user) return NextResponse.redirect(to, { status: 303, headers })

  const login = new URL("/login", origin)
  login.searchParams.set("callbackUrl", `/api/auth/return?to=${encodeURIComponent(to)}`)
  return NextResponse.redirect(login, { status: 303, headers })
}
