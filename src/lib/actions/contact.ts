"use server"

import { actionErrorMessage } from "@/lib/errors"
import { db } from "@/lib/db"
import { z } from "zod"
import type { ActionResult } from "./types"
import { requireAuth } from "@/lib/auth/require-role"

const contactSchema = z.object({
  name: z.string().min(1, "お名前を入力してください").max(80),
  email: z.string().email("正しいメールアドレスを入力してください"),
  message: z.string().min(10, "10文字以上入力してください").max(2000),
  subject: z.string().max(120).optional(),
  promotionId: z.string().optional(),
  promotionTitle: z.string().optional(),
})

export type ContactInput = z.infer<typeof contactSchema>

const CONTACT_WINDOW_MS = 15 * 60 * 1000
const CONTACT_LIMIT = 10

export async function submitContact(
  input: ContactInput,
): Promise<ActionResult<{ id: string }>> {
  const parsed = contactSchema.safeParse(input)
  if (!parsed.success) {
    const first = parsed.error.errors[0]
    return { success: false, error: first?.message ?? "入力内容を確認してください" }
  }

  const d = parsed.data

  // 完全公開のため、メール単位でレート制限をかけて無制限書き込みを防ぐ。
  const recent = await db.contactInquiry.count({
    where: {
      email: d.email,
      createdAt: { gt: new Date(Date.now() - CONTACT_WINDOW_MS) },
    },
  })
  if (recent >= CONTACT_LIMIT) {
    return {
      success: false,
      error: "お問い合わせの送信回数が多すぎます。15分後にもう一度お試しください",
    }
  }

  try {
    const inquiry = await db.contactInquiry.create({
      data: {
        name: d.name,
        email: d.email,
        message: d.message,
        subject: d.subject ?? null,
        promotionId: d.promotionId ?? null,
        promotionTitle: d.promotionTitle ?? null,
      },
    })
    return { success: true, data: { id: inquiry.id } }
  } catch (e) {
    return {
      success: false,
      error: actionErrorMessage("contact.submitContact", e, "送信に失敗しました。しばらく経ってからお試しください。", { allowPlainError: true }),
    }
  }
}

const playerContactSchema = z.object({
  subject: z.string().trim().min(1, "件名を入力してください").max(120),
  message: z.string().trim().min(10, "10文字以上入力してください").max(2000),
})

export async function submitPlayerContact(
  input: z.infer<typeof playerContactSchema>,
): Promise<ActionResult<{ id: string }>> {
  const user = await requireAuth()
  if (user.role !== "player") {
    return { success: false, error: "プレイヤーとしてログインしてください" }
  }
  const parsed = playerContactSchema.safeParse(input)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.errors[0]?.message ?? "入力内容を確認してください",
    }
  }

  try {
    const player = await db.player.findFirst({
      where: { id: user.id, status: "active" },
      select: { screenName: true, email: true },
    })
    if (!player) {
      return { success: false, error: "プレイヤー情報を確認できません" }
    }
    const inquiry = await db.contactInquiry.create({
      data: {
        name: player.screenName,
        email: player.email ?? "",
        subject: `[プレイヤー] ${parsed.data.subject}`,
        message: parsed.data.message,
      },
    })
    return { success: true, data: { id: inquiry.id } }
  } catch (e) {
    return {
      success: false,
      error: actionErrorMessage("contact.submitPlayerContact", e, "送信に失敗しました。しばらく経ってからお試しください。", { allowPlainError: true }),
    }
  }
}
