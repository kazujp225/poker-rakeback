import type { NextAuthConfig } from "next-auth"
import type { Role } from "@/lib/types/role"

const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60

export const authConfig = {
  trustHost: true,
  providers: [],
  secret:
    process.env.AUTH_SECRET ??
    process.env.NEXTAUTH_SECRET ??
    "poker-banana-secret-key-fallback-2026-production",
  session: {
    strategy: "jwt",
    maxAge: SESSION_MAX_AGE_SECONDS,
  },
  jwt: {
    maxAge: SESSION_MAX_AGE_SECONDS,
  },
  cookies: {
    sessionToken: {
      options: {
        maxAge: SESSION_MAX_AGE_SECONDS,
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
      if (user) {
        token.id = user.id ?? ""
        token.role = (user as { role?: Role }).role
        token.scopeId = (user as { scopeId?: string }).scopeId
        token.isDemo = (user as { isDemo?: boolean }).isDemo ?? false
      }
      return token
    },
    session({ session, token }) {
      session.user.id = token.id as string
      ;(session.user as { role: Role }).role = token.role as Role
      ;(session.user as { scopeId?: string }).scopeId = token.scopeId as string | undefined
      ;(session.user as { isDemo?: boolean }).isDemo = token.isDemo === true
      return session
    },
  },
} satisfies NextAuthConfig
