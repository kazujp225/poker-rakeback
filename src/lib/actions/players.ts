"use server"

import bcrypt from "bcryptjs"
import { z } from "zod"
import { db } from "@/lib/db"
import { requireAuth } from "@/lib/auth/require-role"
import {
  zAlphaUpper,
  zDateOfBirth,
  zPassword,
} from "@/lib/validations/common"

export async function getMyPlayerProfile() {
  const user = await requireAuth()
  if (user.role !== "player") return null

  return db.player.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      email: true,
      realNameAlpha: true,
      dateOfBirth: true,
      screenName: true,
      phone: true,
      status: true,
      registrationStage: true,
      lastActiveAt: true,
      createdAt: true,
    },
  })
}

const initialRegistrationSchema = z.object({
  realName: zAlphaUpper,
  dateOfBirth: zDateOfBirth,
  password: z.string().optional(),
  phone: z.string().trim().max(32, "電話番号は32文字以内").optional(),
})

type ActionResult =
  | { success: true }
  | { success: false; error: string; fieldErrors?: Record<string, string> }

export async function completeInitialRegistration(formData: FormData): Promise<ActionResult> {
  const user = await requireAuth()
  if (user.role !== "player") {
    return { success: false, error: "この操作の権限がありません" }
  }

  const player = await db.player.findUnique({
    where: { id: user.id },
    select: { realNameAlpha: true, dateOfBirth: true },
  })
  if (!player) {
    return { success: false, error: "プレイヤーが見つかりません" }
  }

  const raw = {
    realName: formData.get("realName"),
    dateOfBirth: formData.get("dateOfBirth"),
    password: formData.get("password"),
    phone: formData.get("phone") || undefined,
  }

  const parsed = initialRegistrationSchema.safeParse(raw)
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".") || "_root"
      if (!fieldErrors[key]) fieldErrors[key] = issue.message
    }
    return { success: false, error: "入力内容を確認してください", fieldErrors }
  }

  const password = parsed.data.password?.trim() ?? ""
  const fieldErrors: Record<string, string> = {}
  const isInitialIncomplete = !player.realNameAlpha || !player.dateOfBirth
  if (isInitialIncomplete || password.length > 0) {
    const passwordResult = zPassword.safeParse(password)
    if (!passwordResult.success) {
      fieldErrors.password = passwordResult.error.issues[0]?.message ?? "パスワードを確認してください"
    }
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { success: false, error: "入力内容を確認してください", fieldErrors }
  }

  const passwordHash = password.length > 0 ? await bcrypt.hash(password, 12) : undefined

  await db.player.update({
    where: { id: user.id },
    data: {
      realNameAlpha: parsed.data.realName,
      dateOfBirth: parsed.data.dateOfBirth,
      phone: parsed.data.phone?.trim() || null,
      ...(passwordHash ? { passwordHash } : {}),
    },
  })

  return { success: true }
}
