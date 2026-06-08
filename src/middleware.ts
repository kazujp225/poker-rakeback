import NextAuth from "next-auth"
import { NextResponse } from "next/server"
import { authConfig } from "@/lib/auth.config"

const PUBLIC_PATHS = ["/", "/login", "/signup", "/promotions", "/estimate", "/estimate-responses", "/api/auth", "/api/content", "/api/diagnose", "/design-selector"]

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

export default auth((req) => {
  const { pathname } = req.nextUrl

  if (isPublic(pathname) || pathname.startsWith("/_next") || pathname.startsWith("/favicon")) {
    return NextResponse.next()
  }

  const session = req.auth
  if (!session?.user) {
    const loginUrl = new URL("/login", req.url)
    loginUrl.searchParams.set("callbackUrl", pathname)
    return NextResponse.redirect(loginUrl)
  }

  const userRole = (session.user as { role?: string }).role as Role | undefined
  for (const [prefix, requiredRole] of Object.entries(ROLE_PREFIX_MAP)) {
    if (pathname.startsWith(prefix)) {
      if (userRole !== requiredRole && userRole !== "admin") {
        return NextResponse.redirect(new URL("/login", req.url))
      }
    }
  }

  return NextResponse.next()
})

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
}
