import NextAuth, { type DefaultSession } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { z } from "zod"
import bcrypt from "bcryptjs"
import { authConfig } from "@/lib/auth.config"
import type { Role } from "@/lib/types/role"

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

export type { Role }

export type SessionUser = {
  id: string
  email: string
  name: string
  role: Role
  scopeId?: string // roomId for shop_staff
}

const LOCAL_DEMO_USERS: Record<string, SessionUser> = {
  "taro@example.com": { id: "p-taro", email: "taro@example.com", name: "taro_poker", role: "player" },
  "hanako@example.com": { id: "p-hanako", email: "hanako@example.com", name: "hanako_aces", role: "player" },
  "kenta@example.com": { id: "p-kenta", email: "kenta@example.com", name: "kenta_bluff", role: "player" },
  "newbie@example.com": { id: "p-newbie", email: "newbie@example.com", name: "new_player", role: "player" },
  "admin@example.com": { id: "admin-ichiro", email: "admin@example.com", name: "管理者 一郎", role: "admin" },
  "staff@metrocard.ph": { id: "staff-metro", email: "staff@metrocard.ph", name: "Metro Card Club", role: "shop_staff", scopeId: "room-metro" },
  "staff@solaire.ph": { id: "staff-solaire", email: "staff@solaire.ph", name: "Solaire Poker Room", role: "shop_staff", scopeId: "room-solaire" },
  "staff@rwm.ph": { id: "staff-rwm", email: "staff@rwm.ph", name: "Resorts World Manila", role: "shop_staff", scopeId: "room-rwm" },
}

declare module "next-auth" {
  interface Session {
    user: SessionUser & DefaultSession["user"]
  }
  interface User {
    role: Role
    scopeId?: string
  }
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        try {
          const parsed = loginSchema.safeParse(credentials)
          if (!parsed.success) return null

          const { email, password } = parsed.data
          const normalizedEmail = email.toLowerCase()

          if (process.env.NODE_ENV !== "production" && password === "password123") {
            const demoUser = LOCAL_DEMO_USERS[normalizedEmail]
            if (demoUser) return demoUser
          }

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
          return null
        }
      },
    }),
  ],
})
