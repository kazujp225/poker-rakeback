import NextAuth, { type DefaultSession } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { z } from "zod"
import { authConfig } from "@/lib/auth.config"
import {
  authenticatePasswordAttempt,
  LoginRateLimitError,
  parseTrustedClientIp,
} from "@/lib/auth/password-attempt"

const loginSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(1),
})

import type { Role } from "@/lib/types/role"
export type { Role }

const LOCAL_DEMO_USERS: Record<
  string,
  { id: string; name: string; role: Role; scopeId?: string }
> = {
  "admin@example.com": {
    id: "admin-ichiro",
    name: "管理者 一郎",
    role: "admin",
  },
  "staff@metrocard.ph": {
    id: "staff-metro",
    name: "Metro Card Club",
    role: "shop_staff",
    scopeId: "room-metro",
  },
  "staff@solaire.ph": {
    id: "staff-solaire",
    name: "Solaire Poker Room",
    role: "shop_staff",
    scopeId: "room-solaire",
  },
  "staff@rwm.ph": {
    id: "staff-rwm",
    name: "Resorts World Manila",
    role: "shop_staff",
    scopeId: "room-rwm",
  },
  "taro@example.com": {
    id: "p-taro",
    name: "taro_poker",
    role: "player",
  },
  "hanako@example.com": {
    id: "p-hanako",
    name: "hanako_aces",
    role: "player",
  },
  "kenta@example.com": {
    id: "p-kenta",
    name: "kenta_bluff",
    role: "player",
  },
  "newbie@example.com": {
    id: "p-newbie",
    name: "new_player",
    role: "player",
  },
}

// デモ認証はパスワードを検証しない。本番で有効になると任意パスワードで管理者に
// なれるため、明示的なオプトイン（非本番 かつ ALLOW_DEMO_AUTH=true）でのみ許可する。
// これがデモ経路の唯一のスイッチ（監査 I-02）。
const DEMO_AUTH_ENABLED =
  process.env.NODE_ENV !== "production" &&
  process.env.ALLOW_DEMO_AUTH === "true"

const LOCAL_DEMO_USER_IDS = new Set(
  Object.values(LOCAL_DEMO_USERS).map((user) => user.id)
)

function normalizeEmail(email: string | null | undefined) {
  return (email || "").trim().toLowerCase()
}

function isLocalDemoIdentity(identity: {
  id?: string | null
  email?: string | null
} | null | undefined) {
  if (!identity) return false
  const email = normalizeEmail(identity.email)
  return Boolean(
    (email && LOCAL_DEMO_USERS[email]) ||
      (identity.id && LOCAL_DEMO_USER_IDS.has(identity.id))
  )
}

function getLocalDemoUser(email: string, _password: string) {
  if (!DEMO_AUTH_ENABLED) return null

  const normEmail = normalizeEmail(email)
  const demo = LOCAL_DEMO_USERS[normEmail]
  if (!demo) return null

  return {
    id: demo.id,
    email: normEmail,
    name: demo.name,
    role: demo.role,
    scopeId: demo.scopeId,
    isDemo: true,
  }
}

export type SessionUser = {
  id: string
  email: string
  name: string
  role: Role
  scopeId?: string // roomId for shop_staff
  isDemo?: boolean
}

declare module "next-auth" {
  interface Session {
    user: SessionUser & DefaultSession["user"]
  }
  interface User {
    role: Role
    scopeId?: string
    isDemo?: boolean
  }
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        // メール認証(Supabase)完了直後のパスワードレス・サインイン用。
        // 検証済みSupabaseアクセストークンを渡すと、メール所有証明としてセッションを発行する。
        token: { label: "VerifiedToken", type: "text" },
      },
      async authorize(credentials, request) {
        const rawEmail =
          typeof credentials?.email === "string" ? credentials.email : ""
        const rawPassword =
          typeof credentials?.password === "string" ? credentials.password : ""
        const verifiedToken =
          typeof credentials?.token === "string" ? credentials.token : ""

        // --- Passwordless sign-in via verified Supabase token ---
        // メール認証完了時に、パスワードを再入力させずそのままログイン状態にするための経路。
        // トークンをSupabaseで検証し、email_confirmed_at があるメールのプレイヤーとして認証する。
        if (verifiedToken) {
          try {
            const { getSupabaseAdmin } = await import("@/lib/supabase-storage")
            const supabase = getSupabaseAdmin()
            const [{ data, error }, { data: verified, error: claimsError }] = await Promise.all([
              supabase.auth.getUser(verifiedToken),
              supabase.auth.getClaims(verifiedToken),
            ])
            const email = data.user?.email?.trim().toLowerCase()
            if (error || !email || !data.user?.email_confirmed_at) return null
            // provider metadataはアカウント連携で変わるため、検証済みJWTの認証方法を確認する。
            const methods = verified?.claims.amr?.map((entry) =>
              typeof entry === "string" ? entry : entry.method,
            )
            if (
              claimsError || verified?.claims.sub !== data.user.id ||
              !Array.isArray(methods) ||
              methods.includes("oauth") ||
              !methods.some((method) =>
                ["otp", "magiclink", "recovery", "email/signup", "password"].includes(method),
              )
            ) return null
            // トークン経路はsynthetic demo認証ではないため、固定デモIDは常に拒否する。
            if (isLocalDemoIdentity({ email })) return null

            const { db } = await import("@/lib/db")
            // 登録はメール認証のcompletePlayerSignupで完了していること。
            const player = await db.player.findUnique({ where: { email } })
            if (!player) return null
            if (isLocalDemoIdentity(player)) return null
            if (player.status === "active") {
              return {
                id: player.id,
                email: player.email,
                name: player.screenName,
                role: "player" as const,
              }
            }
          } catch {
            return null
          }
          return null
        }

        const localDemoUser = getLocalDemoUser(rawEmail, rawPassword)
        if (localDemoUser) return localDemoUser
        // 固定デモメールは、demo gate無効時に通常DB認証へ流さない。
        if (isLocalDemoIdentity({ email: rawEmail })) return null

        try {
          const parsed = loginSchema.safeParse(credentials)
          if (!parsed.success) return null

          // メールは登録時に小文字＋trimで保存される。ログイン入力側も同じ正規化を
          // かけないと、スマホの自動大文字化や末尾スペースで正しいパスワードでも
          // 一致せずログインできなくなる。ここで必ず正規化する。
          const email = parsed.data.email.trim().toLowerCase()
          const { password } = parsed.data
          const ip = parseTrustedClientIp(request)

          const { db } = await import("@/lib/db")
          return await authenticatePasswordAttempt({
            database: db,
            email,
            password,
            ip,
            rejectIdentity: isLocalDemoIdentity,
          })
        } catch (error) {
          if (error instanceof LoginRateLimitError) throw error
          // DB障害時はデモ認証へフォールバックしない（fail closed / 監査 I-02）。
          return null
        }
      },
    }),
  ],
})
