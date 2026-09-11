"use client"

import { useSession, signOut as nextAuthSignOut } from "next-auth/react"
import { useRouter } from "next/navigation"
import { useCallback } from "react"
import { toast } from "@/components/ui/toaster"
import { useMockStore } from "@/lib/mock-store/provider"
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
  const { resetAll } = useMockStore()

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
    resetAll()
    try {
      await nextAuthSignOut({ redirect: false })
    } catch {
      toast("サーバー側のログアウトを確認できませんでした。再試行するか、ブラウザを閉じてください。", "danger")
      return false
    }
    // A second refresh can race with this navigation and leave the old URL active.
    router.replace("/")
    return true
  }, [resetAll, router])

  return {
    user,
    isLoading: status === "loading",
    isAuthenticated: status === "authenticated",
    signOut,
  }
}
