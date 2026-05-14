"use client"

import { useSession, signOut as nextAuthSignOut } from "next-auth/react"
import { useRouter } from "next/navigation"
import { useCallback } from "react"

type Role = "player" | "admin" | "shop_staff"

type AuthUser = {
  id: string
  email: string
  name: string
  role: Role
  scopeId?: string
}

export function useAuth() {
  const { data: session, status } = useSession()
  const router = useRouter()

  const user: AuthUser | null = session?.user
    ? {
        id: (session.user as AuthUser).id,
        email: session.user.email ?? "",
        name: session.user.name ?? "",
        role: (session.user as AuthUser).role,
        scopeId: (session.user as AuthUser).scopeId,
      }
    : null

  const signOut = useCallback(async () => {
    await nextAuthSignOut({ redirect: false })
    router.push("/login")
  }, [router])

  return {
    user,
    isLoading: status === "loading",
    isAuthenticated: status === "authenticated",
    signOut,
  }
}
