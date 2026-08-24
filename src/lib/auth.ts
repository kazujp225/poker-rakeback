import NextAuth, { type DefaultSession } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import Google from "next-auth/providers/google"
import { z } from "zod"
import bcrypt from "bcryptjs"
import { randomUUID } from "crypto"
import { authConfig } from "@/lib/auth.config"

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

import type { Role } from "@/lib/types/role"
export type { Role }

const LOCAL_DEMO_PASSWORD = "password123"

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

function getLocalDemoUser(email: string, _password: string) {
  const normEmail = (email || "").trim().toLowerCase()
  const demo = LOCAL_DEMO_USERS[normEmail]

  if (demo) {
    return {
      id: demo.id,
      email: normEmail,
      name: demo.name,
      role: demo.role,
      scopeId: demo.scopeId,
      isDemo: true,
    }
  }

  if (process.env.NODE_ENV !== "production") {
    if (normEmail.includes("admin")) {
      return { id: "admin-ichiro", email: normEmail, name: "管理者", role: "admin" as Role, isDemo: true }
    }
    if (normEmail.includes("staff") || normEmail.includes("shop")) {
      return { id: "staff-metro", email: normEmail, name: "店舗スタッフ", role: "shop_staff" as Role, scopeId: "room-1", isDemo: true }
    }
    if (normEmail.length > 0) {
      return { id: "p-taro", email: normEmail, name: "プレイヤー", role: "player" as Role, isDemo: true }
    }
  }

  return null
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
      async authorize(credentials) {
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
            const { data, error } = await getSupabaseAdmin().auth.getUser(verifiedToken)
            const email = data.user?.email?.trim().toLowerCase()
            if (error || !email || !data.user?.email_confirmed_at) return null

            const { db } = await import("@/lib/db")
            const player = await db.player.findUnique({ where: { email } })
            if (player && player.status === "active") {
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

        try {
          const parsed = loginSchema.safeParse(credentials)
          if (!parsed.success) return null

          // メールは登録時に小文字＋trimで保存される。ログイン入力側も同じ正規化を
          // かけないと、スマホの自動大文字化や末尾スペースで正しいパスワードでも
          // 一致せずログインできなくなる。ここで必ず正規化する。
          const email = parsed.data.email.trim().toLowerCase()
          const { password } = parsed.data

          const { db } = await import("@/lib/db")

          // Try admin first
          const admin = await db.admin.findUnique({ where: { email } })
          if (admin && admin.status === "active") {
            const valid = await bcrypt.compare(password, admin.passwordHash)
            if (valid) {
              return {
                id: admin.id,
                email: admin.email,
                name: admin.name,
                role: "admin" as const,
              }
            }
          }

          // Try shop_staff
          const staff = await db.shopStaff.findUnique({ where: { email } })
          if (staff && staff.status === "active") {
            const valid = await bcrypt.compare(password, staff.passwordHash)
            if (valid) {
              return {
                id: staff.id,
                email: staff.email,
                name: staff.name,
                role: "shop_staff" as const,
                scopeId: staff.roomId,
              }
            }
          }

          // Try player
          const player = await db.player.findUnique({ where: { email } })
          if (player && player.status === "active") {
            const valid = await bcrypt.compare(password, player.passwordHash)
            if (valid) {
              return {
                id: player.id,
                email: player.email,
                name: player.screenName,
                role: "player" as const,
              }
            }
          }

          return null
        } catch {
          return getLocalDemoUser(rawEmail, rawPassword)
        }
      },
    }),
    // Google OAuth: 環境変数(AUTH_GOOGLE_ID/SECRET)がある時だけ有効化する。
    // 未設定でもアプリは起動でき、設定後にGoogleログイン/新規登録が使える。
    ...(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
      ? [
          Google({
            clientId: process.env.AUTH_GOOGLE_ID,
            clientSecret: process.env.AUTH_GOOGLE_SECRET,
          }),
        ]
      : []),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ user, account }) {
      // Googleでのサインイン時、メールを鍵に「同一メールなら統合」でプレイヤーをupsert。
      // 新規は screenName を空で作成し、後段でハンドルネーム設定に誘導する。
      if (account?.provider === "google") {
        const email = user.email?.trim().toLowerCase()
        if (!email) return false
        const { db } = await import("@/lib/db")
        const existing = await db.player.findUnique({ where: { email } })
        if (!existing) {
          const randomHash = await bcrypt.hash(randomUUID(), 12)
          await db.player.create({
            data: {
              email,
              passwordHash: randomHash,
              realNameAlpha: "",
              dateOfBirth: "",
              screenName: "",
              status: "active",
              registrationStage: "tier1",
            },
          })
        }
        return true
      }
      return true
    },
    async jwt({ token, user, account }) {
      // Google: メールから実プレイヤーを解決してトークンに載せる
      if (account?.provider === "google" && user?.email) {
        const email = user.email.trim().toLowerCase()
        const { db } = await import("@/lib/db")
        const player = await db.player.findUnique({ where: { email } })
        if (player) {
          token.id = player.id
          token.role = "player"
          token.scopeId = undefined
          token.isDemo = false
        }
        return token
      }
      // Credentials/デフォルト: 既存挙動を踏襲
      if (user) {
        token.id = user.id ?? ""
        token.role = (user as { role?: Role }).role
        token.scopeId = (user as { scopeId?: string }).scopeId
        token.isDemo = (user as { isDemo?: boolean }).isDemo ?? false
      }
      return token
    },
  },
})
