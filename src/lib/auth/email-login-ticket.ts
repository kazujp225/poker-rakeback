import { createHmac, timingSafeEqual } from "node:crypto"
import { z } from "zod"
import { createCredentialVersion } from "./credential-version"
import { resolveAuthSecret } from "./secret"

const TICKET_LIFETIME_MS = 60_000
const claimsSchema = z.object({
  id: z.string().min(1).max(191),
  credentialVersion: z.string().regex(/^[a-f0-9]{64}$/),
  expiresAt: z.number().int().positive(),
}).strict()

function signature(payload: string) {
  return createHmac("sha256", resolveAuthSecret()).update(`email-login-v1.${payload}`).digest()
}

/** 登録・再設定の確定時にだけ発行し、その時点の認証情報と有効期限に結び付ける。 */
export function createEmailLoginTicket(player: { id: string; passwordHash: string }): string {
  const payload = Buffer.from(JSON.stringify({
    id: player.id,
    credentialVersion: createCredentialVersion({ ...player, role: "player" }),
    expiresAt: Date.now() + TICKET_LIFETIME_MS,
  })).toString("base64url")
  return `${payload}.${signature(payload).toString("hex")}`
}

export function readEmailLoginTicket(ticket: string): z.infer<typeof claimsSchema> | null {
  if (ticket.length > 1024) return null
  const [payload, mac, extra] = ticket.split(".")
  if (!payload || !/^[A-Za-z0-9_-]+$/.test(payload) || !mac || !/^[a-f0-9]{64}$/.test(mac) || extra !== undefined) return null
  if (!timingSafeEqual(signature(payload), Buffer.from(mac, "hex"))) return null
  try {
    const parsed = claimsSchema.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")))
    if (!parsed.success || parsed.data.expiresAt <= Date.now()) return null
    return parsed.data
  } catch { return null }
}
