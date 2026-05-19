"use server"

import { z } from "zod"
import bcrypt from "bcryptjs"
import { db } from "@/lib/db"
import { signIn } from "@/lib/auth"
import { requireAuth } from "@/lib/auth/require-role"
import {
  zEmail,
  zPassword,
  zAlphaUpper,
  zDateOfBirth,
  zScreenName,
} from "@/lib/validations/common"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ActionResult =
  | { success: true }
  | { success: false; error: string; fieldErrors?: Record<string, string> }

// ---------------------------------------------------------------------------
// Sign Up (Player - Tier1)
// ---------------------------------------------------------------------------

const signUpSchema = z.object({
  email: zEmail,
  password: zPassword,
  realName: zAlphaUpper,
  dateOfBirth: zDateOfBirth,
  screenName: zScreenName,
})

export async function signUpPlayer(formData: FormData): Promise<ActionResult> {
  const raw = {
    email: formData.get("email"),
    password: formData.get("password"),
    realName: formData.get("realName"),
    dateOfBirth: formData.get("dateOfBirth"),
    screenName: formData.get("screenName"),
  }

  const parsed = signUpSchema.safeParse(raw)
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".") || "_root"
      if (!fieldErrors[key]) fieldErrors[key] = issue.message
    }
    return { success: false, error: "入力内容を確認してください", fieldErrors }
  }

  const { email, password, realName, dateOfBirth, screenName } = parsed.data

  const existing = await db.player.findUnique({ where: { email } })
  if (existing) {
    return {
      success: false,
      error: "このメールアドレスは既に登録されています",
      fieldErrors: { email: "このメールアドレスは既に登録されています" },
    }
  }

  const passwordHash = await bcrypt.hash(password, 12)

  await db.player.create({
    data: {
      email,
      passwordHash,
      realNameAlpha: realName,
      dateOfBirth,
      screenName: screenName.trim(),
      status: "active",
      registrationStage: "tier1",
    },
  })

  await signIn("credentials", {
    email,
    password,
    redirect: false,
  })

  return { success: true }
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
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".") || "_root"
      if (!fieldErrors[key]) fieldErrors[key] = issue.message
    }
    return { success: false, error: "入力内容を確認してください", fieldErrors }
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

export async function changeShopStaffPassword(
  staffId: string,
  formData: FormData,
): Promise<ActionResult> {
  const user = await requireAuth()
  const isAdmin = user.role === "admin"
  const isOwnStaff = user.role === "shop_staff" && user.id === staffId
  if (!isAdmin && !isOwnStaff) {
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

  const staff = await db.shopStaff.findUnique({ where: { id: staffId } })
  if (!staff) {
    return { success: false, error: "スタッフが見つかりません" }
  }

  const valid = await bcrypt.compare(parsed.data.currentPassword, staff.passwordHash)
  if (!valid) {
    return { success: false, error: "現在のパスワードが正しくありません" }
  }

  const newHash = await bcrypt.hash(parsed.data.newPassword, 12)

  await db.shopStaff.update({
    where: { id: staffId },
    data: {
      passwordHash: newHash,
      mustChangePassword: false,
    },
  })

  return { success: true }
}
