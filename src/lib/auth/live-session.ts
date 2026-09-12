import type { JWT } from "next-auth/jwt"
import { db } from "@/lib/db"
import { matchesCredentialVersion } from "./credential-version"

/** jwtコールバックで確定した事実。requireRoleはこれを信頼して再問い合わせしない。 */
export type LiveAccountFacts = { mustChangePassword: boolean }

/** Edgeの振り分けだけでは認可せず、Node側の全session取得で現在の認証情報を照合する。 */
export async function isCurrentCredentialSession(token: JWT): Promise<LiveAccountFacts | null> {
  if (typeof token.id !== "string" || !token.id || typeof token.credentialVersion !== "string") return null
  const id = token.id
  const role = token.role
  if (role !== "admin" && role !== "shop_staff" && role !== "player") return null
  if (role === "shop_staff") {
    const staff = await db.shopStaff.findUnique({ where: { id }, select: { passwordHash: true, status: true, roomId: true, mustChangePassword: true, room: { select: { status: true } } } })
    if (!staff || staff.status !== "active" || staff.roomId !== token.scopeId || staff.room.status !== "active") return null
    if (!matchesCredentialVersion(token.credentialVersion, { id, role, passwordHash: staff.passwordHash })) return null
    return { mustChangePassword: staff.mustChangePassword }
  }
  const account = role === "admin"
    ? await db.admin.findUnique({ where: { id }, select: { passwordHash: true, status: true } })
    : await db.player.findUnique({ where: { id }, select: { passwordHash: true, status: true } })
  if (!account || account.status !== "active") return null
  if (!matchesCredentialVersion(token.credentialVersion, { id, role, passwordHash: account.passwordHash })) return null
  return { mustChangePassword: false }
}
