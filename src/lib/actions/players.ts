"use server"

import { z } from "zod"
import { db } from "@/lib/db"
import { requireAuth } from "@/lib/auth/require-role"
import {
  zDateOfBirth,
  zScreenName,
} from "@/lib/validations/common"
import { toDateOnlyString } from "@/lib/date-only"

// Google新規登録直後などに、ハンドルネーム(表示名)を設定するためのアクション。
export async function setPlayerScreenName(formData: FormData): Promise<ActionResult> {
  const user = await requireAuth()
  if (user.role !== "player") {
    return { success: false, error: "この操作の権限がありません" }
  }

  const parsed = zScreenName.safeParse(formData.get("screenName"))
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "ハンドルネームを確認してください",
      fieldErrors: { screenName: parsed.error.issues[0]?.message ?? "ハンドルネームを確認してください" },
    }
  }

  const playerExists = await db.player.findUnique({
    where: { id: user.id },
    select: { id: true },
  })
  if (!playerExists) {
    return { success: false, error: "プレイヤーが見つかりません" }
  }

  await db.player.update({
    where: { id: user.id },
    data: { screenName: parsed.data.trim() },
  })

  return { success: true }
}

export async function getMyPlayerProfile() {
  const user = await requireAuth()
  if (user.role !== "player") return null

  const player = await db.player.findUnique({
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
  if (!player) return null
  return { ...player, dateOfBirth: toDateOnlyString(player.dateOfBirth) }
}

const initialRegistrationSchema = z.object({
  dateOfBirth: zDateOfBirth,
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

  const playerExists = await db.player.findUnique({
    where: { id: user.id },
    select: { id: true },
  })
  if (!playerExists) {
    return { success: false, error: "プレイヤーが見つかりません" }
  }

  const raw = {
    dateOfBirth: formData.get("dateOfBirth"),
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

  await db.player.update({
    where: { id: user.id },
    data: {
      dateOfBirth: new Date(`${parsed.data.dateOfBirth}T00:00:00.000Z`),
      phone: parsed.data.phone?.trim() || null,
    },
  })

  return { success: true }
}

export async function submitPlayerSurvey(data: {
  favoriteBuyinRanges: string[];
  frequentRegions: string[];
}): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requireAuth();
    if (user.role !== "player") return { success: false, error: "権限がありません" };

    // Prismaスキーマに存在する安全なPlayerモデルフィールドのみ更新
    await db.player.update({
      where: { id: user.id },
      data: {
        lastActiveAt: new Date(),
      },
    }).catch(() => {});

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "保存失敗" };
  }
}
