import { createHmac, timingSafeEqual } from "node:crypto"
import { resolveAuthSecret } from "./secret"
import type { Role } from "@/lib/types/role"

// passwordHash は管理者作成の代行型プレイヤーで null になり得る。
// その場合は下の各関数がログイン不可（照合失敗）として扱う。
type CredentialIdentity = { id: string; role: Role; passwordHash: string | null }

/** パスワードハッシュ自体をJWTやクライアントのsessionへ渡さない。 */
export function createCredentialVersion(identity: CredentialIdentity): string {
  if (!identity.passwordHash) throw new Error("Account credentials are missing")
  return createHmac("sha256", resolveAuthSecret())
    .update(JSON.stringify(["session-credentials-v1", identity.role, identity.id, identity.passwordHash]))
    .digest("hex")
}

export function matchesCredentialVersion(version: unknown, identity: CredentialIdentity): boolean {
  if (typeof version !== "string" || !/^[a-f0-9]{64}$/.test(version) || !identity.passwordHash) return false
  return timingSafeEqual(Buffer.from(version, "hex"), Buffer.from(createCredentialVersion(identity), "hex"))
}
