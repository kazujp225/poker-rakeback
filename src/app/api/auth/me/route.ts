import { NextResponse, type NextRequest } from "next/server"
import { auth } from "@/lib/auth"
import { isSharedSessionOrigin } from "@/lib/auth/shared-session"

// サブドメインの別アプリ向け: 今ログインしている会員を返す。
// 許可した origin（SHARED_SESSION_ORIGINS）からのブラウザ呼び出しだけ Cookie 付きで受ける。
// 別アプリのサーバーから Cookie ヘッダーを付けて呼ぶこともできる（Origin なし）。
// 返すのは会員ID・権限・表示名だけ。メールアドレスなどは返さない。

export const dynamic = "force-dynamic"

function corsHeaders(request: NextRequest): Record<string, string> {
  const headers: Record<string, string> = { "Cache-Control": "no-store, private", Vary: "Origin, Cookie" }
  const origin = request.headers.get("origin")
  if (isSharedSessionOrigin(origin)) {
    headers["Access-Control-Allow-Origin"] = origin!
    headers["Access-Control-Allow-Credentials"] = "true"
  }
  return headers
}

export async function OPTIONS(request: NextRequest) {
  const headers = corsHeaders(request)
  if (!headers["Access-Control-Allow-Origin"]) return new NextResponse(null, { status: 403, headers })
  return new NextResponse(null, {
    status: 204,
    headers: { ...headers, "Access-Control-Allow-Methods": "GET", "Access-Control-Max-Age": "600" },
  })
}

export async function GET(request: NextRequest) {
  const headers = corsHeaders(request)
  const origin = request.headers.get("origin")
  // 許可していない別サイトのブラウザからは、ログイン状態を問い合わせさせない。
  if (origin && !headers["Access-Control-Allow-Origin"] && origin !== request.nextUrl.origin) {
    return NextResponse.json({ error: "origin not allowed" }, { status: 403, headers })
  }
  const session = await auth()
  const user = session?.user as { id?: string; role?: string; name?: string | null } | undefined
  if (!user?.id || !user.role) return NextResponse.json({ authenticated: false }, { headers })
  return NextResponse.json(
    { authenticated: true, user: { id: user.id, role: user.role, name: user.name ?? null } },
    { headers },
  )
}
