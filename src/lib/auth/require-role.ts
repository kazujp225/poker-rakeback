import { auth, type SessionUser } from "@/lib/auth"

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 401,
  ) {
    super(message)
    this.name = "AuthError"
  }
}

type Role = SessionUser["role"]

export async function requireAuth(): Promise<SessionUser> {
  const session = await auth()
  if (!session?.user) {
    throw new AuthError("ログインが必要です")
  }
  return session.user
}

export async function requireRole(...roles: Role[]): Promise<SessionUser> {
  const user = await requireAuth()
  if (!roles.includes(user.role)) {
    throw new AuthError("この操作の権限がありません", 403)
  }
  return user
}

export async function requireAdmin(): Promise<SessionUser> {
  return requireRole("admin")
}

export async function requireShopStaff(): Promise<SessionUser & { scopeId: string }> {
  const user = await requireRole("shop_staff")
  if (!user.scopeId) {
    throw new AuthError("店舗スコープが設定されていません", 403)
  }
  return user as SessionUser & { scopeId: string }
}

export async function requirePlayer(): Promise<SessionUser> {
  return requireRole("player")
}

export async function requirePlayerOwnership(
  playerId: string,
): Promise<SessionUser> {
  const user = await requirePlayer()
  if (user.id !== playerId) {
    throw new AuthError("他のプレイヤーのデータにはアクセスできません", 403)
  }
  return user
}

export async function requireShopContext(roomId: string): Promise<SessionUser> {
  const user = await requireAuth()
  if (user.role === "admin") return user
  if (user.role === "shop_staff" && user.scopeId === roomId) return user
  throw new AuthError("この店舗へのアクセス権がありません", 403)
}
