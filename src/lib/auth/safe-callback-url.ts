const CALLBACK_BASE = "https://callback.invalid"
const ASCII_CONTROL_OR_DEL = /[\u0000-\u001f\u007f]/
const MALFORMED_PERCENT_ESCAPE = /%(?![0-9a-f]{2})/i
const AMBIGUOUS_ENCODED_PATH_BYTE = /%(?:0[0-9a-f]|1[0-9a-f]|2f|5c|7f)/i

export function sanitizeSameOriginPath(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith("/")) return null
  if (raw.includes("\\") || ASCII_CONTROL_OR_DEL.test(raw)) return null
  if (MALFORMED_PERCENT_ESCAPE.test(raw)) return null

  const pathEnd = raw.search(/[?#]/)
  const rawPath = pathEnd === -1 ? raw : raw.slice(0, pathEnd)
  if (AMBIGUOUS_ENCODED_PATH_BYTE.test(rawPath)) return null

  try {
    const url = new URL(raw, CALLBACK_BASE)
    if (url.origin !== CALLBACK_BASE) return null
    const normalized = `${url.pathname}${url.search}${url.hash}`
    if (!normalized.startsWith("/") || normalized.startsWith("//")) return null
    if (new URL(normalized, CALLBACK_BASE).origin !== CALLBACK_BASE) return null
    return normalized
  } catch {
    return null
  }
}

/**
 * 新規登録・初期設定のあとに戻る先。
 * 「会員登録して申し込む」から来たときは next= の特典ページへ戻し、
 * 安全な同一オリジンの相対パスでなければホームへ進める。
 */
export function signupReturnPath(search: string, fallback = "/player/home"): string {
  return sanitizeSameOriginPath(new URLSearchParams(search).get("next")) ?? fallback
}
