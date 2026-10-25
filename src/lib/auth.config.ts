import type { NextAuthConfig } from "next-auth"
import type { Role } from "@/lib/types/role"

const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60

import { resolveAuthSecret } from "@/lib/auth/secret"
import { SHARED_SESSION_COOKIE_NAME, resolveSharedCookieDomain } from "@/lib/auth/shared-session"

// サブドメインの別アプリとログインを共有する時だけ、Cookie 名とドメインを変える（shared-session.ts）。
const sharedCookieDomain = resolveSharedCookieDomain()

export const authConfig = {
  providers: [],
  secret: resolveAuthSecret(),
  session: {
    strategy: "jwt",
    maxAge: SESSION_MAX_AGE_SECONDS,
  },
  jwt: {
    maxAge: SESSION_MAX_AGE_SECONDS,
  },
  cookies: {
    sessionToken: {
      ...(sharedCookieDomain ? { name: SHARED_SESSION_COOKIE_NAME } : {}),
      options: {
        maxAge: SESSION_MAX_AGE_SECONDS,
        ...(sharedCookieDomain ? { domain: sharedCookieDomain, secure: true } : {}),
      },
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  callbacks: {
    authorized({ request: { nextUrl } }) {
      if (nextUrl.pathname.startsWith("/api")) {
        return true;
      }
      return true;
    },
    jwt({ token, user }) {
      // liveはこの呼び出しのDB照合でのみ立てる。Cookie由来の値は必ず捨てる。
      delete token.live
      delete token.mustChangePassword
      if (user) {
        token.id = user.id ?? ""
        token.role = (user as { role?: Role }).role
        token.scopeId = (user as { scopeId?: string }).scopeId
        token.credentialVersion = user.credentialVersion
        token.isDemo = (user as { isDemo?: boolean }).isDemo ?? false
      }
      return token
    },
    session({ session, token }) {
      session.user.id = token.id as string
      ;(session.user as { role: Role }).role = token.role as Role
      ;(session.user as { scopeId?: string }).scopeId = token.scopeId as string | undefined
      ;(session.user as { isDemo?: boolean }).isDemo = token.isDemo === true
      ;(session.user as { live?: boolean }).live = token.live === true
      ;(session.user as { mustChangePassword?: boolean }).mustChangePassword = token.mustChangePassword === true
      return session
    },
  },
} satisfies NextAuthConfig
