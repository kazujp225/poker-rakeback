import { getSupabaseAdmin } from "@/lib/supabase-storage"

/** 登録・再設定・サインインで同じメール所有証明を要求する。 */
export async function verifiedEmailForAuth(accessToken: string): Promise<string | null> {
  const supabase = getSupabaseAdmin()
  const [{ data, error }, { data: verified, error: claimsError }] = await Promise.all([
    supabase.auth.getUser(accessToken),
    supabase.auth.getClaims(accessToken),
  ])
  const email = data.user?.email?.trim().toLowerCase()
  if (error || !email || !data.user?.id || !data.user.email_confirmed_at) return null
  const amr = verified?.claims.amr
  if (claimsError || verified?.claims.sub !== data.user.id || !Array.isArray(amr)) return null
  // アカウント連携で変わるmetadataではなく、検証済みJWTの認証方法を使う。
  const methods = amr.map(entry => typeof entry === "string" ? entry : entry?.method)
  if (methods.includes("oauth") || !methods.some(method =>
    ["otp", "magiclink", "recovery", "email/signup", "password"].includes(method),
  )) return null
  return email
}
