import path from "node:path"

export const ROLES = ["player", "shop", "admin"] as const
export type Role = (typeof ROLES)[number]

export const HOME: Record<Role, string> = {
  player: "/player/home",
  shop: "/shop/dashboard",
  admin: "/admin/dashboard",
}

export function credentials(role: Role): { email: string; password: string } {
  const prefix = `RELEASE_${role.toUpperCase()}`
  const email = process.env[`${prefix}_EMAIL`]
  const password = process.env[`${prefix}_PASSWORD`]
  if (!email) throw new Error(`Missing environment variable ${prefix}_EMAIL`)
  if (!password) throw new Error(`Missing environment variable ${prefix}_PASSWORD`)
  return { email, password }
}

export function authStatePath(role: Role): string {
  return path.resolve(__dirname, ".auth", `${role}.json`)
}
