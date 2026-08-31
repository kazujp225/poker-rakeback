"use server"

import { z } from "zod"
import { signIn } from "@/lib/auth"
import { comparePassword, hashPassword } from "@/lib/auth/native-bcrypt"
import { resolveAuthOrigin } from "@/lib/auth-origin"
import {
  requireAuth,
  requireShopStaffForPasswordChange,
} from "@/lib/auth/require-role"
import { db } from "@/lib/db"
import { getSupabaseAdmin } from "@/lib/supabase-storage"
import {
  zEmail,
  zPassword,
  zScreenName,
} from "@/lib/validations/common"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ActionResult =
  | { success: true }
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

async function assertEmailAttemptRateLimit(email: string, purpose: string) {
  const recentAttempts = await db.authEmailAttempt.count({
    where: {
      email,
      purpose,
      createdAt: { gt: new Date(Date.now() - EMAIL_ATTEMPT_WINDOW_MS) },
    },
  })
  if (recentAttempts >= EMAIL_ATTEMPT_LIMIT) {
    throw new Error("認証メールの送信回数が多すぎます。15分後にもう一度お試しください")
  }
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
  const { data, error } = await getSupabaseAdmin().auth.getUser(accessToken)
  const email = data.user?.email?.trim().toLowerCase()
  if (error || !email || !data.user?.email_confirmed_at) {
    throw new Error("認証リンクが無効か、有効期限が切れています")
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
    await assertEmailAttemptRateLimit(email, "signup")
    const passwordHash = await hashPassword(parsed.data.password, 12)
    const existing = await db.player.findUnique({ where: { email } })
    if (existing) {
      // 実在アドレスにはパスワード再設定リンクを送り、レスポンスは未登録時と同一にする。
      // signup 目的の試行行も必ず作る。作らないと既存アドレスだけレート制限に
      // 到達せず、回数差でアカウントの実在が判別できてしまう。
      await db.authEmailAttempt.create({
        data: {
          email,
          purpose: "signup",
          screenName,
          passwordHash,
          expiresAt: new Date(Date.now() + EMAIL_ATTEMPT_TTL_MS),
        },
      })
      try {
        const recovery = await db.authEmailAttempt.create({
          data: {
            email,
            purpose: "password_reset",
            passwordHash,
            expiresAt: new Date(Date.now() + EMAIL_ATTEMPT_TTL_MS),
          },
        })
        await sendAuthEmail(email, "password_reset", recovery.id, authOrigin)
      } catch (error) {
        console.error("[signup-email] existing account notice", error)
      }
      return { success: true, data: { email } }
    }

    const attempt = await db.authEmailAttempt.create({
      data: {
        email,
        purpose: "signup",
        screenName,
        passwordHash,
        expiresAt: new Date(Date.now() + EMAIL_ATTEMPT_TTL_MS),
      },
    })

    try {
      await sendAuthEmail(email, "signup", attempt.id, authOrigin)
    } catch (error) {
      await db.authEmailAttempt.delete({ where: { id: attempt.id } }).catch(() => undefined)
      throw error
    }

    return { success: true, data: { email } }
  } catch (error) {
    const message = error instanceof Error ? error.message : ""
    if (message.includes("15分後")) return { success: false, error: message }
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
    await db.$transaction(async (tx) => {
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
        throw new Error("登録用の認証リンクが無効か、有効期限が切れています")
      }

      const consumed = await tx.authEmailAttempt.updateMany({
        where: { id: attempt.id, consumedAt: null },
        data: { consumedAt: new Date() },
      })
      if (consumed.count !== 1) throw new Error("この認証リンクは使用済みです")

      const existing = await tx.player.findUnique({ where: { email } })
      if (existing) throw new Error("このメールアドレスは既に登録されています")

      await tx.player.create({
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
    })
    return { success: true }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "メール認証に失敗しました",
    }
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
    const player = await db.player.findFirst({
      where: { email, status: "active" },
      select: { id: true },
    })
    // 登録有無を外部から判別できないよう、未登録でも同じ成功表示を返す。
    if (!player) return { success: true, data: { email } }

    await assertEmailAttemptRateLimit(email, "password_reset")
    const attempt = await db.authEmailAttempt.create({
      data: {
        email,
        purpose: "password_reset",
        expiresAt: new Date(Date.now() + EMAIL_ATTEMPT_TTL_MS),
      },
    })
    try {
      await sendAuthEmail(email, "password_reset", attempt.id, authOrigin)
    } catch (error) {
      await db.authEmailAttempt.delete({ where: { id: attempt.id } }).catch(() => undefined)
      throw error
    }
    return { success: true, data: { email } }
  } catch (error) {
    const message = error instanceof Error ? error.message : ""
    if (message.includes("15分後")) return { success: false, error: message }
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
    await db.$transaction(async (tx) => {
      const attempt = await tx.authEmailAttempt.findFirst({
        where: {
          id: parsed.data.attemptId,
          email,
          purpose: "password_reset",
          consumedAt: null,
          expiresAt: { gt: new Date() },
        },
      })
      if (!attempt) throw new Error("再設定リンクが無効か、有効期限が切れています")

      const player = await tx.player.findFirst({
        where: { email, status: "active" },
        select: { id: true },
      })
      if (!player) throw new Error("再設定できるプレイヤーが見つかりません")

      const consumed = await tx.authEmailAttempt.updateMany({
        where: { id: attempt.id, consumedAt: null },
        data: { consumedAt: new Date() },
      })
      if (consumed.count !== 1) throw new Error("この再設定リンクは使用済みです")
      await tx.player.update({
        where: { id: player.id },
        data: { passwordHash },
      })
    })
    return { success: true }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "パスワードを再設定できませんでした",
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
  } catch {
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
  if (!player) {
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
  await db.player.update({
    where: { id: user.id },
    data: { passwordHash },
  })

  return { success: true }
}
