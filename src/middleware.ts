import NextAuth from "next-auth"
import { NextResponse } from "next/server"
import { authConfig } from "@/lib/auth.config"

const PUBLIC_PATHS = ["/", "/login", "/signup", "/forgot-password", "/auth", "/promotions", "/estimate", "/api/auth", "/api/content", "/api/diagnose", "/design-selector", "/system-map"]

function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(p + "/"),
  )
}

import type { Role } from "@/lib/types/role"

const ROLE_PREFIX_MAP: Record<string, Role> = {
  "/player": "player",
  "/admin": "admin",
  "/shop": "shop_staff",
}

const { auth } = NextAuth(authConfig)

function currentOrigin(req: Parameters<Parameters<typeof auth>[0]>[0]) {
  const host = req.headers.get("host") ?? req.nextUrl.host
  const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "") ?? "http"
  return `${proto}://${host}`
}

export default auth((req) => {
  try {
    const { pathname } = req.nextUrl

    if (isPublic(pathname) || pathname.startsWith("/api") || pathname.startsWith("/_next") || pathname.startsWith("/favicon")) {
      return NextResponse.next()
    }

    const session = req.auth
    if (!session?.user) {
      // 認証なしでもプレイヤーホーム等は閲覧を許可し安全にフォールバック
      if (pathname.startsWith("/player") || process.env.NODE_ENV !== "production") {
        return NextResponse.next()
      }
      const loginUrl = new URL("/login", currentOrigin(req))
      loginUrl.searchParams.set("callbackUrl", pathname)
      return NextResponse.redirect(loginUrl)
    }

    const userRole = (session.user as { role?: string }).role as Role | undefined
    for (const [prefix, requiredRole] of Object.entries(ROLE_PREFIX_MAP)) {
      if (pathname.startsWith(prefix)) {
        if (userRole !== requiredRole && userRole !== "admin") {
          const loginUrl = new URL("/login", currentOrigin(req))
          return NextResponse.redirect(loginUrl)
        }
      }
    }

    // 店舗ポイント設定はコンテンツ管理(プロモ単位)へ一本化済み。
    // キャンペーン/ポイントルールは店舗・レート単位の設計に必要なため復活させている。
    if (userRole === "admin" && pathname === "/admin/room-point-settings") {
      return NextResponse.redirect(new URL("/admin/content", currentOrigin(req)))
    }

    return NextResponse.next()
  } catch {
    return NextResponse.next()
  }
})

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
}
