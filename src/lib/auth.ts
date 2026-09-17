import NextAuth, { type DefaultSession } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { z } from "zod"
import { authConfig } from "@/lib/auth.config"
import { matchesCredentialVersion } from "@/lib/auth/credential-version"
import { readEmailLoginTicket } from "@/lib/auth/email-login-ticket"
import { isCurrentCredentialSession } from "@/lib/auth/live-session"
import {
  authenticatePasswordAttempt,
  LoginBusyError,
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
  /** 同じauth()呼び出し内のjwtコールバックでアカウント状態をDB照合済み。 */
  live?: boolean
  mustChangePassword?: boolean
}

declare module "next-auth" {
  interface Session {
    user: SessionUser & DefaultSession["user"]
  }
  interface User {
    credentialVersion?: string
    role: Role
    scopeId?: string
    isDemo?: boolean
  }
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  callbacks: {
    ...authConfig.callbacks,
    async jwt(params) {
      const token = authConfig.callbacks.jwt(params)
      if (DEMO_AUTH_ENABLED && token.isDemo === true && isLocalDemoIdentity({ id: token.id as string, email: token.email })) return token
      try {
        const live = await isCurrentCredentialSession(token)
        if (!live) return null
        // この呼び出しでDB照合済みであることの印。requireRoleはこれを見て再問い合わせを省く。
        token.live = true
        token.mustChangePassword = live.mustChangePassword
        return token
      } catch {
        // 接続例外に認証情報が含まれる場合もあるため、Auth.jsへは固定メッセージだけ渡す。
        throw new Error("Session account validation failed")
      }
    },
  },
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        // 登録・再設定の成功時にサーバーが発行する短時間のログイン用チケット。
        loginTicket: { label: "EmailLoginTicket", type: "text" },
      },
      async authorize(credentials, request) {
        const rawEmail =
          typeof credentials?.email === "string" ? credentials.email : ""
        const rawPassword =
          typeof credentials?.password === "string" ? credentials.password : ""
        // 外部の古いaccess/refresh tokenからアプリJWTを再発行する経路は許可しない。
        if (credentials && "token" in credentials && credentials.token) return null
        const loginTicket = typeof credentials?.loginTicket === "string" ? credentials.loginTicket : ""
        if (loginTicket) {
          try {
            const claims = readEmailLoginTicket(loginTicket)
            if (!claims) return null
            const { db } = await import("@/lib/db")
            const player = await db.player.findUnique({ where: { id: claims.id } })
            if (!player || player.status !== "active" || isLocalDemoIdentity(player)) return null
            if (!matchesCredentialVersion(claims.credentialVersion, { id: player.id, role: "player", passwordHash: player.passwordHash })) return null
            return {
              id: player.id, email: player.email, name: player.screenName, role: "player" as const,
              credentialVersion: claims.credentialVersion,
            }
          } catch (error) {
            // チケットは含めない。署名検証済みの後に来るのは DB 障害などの想定外だけ。
            console.error("[auth.emailLoginTicket] unexpected error", error)
            return null
          }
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
          // 高負荷時の LoginBusyError は想定内なので記録しない。email/password は出さない。
          if (!(error instanceof LoginBusyError)) {
            console.error("[auth.credentials] unexpected error", error)
          }
          // DB障害時はデモ認証へフォールバックしない（fail closed / 監査 I-02）。
          return null
        }
      },
    }),
  ],
})
