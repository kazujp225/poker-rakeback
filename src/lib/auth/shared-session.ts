import { resolveAuthOrigin, type AuthOriginEnvironment } from "@/lib/auth-origin"

// 同じドメインのサブドメインで動く別アプリ（例: community.poker-banana.com）と
// ログイン状態を共有する設定。どちらの環境変数も未設定なら従来どおり（本体だけの Cookie）。
//
// AUTH_COOKIE_DOMAIN      ログイン Cookie を出すドメイン（例: poker-banana.com）。
//                         AUTH_URL のホストと同じか、その親ドメインに限る。
// SHARED_SESSION_ORIGINS  ログイン状態の確認と、ログイン後の戻り先に使ってよい別アプリの origin
//                         （カンマ区切り。例: https://community.poker-banana.com）。
//                         AUTH_COOKIE_DOMAIN の配下の https に限る。
//
// 共有時は Cookie 名も変える。同じ名前のまま Domain だけ広げると、従来の本体だけの Cookie が
// 残り、ログアウトしても本体ではログインしたままになるため。切り替え時は一度ログインし直しになる。

export const SHARED_SESSION_COOKIE_NAME = "__Secure-authjs.shared-session-token"

const SHARED_SESSION_ERROR = "Shared session domain is not configured correctly"
const HOSTNAME = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/

export type SharedSessionEnvironment = AuthOriginEnvironment & {
  AUTH_COOKIE_DOMAIN?: string
  SHARED_SESSION_ORIGINS?: string
}

function currentEnvironment(): SharedSessionEnvironment {
  return {
    NODE_ENV: process.env.NODE_ENV,
    AUTH_URL: process.env.AUTH_URL,
    NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    AUTH_ALLOWED_ORIGINS: process.env.AUTH_ALLOWED_ORIGINS,
    AUTH_COOKIE_DOMAIN: process.env.AUTH_COOKIE_DOMAIN,
    SHARED_SESSION_ORIGINS: process.env.SHARED_SESSION_ORIGINS,
  }
}

function invalid(): never {
  throw new Error(SHARED_SESSION_ERROR)
}

function isWithin(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`)
}

/** 共有用の Cookie ドメイン。未設定なら null（本体だけの Cookie）。 */
export function resolveSharedCookieDomain(
  environment: SharedSessionEnvironment = currentEnvironment(),
): string | null {
  const raw = environment.AUTH_COOKIE_DOMAIN?.trim()
  if (!raw) return null
  const domain = raw.replace(/^\./, "").toLowerCase()
  if (!HOSTNAME.test(domain)) return invalid()
  const authOrigin = new URL(resolveAuthOrigin(environment))
  // Secure 属性付きの共有 Cookie は https でしか送られない。
  if (authOrigin.protocol !== "https:") return invalid()
  if (!isWithin(authOrigin.hostname.toLowerCase(), domain)) return invalid()
  return domain
}

/** ログイン状態の確認・ログイン後の戻り先として許可する別アプリの origin。 */
export function resolveSharedSessionOrigins(
  environment: SharedSessionEnvironment = currentEnvironment(),
): string[] {
  const raw = environment.SHARED_SESSION_ORIGINS?.trim()
  if (!raw) return []
  const domain = resolveSharedCookieDomain(environment)
  if (!domain) return invalid()
  return raw.split(",").map((value) => {
    const trimmed = value.trim()
    if (!/^https:\/\/[^/?#\\@]+\/?$/i.test(trimmed)) return invalid()
    const url = new URL(trimmed)
    const host = url.hostname.toLowerCase()
    if (url.port || !HOSTNAME.test(host) || !isWithin(host, domain)) return invalid()
    return url.origin
  })
}

/** 許可した別アプリの origin なら true。 */
export function isSharedSessionOrigin(
  origin: string | null | undefined,
  environment: SharedSessionEnvironment = currentEnvironment(),
): boolean {
  if (!origin) return false
  return resolveSharedSessionOrigins(environment).includes(origin)
}

/** ログイン後の戻り先として許可する URL なら正規化して返す。それ以外は null。 */
export function sharedSessionReturnUrl(
  raw: string | null | undefined,
  environment: SharedSessionEnvironment = currentEnvironment(),
): string | null {
  if (!raw || raw.length > 2048 || /[\u0000-\u001f\u007f\\]/.test(raw)) return null
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.username || url.password) return null
  return isSharedSessionOrigin(url.origin, environment) ? url.toString() : null
}
