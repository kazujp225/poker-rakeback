"use client"

import { useSession, signOut as nextAuthSignOut } from "next-auth/react"
import { useRouter } from "next/navigation"
import { useCallback } from "react"
import type { Role } from "@/lib/types/role"

type AuthUser = {
  id: string
  email: string
  name: string
  role: Role
  scopeId?: string
  isDemo?: boolean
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
        isDemo: (session.user as AuthUser).isDemo,
      }
    : null

  const signOut = useCallback(async () => {
    await nextAuthSignOut({ redirect: false })
    router.replace("/")
    router.refresh()
  }, [router])

  return {
    user,
    isLoading: status === "loading",
    isAuthenticated: status === "authenticated",
    signOut,
  }
}
