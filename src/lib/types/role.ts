export type Role = "player" | "admin" | "shop_staff";

// 使い方ガイド(/guide)は運用手順をまとめた内部向け資料のため、
// 管理者アカウントと店舗アカウントだけが閲覧できる。
export const GUIDE_ALLOWED_ROLES: readonly Role[] = ["admin", "shop_staff"];

export function canViewGuide(role: string | undefined): boolean {
  return role !== undefined && GUIDE_ALLOWED_ROLES.includes(role as Role);
}
