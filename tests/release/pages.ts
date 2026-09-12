import type { Role } from "./accounts"

export type Scope = "public" | Role

export const SCOPES: Scope[] = ["public", "player", "shop", "admin"]

export const STATIC_PAGES: Record<Scope, string[]> = {
  public: [
    "/",
    "/login",
    "/signup",
    "/forgot-password",
    "/news",
    "/events",
    "/features",
    "/benefits",
    "/estimate",
    "/onboarding",
    "/onboarding/handle",
    "/terms",
    "/privacy",
    "/design-selector",
    "/system-map",
    "/auth/email-verified",
    "/auth/oauth-complete",
  ],
  player: [
    "/player/home",
    "/player/availability",
    "/player/exchange",
    "/player/pay",
    "/player/points",
    "/player/profile",
    "/player/profile/change-password",
    "/player/profile/registration",
    "/player/session",
    "/player/session/active",
    "/player/session/start",
    "/player/tickets",
  ],
  shop: [
    "/shop/dashboard",
    "/shop/billing",
    "/shop/checkout",
    "/shop/more",
    "/shop/players",
    "/shop/point-approvals",
    "/shop/products",
    "/shop/promo-approvals",
    "/shop/sessions",
    "/shop/tables",
  ],
  admin: [
    "/admin/dashboard",
    "/admin/active-sessions",
    "/admin/admins",
    "/admin/campaigns",
    "/admin/content",
    "/admin/exchange-menus",
    "/admin/exchange-rates",
    "/admin/kyc-verifications",
    "/admin/more",
    "/admin/movements",
    "/admin/players",
    "/admin/point-approvals",
    "/admin/point-exchanges",
    "/admin/point-purchases",
    "/admin/promo-applications",
    "/admin/promotions",
    "/admin/room-point-settings",
    "/admin/rooms",
    "/admin/session-corrections",
    "/admin/shop-staffs",
    "/admin/store-products",
    "/admin/tables",
    "/admin/tournaments",
  ],
}

export type DynamicPage = {
  scope: Scope
  /** リンクを探しに行くページ */
  from: string
  /** 同一オリジンの a[href] (path+search) にマッチさせる */
  pattern: RegExp
  /** 見つかった path を巡回対象 path に変換する */
  derive?: (found: string) => string
}

/** 同じ対象に複数エントリがある場合は「先に見つかった方」だけ巡回される（重複は visited set で除去）。 */
export const DYNAMIC_PAGES: DynamicPage[] = [
  { scope: "public", from: "/news", pattern: /^\/news\/[^/]+$/ },
  { scope: "public", from: "/events", pattern: /^\/events\/[^/]+$/ },
  { scope: "public", from: "/", pattern: /^\/promotions\/[^/]+$/ },
  { scope: "public", from: "/benefits", pattern: /^\/promotions\/[^/]+$/ },
  { scope: "public", from: "/", pattern: /^\/promotions\/[^/]+$/, derive: (f) => `${f}/contact` },
  { scope: "public", from: "/benefits", pattern: /^\/promotions\/[^/]+$/, derive: (f) => `${f}/contact` },
  { scope: "player", from: "/player/home", pattern: /^\/player\/rooms\/[^/]+$/ },
  { scope: "player", from: "/benefits", pattern: /^\/player\/promotions\/[^/]+\/apply$/ },
  { scope: "player", from: "/benefits", pattern: /^\/promotions\/[^/]+$/, derive: (f) => `/player${f}/apply` },
  { scope: "shop", from: "/shop/sessions", pattern: /^\/shop\/sessions\/[^/]+$/ },
  { scope: "admin", from: "/admin/players", pattern: /^\/admin\/players\/[^/]+$/ },
  { scope: "admin", from: "/admin/content", pattern: /^\/admin\/content\/[^/]+\/report$/ },
  { scope: "admin", from: "/admin/content", pattern: /^\/admin\/content\/[^/]+$/, derive: (f) => `${f}/report` },
]
