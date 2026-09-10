import type { JWT } from "next-auth/jwt"
import { db } from "@/lib/db"
import { matchesCredentialVersion } from "./credential-version"

/** Edgeの振り分けだけでは認可せず、Node側の全session取得で現在の認証情報を照合する。 */
export async function isCurrentCredentialSession(token: JWT): Promise<boolean> {
  if (typeof token.id !== "string" || !token.id || typeof token.credentialVersion !== "string") return false
  const id = token.id
  const role = token.role
  if (role !== "admin" && role !== "shop_staff" && role !== "player") return false
  if (role === "shop_staff") {
    const staff = await db.shopStaff.findUnique({ where: { id }, select: { passwordHash: true, status: true, roomId: true, room: { select: { status: true } } } })
    if (!staff || staff.status !== "active" || staff.roomId !== token.scopeId || staff.room.status !== "active") return false
    return matchesCredentialVersion(token.credentialVersion, { id, role, passwordHash: staff.passwordHash })
  }
  const account = role === "admin"
    ? await db.admin.findUnique({ where: { id }, select: { passwordHash: true, status: true } })
    : await db.player.findUnique({ where: { id }, select: { passwordHash: true, status: true } })
  if (!account || account.status !== "active") return false
  return matchesCredentialVersion(token.credentialVersion, { id, role, passwordHash: account.passwordHash })
}
