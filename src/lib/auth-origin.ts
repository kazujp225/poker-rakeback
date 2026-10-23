const LOCAL_AUTH_ORIGIN = "http://localhost:3000"
const AUTH_ORIGIN_ERROR = "Authentication origin is not configured correctly"
const AUTHORITY_CONTROL_CHARACTER = /[\u0000-\u0020\u007f]/

export type AuthOriginEnvironment = {
  NODE_ENV?: string
  AUTH_URL?: string
  NEXTAUTH_URL?: string
  AUTH_ALLOWED_ORIGINS?: string
}

function currentEnvironment(): AuthOriginEnvironment {
  return {
    NODE_ENV: process.env.NODE_ENV,
    AUTH_URL: process.env.AUTH_URL,
    NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    AUTH_ALLOWED_ORIGINS: process.env.AUTH_ALLOWED_ORIGINS,
  }
}

function isLocalEnvironment(environment: AuthOriginEnvironment): boolean {
  return environment.NODE_ENV === "development" || environment.NODE_ENV === "test"
}

function invalidOrigin(): never {
  throw new Error(AUTH_ORIGIN_ERROR)
}

export function resolveAuthOrigin(
  environment: AuthOriginEnvironment = currentEnvironment(),
): string {
  const hasPrimary = environment.AUTH_URL !== undefined
  const configured = hasPrimary
    ? environment.AUTH_URL
    : environment.NEXTAUTH_URL

  if (configured === undefined) {
    if (isLocalEnvironment(environment)) return LOCAL_AUTH_ORIGIN
    return invalidOrigin()
  }
  if (
    !configured.trim() ||
    configured !== configured.trim() ||
    AUTHORITY_CONTROL_CHARACTER.test(configured)
  ) {
    return invalidOrigin()
  }
  if (!/^https?:\/\/[^/?#\\]+\/?$/i.test(configured)) {
    return invalidOrigin()
  }

  let url: URL
  try {
    url = new URL(configured)
  } catch {
    return invalidOrigin()
  }

  const isAllowedProtocol =
    url.protocol === "https:" ||
    (isLocalEnvironment(environment) &&
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(
        url.hostname.toLowerCase(),
      ))

  if (
    !isAllowedProtocol ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    return invalidOrigin()
  }

  return url.origin
}

function normalizeHost(value: string | null, protocol: string): string | null {
  if (
    !value ||
    value.includes(",") ||
    value !== value.trim() ||
    AUTHORITY_CONTROL_CHARACTER.test(value) ||
    !/^[^/?#\\]+$/.test(value)
  ) {
    return null
  }

  try {
    const url = new URL(`${protocol}//${value}`)
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      return null
    }
    return url.host
  } catch {
    return null
  }
}

export function isTrustedAuthRequest(
  headers: Headers,
  environment: AuthOriginEnvironment = currentEnvironment(),
): boolean {
  const origin = resolveAuthOrigin(environment)
  if (origin === LOCAL_AUTH_ORIGIN && isLocalEnvironment(environment)) return true

  const canonical = new URL(origin)
  // Aliases are explicit origins, never wildcard hosts. Keep AUTH_URL canonical
  // for redirects and email links, and validate aliases with the same rules.
  const allowedOrigins = [canonical]
  if (environment.AUTH_ALLOWED_ORIGINS?.trim()) {
    for (const value of environment.AUTH_ALLOWED_ORIGINS.split(",")) {
      const alias = new URL(resolveAuthOrigin({
        ...environment,
        AUTH_URL: value.trim(),
      }))
      if (alias.protocol !== canonical.protocol || alias.hostname.includes("*")) {
        invalidOrigin()
      }
      allowedOrigins.push(alias)
    }
  }
  const loopbackHosts = ["localhost", "127.0.0.1", "[::1]"]
  const localLoopback = isLocalEnvironment(environment) && loopbackHosts.includes(canonical.hostname)
  const matchesAuthority = (authority: string | null) => {
    if (allowedOrigins.some((allowed) => authority === allowed.host)) return true
    if (!localLoopback || !authority) return false
    const candidate = new URL(`${canonical.protocol}//${authority}`)
    return loopbackHosts.includes(candidate.hostname) && candidate.port === canonical.port
  }
  const host = normalizeHost(headers.get("host"), canonical.protocol)
  if (!matchesAuthority(host)) return false

  const forwardedHost = headers.get("x-forwarded-host")
  if (
    forwardedHost !== null &&
    (localLoopback
      ? !matchesAuthority(normalizeHost(forwardedHost, canonical.protocol))
      : normalizeHost(forwardedHost, canonical.protocol) !== host)
  ) {
    return false
  }

  const forwardedProto = headers.get("x-forwarded-proto")
  if (forwardedProto === null) return localLoopback

  const normalizedProto = forwardedProto.toLowerCase()
  if (
    normalizedProto.includes(",") ||
    `${normalizedProto}:` !== canonical.protocol
  ) {
    return false
  }

  return true
}
