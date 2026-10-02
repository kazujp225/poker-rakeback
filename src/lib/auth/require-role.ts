import { cache } from "react"
import { auth, type SessionUser } from "@/lib/auth"
import { db } from "@/lib/db"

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
type ShopStaffUser = SessionUser & { scopeId: string }
type PasswordChangeShopStaff = ShopStaffUser & { mustChangePassword: boolean }

/**
 * Server Component描画中はauth()を1リクエストで共有する（layoutとpageが別々にrequireXxxする等）。
 * Reactのリクエストスコープが無い場所（Route Handler・テスト）では素通しで毎回auth()する。
 * 失効検知の粒度は従来どおり「次のリクエスト」のまま。
 */
const getRequestSession = cache(() => auth())

async function getSessionUser(): Promise<SessionUser> {
  const session = await getRequestSession()
  if (!session?.user || typeof session.user.id !== "string" || !session.user.id.trim()) {
    throw new AuthError("ログインが必要です")
  }
  return session.user
}

/**
 * 署名済みJWTだけでなく、現在も操作可能なアカウントであることを確認する。
 * auth()はJWEを復号するたびcallbacks.jwt→isCurrentCredentialSessionでDB照合し、
 * 失効アカウントならsession自体をnullにするため、live=trueならDB再問い合わせは不要。
 */
export async function requireAuth(): Promise<SessionUser> {
  return requireRole("admin", "shop_staff", "player")
}

export async function requireRole(...roles: Role[]): Promise<SessionUser> {
  const user = await getSessionUser()
  if (!roles.includes(user.role)) {
    throw new AuthError("この操作の権限がありません", 403)
  }

  if (user.role === "admin") {
    if (user.live) return user
    const admin = await db.admin.findFirst({
      where: { id: user.id, status: "active" },
      select: { id: true },
    })
    if (!admin) throw new AuthError("管理者アカウントが無効です", 403)
    return user
  }

  if (user.role === "player") {
    if (user.live) return user
    const player = await db.player.findFirst({
      where: { id: user.id, status: "active" },
      select: { id: true },
    })
    if (!player) throw new AuthError("プレイヤーアカウントが無効です", 403)
    return user
  }

  if (user.role === "shop_staff") {
    const staff = await requireLiveShopStaff(user)
    if (staff.mustChangePassword) {
      throw new AuthError("初回パスワード変更が必要です", 403)
    }
    const { mustChangePassword: _mustChangePassword, ...validatedUser } = staff
    return validatedUser
  }

  throw new AuthError("この操作の権限がありません", 403)
}

export async function requireAdmin(): Promise<SessionUser> {
  return requireRole("admin")
}

/** 管理者、または店舗スタッフ。店舗は初回パスワード変更前でも画面には入れる。 */
export async function requireAdminOrShopStaff(): Promise<SessionUser | PasswordChangeShopStaff> {
  const user = await getSessionUser()
  if (user.role === "admin") return requireAdmin()
  if (user.role === "shop_staff") return requireShopStaffForPasswordChange()
  throw new AuthError("この操作の権限がありません", 403)
}

export async function requireShopStaff(): Promise<ShopStaffUser> {
  return requireRole("shop_staff") as Promise<ShopStaffUser>
}

export async function requireShopStaffForPasswordChange(): Promise<PasswordChangeShopStaff> {
  const user = await getSessionUser()
  if (user.role !== "shop_staff") {
    throw new AuthError("この操作の権限がありません", 403)
  }
  return requireLiveShopStaff(user)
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
  const user = await requireRole("admin", "shop_staff")
  if (user.role === "admin") return user
  if (user.role === "shop_staff" && user.scopeId === roomId) return user
  throw new AuthError("この店舗へのアクセス権がありません", 403)
}

async function requireLiveShopStaff(user: SessionUser): Promise<PasswordChangeShopStaff> {
  if (!user.scopeId) {
    throw new AuthError("店舗スコープが設定されていません", 403)
  }

  // auth()のjwtコールバックが同じ呼び出しでstatus/room.status/roomIdを照合済み。
  if (user.live) {
    return { ...user, scopeId: user.scopeId, mustChangePassword: user.mustChangePassword === true }
  }

  const staff = await db.shopStaff.findFirst({
    where: {
      id: user.id,
      roomId: user.scopeId,
      status: "active",
      room: { is: { status: "active" } },
    },
    select: { roomId: true, mustChangePassword: true },
  })
  if (!staff) throw new AuthError("店舗アカウントが無効です", 403)

  return {
    ...user,
    scopeId: staff.roomId,
    mustChangePassword: staff.mustChangePassword,
  }
}
