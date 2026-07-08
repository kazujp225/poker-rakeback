import type { NextAuthConfig } from "next-auth"
import type { Role } from "@/lib/types/role"

export const authConfig = {
  providers: [],
  secret:
    process.env.AUTH_SECRET ??
    process.env.NEXTAUTH_SECRET ??
    (process.env.NODE_ENV === "production" ? undefined : "local-development-auth-secret"),
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id ?? ""
        token.role = (user as { role?: Role }).role
        token.scopeId = (user as { scopeId?: string }).scopeId
      }
      return token
    },
    session({ session, token }) {
      session.user.id = token.id as string
      ;(session.user as { role: Role }).role = token.role as Role
      ;(session.user as { scopeId?: string }).scopeId = token.scopeId as string | undefined
      return session
    },
  },
} satisfies NextAuthConfig
