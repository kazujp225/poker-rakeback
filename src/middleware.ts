import NextAuth from "next-auth"
import { NextResponse } from "next/server"
import { authConfig } from "@/lib/auth.config"
import { isTrustedAuthRequest, resolveAuthOrigin } from "@/lib/auth-origin"

// ニュースサイトとして公開する画面。ログイン不要で閲覧できる。
// /benefits は会員限定特典の一覧で、閲覧は誰でも可能。申し込み時にログインを求める。
// /guide は運用手順をまとめた内部向け資料。公開せず、管理者と店舗アカウントだけに限定する。
// /api/community はコミュニティサイトのサーバーから呼ばれる連携API。ログインCookieではなくAPIキーで認証する。
const PUBLIC_PATHS = ["/", "/login", "/signup", "/forgot-password", "/auth", "/promotions", "/estimate", "/api/auth", "/api/community", "/api/content", "/api/diagnose", "/api/health", "/reference", "/news", "/events", "/features", "/benefits", "/onboarding", "/design-selector", "/system-map", "/terms", "/privacy"]

function isExactOrChild(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(prefix + "/")
}

function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some((path) => isExactOrChild(pathname, path))
}

import { canViewGuide, type Role } from "@/lib/types/role"

const ROLE_PREFIX_MAP: Record<string, Role> = {
  "/player": "player",
  "/admin": "admin",
  "/shop": "shop_staff",
}

/** 店舗スタッフに開いてよい管理者画面。稼働レポートだけ。 */
function isShopPromoReport(pathname: string): boolean {
  return /^\/admin\/content\/[^/]+\/report$/.test(pathname)
}

const { auth } = NextAuth(authConfig)

function trustedRedirectUrl(origin: string, pathname: string): URL {
  const target = new URL(origin)
  target.pathname = pathname
  target.search = ""
  target.hash = ""
  return target
}

const authorizeRequest = auth((req) => {
  const requestUrl = req.nextUrl.clone()
  const pathname = requestUrl.pathname
  let authOrigin: string
  try {
    authOrigin = resolveAuthOrigin()
    if (!isTrustedAuthRequest(req.headers)) {
      return NextResponse.json({ error: "不正なリクエストです" }, { status: 421 })
    }
  } catch {
    return NextResponse.json({ error: "認証設定に問題があります" }, { status: 500 })
  }

  try {
    if (
      isPublic(pathname) ||
      isExactOrChild(pathname, "/_next") ||
      isExactOrChild(pathname, "/favicon")
    ) {
      return NextResponse.next()
    }

    const session = req.auth
    if (!session?.user) {
      if (pathname === "/api" || pathname.startsWith("/api/")) {
        return NextResponse.json({ error: "認証が必要です" }, { status: 401 })
      }
      const loginUrl = trustedRedirectUrl(authOrigin, "/login")
      loginUrl.searchParams.set("callbackUrl", pathname)
      return NextResponse.redirect(loginUrl, { status: 302 })
    }

    const userRole = (session.user as { role?: string }).role as Role | undefined
    for (const [prefix, requiredRole] of Object.entries(ROLE_PREFIX_MAP)) {
      if (pathname === prefix || pathname.startsWith(prefix + "/")) {
        if (userRole !== requiredRole && userRole !== "admin") {
          if (userRole === "shop_staff" && prefix === "/admin" && isShopPromoReport(pathname)) {
            continue
          }
          return NextResponse.redirect(
            trustedRedirectUrl(authOrigin, "/login"),
            { status: 302 },
          )
        }
      }
    }

    // 使い方ガイドは管理者・店舗アカウント専用。
    // それ以外のロール(プレイヤー)はトップページへ戻す。
    if (isExactOrChild(pathname, "/guide") && !canViewGuide(userRole)) {
      return NextResponse.redirect(
        trustedRedirectUrl(authOrigin, "/"),
        { status: 302 },
      )
    }

    // 店舗ポイント設定はコンテンツ管理(プロモ単位)へ一本化済み。
    // キャンペーン/ポイントルールは店舗・レート単位の設計に必要なため復活させている。
    // リダイレクト先は監査対応の trustedRedirectUrl を通す。
    if (userRole === "admin" && pathname === "/admin/room-point-settings") {
      return NextResponse.redirect(
        trustedRedirectUrl(authOrigin, "/admin/content"),
        { status: 302 },
      )
    }

    return NextResponse.next()
  } catch {
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "認証処理に失敗しました" }, { status: 500 })
    }
    return NextResponse.redirect(
      trustedRedirectUrl(authOrigin, "/login"),
      { status: 302 },
    )
  }
})

export default async function middleware(
  ...args: Parameters<typeof authorizeRequest>
) {
  const response = await authorizeRequest(...args)
  // Auth.jsのmiddlewareラッパーは認証確認だけでもJWTを再発行する。
  // ログアウト前の遅い画面/API応答がCookieを復活させないよう、ここでは読み取りのみ。
  // ログイン・更新・ログアウトのCookieは /api/auth のRoute Handlerが管理する。
  response?.headers.delete("set-cookie")
  return response
}

export const config = {
  matcher: [
    "/((?!api/(?:content/upload|kyc/upload|promo/submit)$|_next/(?:static|image)(?:/|$)|favicon\\.ico$|icon\\.png$|reference(?:/|$)|(?:images|promo|antscr|monkey)/.*\\.(?:svg|png|jpg|jpeg|gif|webp)$|download\\.jpg$).*)",
  ],
}
