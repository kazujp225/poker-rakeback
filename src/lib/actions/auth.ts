"use server"

import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { signIn } from "@/lib/auth"
import { createEmailLoginTicket } from "@/lib/auth/email-login-ticket"
import { comparePassword, hashPassword } from "@/lib/auth/native-bcrypt"
import { resolveAuthOrigin } from "@/lib/auth-origin"
import {
  requireAuth,
  requireShopStaffForPasswordChange,
} from "@/lib/auth/require-role"
import { db } from "@/lib/db"
import { AppError, userFacingMessage } from "@/lib/errors"
import { verifiedEmailForAuth } from "@/lib/auth/verified-email"
import { getSupabaseAdmin } from "@/lib/supabase-storage"
import { hasAllKeyItems, keyConsentItems, parseConsentKeys, recordTermsConsent } from "@/lib/terms/consent"
import {
  zEmail,
  zPassword,
  zScreenName,
  zPassportName,
} from "@/lib/validations/common"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ActionResult =
  | { success: true; loginTicket?: string }
  | { success: false; error: string; fieldErrors?: Record<string, string> }

type EmailActionResult =
  | { success: true; data: { email: string } }
  | { success: false; error: string; fieldErrors?: Record<string, string> }

const EMAIL_ATTEMPT_TTL_MS = 30 * 60 * 1000
const EMAIL_ATTEMPT_WINDOW_MS = 15 * 60 * 1000
const EMAIL_ATTEMPT_LIMIT = 3

function fieldErrorsFromZod(error: z.ZodError) {
  const fieldErrors: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_root"
    if (!fieldErrors[key]) fieldErrors[key] = issue.message
  }
  return fieldErrors
}

function getAuthRedirectUrl(path: string, origin: string) {
  return new URL(path, origin).toString()
}

async function reserveEmailAttempt(email: string, purpose: "signup" | "password_reset") {
  return db.$transaction(async (tx) => {
    // 同じメール・目的の計数と予約を直列化する。送信やハッシュ処理中はロックを保持しない。
    const lockKey = `auth-email:${purpose}:${email}`
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`
    const now = new Date()
    const recentAttempts = await tx.authEmailAttempt.count({
      where: { email, purpose, createdAt: { gt: new Date(now.getTime() - EMAIL_ATTEMPT_WINDOW_MS) } },
    })
    if (recentAttempts >= EMAIL_ATTEMPT_LIMIT) {
      throw new AppError("認証メールの送信回数が多すぎます。15分後にもう一度お試しください")
    }
    return tx.authEmailAttempt.create({
      data: { email, purpose, expiresAt: new Date(now.getTime() + EMAIL_ATTEMPT_TTL_MS) },
    })
  }, { isolationLevel: "ReadCommitted" })
}

async function sendAuthEmail(
  email: string,
  purpose: "signup" | "password_reset",
  attemptId: string,
  origin: string,
) {
  const redirectUrl = getAuthRedirectUrl(
    `/auth/email-verified?purpose=${purpose}&attempt=${encodeURIComponent(attemptId)}`,
    origin,
  )
  const { error } = await getSupabaseAdmin().auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: redirectUrl,
      // Existing app players may predate Supabase Auth. Creating the Auth
      // identity here lets them receive a reset link without changing the
      // app-side account until they prove ownership of the mailbox.
      shouldCreateUser: true,
      data: { app: "poker-banana", purpose },
    },
  })
  if (error) throw error
}

async function verifiedEmailFromAccessToken(accessToken: string) {
  const email = await verifiedEmailForAuth(accessToken)
  if (!email) {
    throw new AppError("認証リンクが無効か、有効期限が切れています")
  }
  return email
}

// ---------------------------------------------------------------------------
// Sign Up (Player - Tier1)
// ---------------------------------------------------------------------------

const signUpSchema = z.object({
  email: zEmail,
  screenName: zScreenName,
  password: zPassword,
})

export async function requestPlayerSignupVerification(
  formData: FormData,
): Promise<EmailActionResult> {
  const raw = {
    email: formData.get("email"),
    screenName: formData.get("screenName"),
    password: formData.get("password"),
  }

  const parsed = signUpSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      success: false,
      error: "入力内容を確認してください",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    }
  }

  const email = parsed.data.email.trim().toLowerCase()
  const screenName = parsed.data.screenName.trim()

  try {
    const authOrigin = resolveAuthOrigin()

    // アカウント列挙を防ぐため、レート制限を先に通してから既存判定を行い、
    // 既存アドレスでも未登録と同じレスポンスを返す（実在アドレスには
    // 「既に登録済み」メールを送る）。
    const attempt = await reserveEmailAttempt(email, "signup")
    const passwordHash = await hashPassword(parsed.data.password, 12)
    await db.authEmailAttempt.update({ where: { id: attempt.id }, data: { screenName, passwordHash } })
    const existing = await db.player.findUnique({ where: { email } })
    if (existing) {
      // 実在アドレスにはパスワード再設定リンクを送り、レスポンスは未登録時と同一にする。
      try {
        const recovery = await reserveEmailAttempt(email, "password_reset")
        await sendAuthEmail(email, "password_reset", recovery.id, authOrigin)
      } catch (error) {
        console.error("[signup-email] existing account notice", error)
      }
      return { success: true, data: { email } }
    }

    // 送信失敗・タイムアウトも試行として残す。削除すると送信制限を迂回できる。
    await sendAuthEmail(email, "signup", attempt.id, authOrigin)

    return { success: true, data: { email } }
  } catch (error) {
    const message = error instanceof Error ? error.message : ""
    if (error instanceof AppError) return { success: false, error: error.message }
    console.error("[signup-email]", message)
    return {
      success: false,
      error: "認証メールを送信できませんでした。時間をおいてもう一度お試しください",
    }
  }
}

const completeSignupSchema = z.object({
  accessToken: z.string().min(20),
  attemptId: z.string().min(1),
})

export async function completePlayerSignup(
  input: z.infer<typeof completeSignupSchema>,
): Promise<ActionResult> {
  const parsed = completeSignupSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "認証リンクが正しくありません" }

  try {
    const email = await verifiedEmailFromAccessToken(parsed.data.accessToken)
    const loginTicket = await db.$transaction(async (tx) => {
      const attempt = await tx.authEmailAttempt.findFirst({
        where: {
          id: parsed.data.attemptId,
          email,
          purpose: "signup",
          consumedAt: null,
          expiresAt: { gt: new Date() },
        },
      })
      if (!attempt?.screenName || !attempt.passwordHash) {
        throw new AppError("登録用の認証リンクが無効か、有効期限が切れています")
      }

      const consumed = await tx.authEmailAttempt.updateMany({
        where: { id: attempt.id, consumedAt: null },
        data: { consumedAt: new Date() },
      })
      if (consumed.count !== 1) throw new AppError("この認証リンクは使用済みです")

      const existing = await tx.player.findUnique({ where: { email } })
      if (existing) throw new AppError("このメールアドレスは既に登録されています")

      const player = await tx.player.create({
        data: {
          email,
          passwordHash: attempt.passwordHash,
          realNameAlpha: "",
          dateOfBirth: null,
          screenName: attempt.screenName,
          status: "active",
          registrationStage: "tier1",
        },
      })
      return createEmailLoginTicket({ id: player.id, passwordHash: attempt.passwordHash })
    })
    return { success: true, loginTicket }
  } catch (error) {
    console.error("[complete-player-signup]", error)
    return {
      success: false,
      error: userFacingMessage(error, "メール認証に失敗しました"),
    }
  }
}

/**
 * メール確認を挟まずにプレイヤーを作成し、そのままログインできるチケットを返す。
 * ponytail: メールの所有確認をしない。認証メールの送信基盤（SMTP）を用意したら
 * requestPlayerSignupVerification の経路へ戻す。
 */
export async function registerPlayer(formData: FormData): Promise<ActionResult> {
  const parsed = signUpSchema.extend({ realNameAlpha: zPassportName }).safeParse({
    email: formData.get("email"),
    screenName: formData.get("screenName"),
    realNameAlpha: formData.get("realNameAlpha"),
    password: formData.get("password"),
  })
  if (!parsed.success) {
    return {
      success: false,
      error: "入力内容を確認してください",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    }
  }
  // 会員限定特典・Banana Point利用規約の重要事項（6項目）すべてへの同意が必要。
  const consentKeys = parseConsentKeys(formData.get("consents"))
  if (!hasAllKeyItems(consentKeys)) {
    return { success: false, error: "利用規約の重要事項をすべて確認し、同意してください" }
  }

  const email = parsed.data.email.trim().toLowerCase()
  const screenName = parsed.data.screenName.trim()

  try {
    // 同じアドレスへの連続登録はメール送信版と同じ上限（15分に3回）で抑える。
    await reserveEmailAttempt(email, "signup")
    const passwordHash = await hashPassword(parsed.data.password, 12)
    const player = await db.player.create({
      data: {
        email,
        passwordHash,
        accountType: "self",
        realNameAlpha: parsed.data.realNameAlpha,
        dateOfBirth: null,
        screenName,
        status: "active",
        registrationStage: "tier1",
      },
      select: { id: true },
    })
    await recordTermsConsent({ playerId: player.id, context: "signup", items: keyConsentItems() })
    return { success: true, loginTicket: createEmailLoginTicket({ id: player.id, passwordHash }) }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const message = "このメールアドレスは既に登録されています"
      return { success: false, error: message, fieldErrors: { email: message } }
    }
    if (error instanceof AppError) return { success: false, error: error.message }
    console.error("[register-player]", error instanceof Error ? error.message : "")
    return { success: false, error: "登録に失敗しました" }
  }
}

export async function requestPlayerPasswordReset(
  formData: FormData,
): Promise<EmailActionResult> {
  const parsed = zEmail.safeParse(formData.get("email"))
  if (!parsed.success) {
    return {
      success: false,
      error: "メールアドレスを確認してください",
      fieldErrors: { email: parsed.error.issues[0]?.message ?? "メールアドレスを確認してください" },
    }
  }
  const email = parsed.data.trim().toLowerCase()

  try {
    const authOrigin = resolveAuthOrigin()
    // 未登録アドレスも同じ制限を適用し、4回目の応答差で登録有無が漏れることを防ぐ。
    const attempt = await reserveEmailAttempt(email, "password_reset")
    const player = await db.player.findFirst({
      where: { email, status: "active" },
      select: { id: true },
    })
    // 登録有無を外部から判別できないよう、未登録でも同じ成功表示を返す。
    if (!player) return { success: true, data: { email } }

    await sendAuthEmail(email, "password_reset", attempt.id, authOrigin)
    return { success: true, data: { email } }
  } catch (error) {
    const message = error instanceof Error ? error.message : ""
    if (error instanceof AppError) return { success: false, error: error.message }
    console.error("[password-reset-email]", message)
    return {
      success: false,
      error: "再設定メールを送信できませんでした。時間をおいてもう一度お試しください",
    }
  }
}

const resetPlayerPasswordSchema = z
  .object({
    accessToken: z.string().min(20),
    attemptId: z.string().min(1),
    newPassword: zPassword,
    newPasswordConfirmation: z.string().min(1, "確認用パスワードを入力してください"),
  })
  .refine((value) => value.newPassword === value.newPasswordConfirmation, {
    path: ["newPasswordConfirmation"],
    message: "新しいパスワードが一致しません",
  })

export async function resetPlayerPasswordWithEmail(
  input: z.infer<typeof resetPlayerPasswordSchema>,
): Promise<ActionResult> {
  const parsed = resetPlayerPasswordSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "入力内容を確認してください",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    }
  }

  try {
    const email = await verifiedEmailFromAccessToken(parsed.data.accessToken)
    const passwordHash = await hashPassword(parsed.data.newPassword, 12)
    const loginTicket = await db.$transaction(async (tx) => {
      const attempt = await tx.authEmailAttempt.findFirst({
        where: {
          id: parsed.data.attemptId,
          email,
          purpose: "password_reset",
          consumedAt: null,
          expiresAt: { gt: new Date() },
        },
      })
      if (!attempt) throw new AppError("再設定リンクが無効か、有効期限が切れています")

      const player = await tx.player.findFirst({
        where: { email, status: "active" },
        select: { id: true },
      })
      if (!player) throw new AppError("再設定できるプレイヤーが見つかりません")

      const consumed = await tx.authEmailAttempt.updateMany({
        where: { id: attempt.id, consumedAt: null },
        data: { consumedAt: new Date() },
      })
      if (consumed.count !== 1) throw new AppError("この再設定リンクは使用済みです")
      await tx.player.update({
        where: { id: player.id },
        data: { passwordHash },
      })
      return createEmailLoginTicket({ id: player.id, passwordHash })
    })
    return { success: true, loginTicket }
  } catch (error) {
    console.error("[reset-player-password]", error)
    return {
      success: false,
      error: userFacingMessage(error, "パスワードを再設定できませんでした"),
    }
  }
}

// ---------------------------------------------------------------------------
// Login (all roles - unified)
// ---------------------------------------------------------------------------

const loginSchema = z.object({
  email: zEmail,
  password: z.string().min(1, "パスワードを入力してください"),
})

export async function login(formData: FormData): Promise<ActionResult> {
  const raw = {
    email: formData.get("email"),
    password: formData.get("password"),
  }

  const parsed = loginSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      success: false,
      error: "入力内容を確認してください",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    }
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirect: false,
    })
    return { success: true }
  } catch (error) {
    // 認証失敗（AuthError）は想定内。DB障害などだけを残す（資格情報は含めない）。
    // Auth.js の AuthError は type を持つ（next-auth の直接 import はテスト環境で解決できない）。
    const isAuthJsError = error instanceof Error && "type" in error
    if (!isAuthJsError) console.error("[auth.login] unexpected signIn error", error)
    return {
      success: false,
      error: "メールアドレスまたはパスワードが正しくありません",
    }
  }
}

// ---------------------------------------------------------------------------
// Change Password (shop_staff initial password change)
// ---------------------------------------------------------------------------

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: zPassword,
})

export async function getShopStaffPasswordState(): Promise<{
  mustChangePassword: boolean
}> {
  const user = await requireShopStaffForPasswordChange()
  return { mustChangePassword: user.mustChangePassword }
}

export async function changeShopStaffPassword(
  staffId: string,
  formData: FormData,
): Promise<ActionResult> {
  const user = await requireShopStaffForPasswordChange()
  if (user.id !== staffId) {
    return { success: false, error: "この操作の権限がありません" }
  }

  const raw = {
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
  }

  const parsed = changePasswordSchema.safeParse(raw)
  if (!parsed.success) {
    return { success: false, error: "入力内容を確認してください" }
  }

  const staff = await db.shopStaff.findFirst({
    where: {
      id: user.id,
      roomId: user.scopeId,
      status: "active",
      room: { is: { status: "active" } },
    },
    select: { passwordHash: true },
  })
  if (!staff) {
    return { success: false, error: "スタッフが見つかりません" }
  }

  const valid = await comparePassword(parsed.data.currentPassword, staff.passwordHash)
  if (!valid) {
    return { success: false, error: "現在のパスワードが正しくありません" }
  }

  const reusingCurrentPassword = await comparePassword(
    parsed.data.newPassword,
    staff.passwordHash,
  )
  if (reusingCurrentPassword) {
    return { success: false, error: "現在とは異なるパスワードを設定してください" }
  }

  const newHash = await hashPassword(parsed.data.newPassword, 12)

  const updated = await db.shopStaff.updateMany({
    where: {
      id: user.id,
      roomId: user.scopeId,
      status: "active",
      room: { is: { status: "active" } },
      passwordHash: staff.passwordHash,
    },
    data: {
      passwordHash: newHash,
      mustChangePassword: false,
    },
  })
  if (updated.count !== 1) {
    return { success: false, error: "スタッフが見つかりません" }
  }

  return { success: true }
}

// ---------------------------------------------------------------------------
// Change Password (player - current password verification required)
// ---------------------------------------------------------------------------

const changePlayerPasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "現在のパスワードを入力してください"),
    newPassword: zPassword,
    newPasswordConfirmation: z.string().min(1, "確認用パスワードを入力してください"),
  })
  .refine((value) => value.newPassword === value.newPasswordConfirmation, {
    path: ["newPasswordConfirmation"],
    message: "新しいパスワードが一致しません",
  })

export async function changePlayerPassword(formData: FormData): Promise<ActionResult> {
  const user = await requireAuth()
  if (user.role !== "player") {
    return { success: false, error: "この操作の権限がありません" }
  }

  const parsed = changePlayerPasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
    newPasswordConfirmation: formData.get("newPasswordConfirmation"),
  })
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".") || "_root"
      if (!fieldErrors[key]) fieldErrors[key] = issue.message
    }
    return { success: false, error: "入力内容を確認してください", fieldErrors }
  }

  const player = await db.player.findFirst({
    where: { id: user.id, status: "active" },
    select: { passwordHash: true },
  })
  if (!player || !player.passwordHash) {
    // 代行型（パスワード未設定）はパスワード変更の対象外。
    return { success: false, error: "プレイヤーが見つかりません" }
  }

  const currentPasswordValid = await comparePassword(
    parsed.data.currentPassword,
    player.passwordHash,
  )
  if (!currentPasswordValid) {
    return {
      success: false,
      error: "現在のパスワードが正しくありません",
      fieldErrors: { currentPassword: "現在のパスワードが正しくありません" },
    }
  }

  const reusingCurrentPassword = await comparePassword(
    parsed.data.newPassword,
    player.passwordHash,
  )
  if (reusingCurrentPassword) {
    return {
      success: false,
      error: "現在とは異なるパスワードを設定してください",
      fieldErrors: { newPassword: "現在とは異なるパスワードを設定してください" },
    }
  }

  const passwordHash = await hashPassword(parsed.data.newPassword, 12)
  const updated = await db.player.updateMany({
    where: { id: user.id, status: "active", passwordHash: player.passwordHash },
    data: { passwordHash },
  })
  if (updated.count !== 1) {
    return { success: false, error: "アカウント情報が変更されています。再ログインしてからお試しください" }
  }

  return { success: true }
}
