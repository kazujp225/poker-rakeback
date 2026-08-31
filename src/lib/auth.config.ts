import type { NextAuthConfig } from "next-auth"
import type { Role } from "@/lib/types/role"

const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60

// JWT 署名鍵。ハードコードの fallback を持たせると、環境変数の設定ミス1つで
// 公開値の鍵に落ち、管理者JWTを偽造されうる（監査 I-03）。ビルド時であっても
// プレースホルダへ落とさない（それ自体がハードコード秘密になり、NEXT_PHASE の
// 誤設定で実行時に混入しうるため）。未設定なら常に起動を失敗させる。
// ビルド環境でも AUTH_SECRET を必ず与えること（CI は使い捨てのダミー値でよい）。
function resolveAuthSecret(): string {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET
  if (secret?.trim()) return secret
  throw new Error(
    "AUTH_SECRET (または NEXTAUTH_SECRET) が設定されていません。`openssl rand -base64 32` で生成して設定してください。",
  )
}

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
