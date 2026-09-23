"use server"

import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { requireAdmin } from "@/lib/auth/require-role"
import { userFacingMessage } from "@/lib/errors"
import type { ActionResult } from "./types"

/**
 * 管理者が作成する代行型(managed)プレイヤーの入力。
 * 本人登録型と異なり、メール・パスワードは任意（未設定ならログイン不可のまま運用）。
 * screenName のみ必須とし、当日客・VIP をその場で登録できるようにする。
 */
const createManagedPlayerSchema = z.object({
  screenName: z.string().trim().min(2).max(30),
  // パスポート表記の英字名。任意入力だが、入力時は英大文字へ正規化する。
  realNameAlpha: z
    .string()
    .trim()
    .max(100)
    .regex(/^[A-Za-z .'-]*$/, "英字・スペース・記号(.'-)のみ使用できます")
    .transform((value) => value.toUpperCase())
    .optional()
    .default(""),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email()
    .optional()
    .or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  // YYYY-MM-DD（HTMLのdate入力）。未入力可。
  dateOfBirth: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal("")),
})

export type CreateManagedPlayerInput = z.input<typeof createManagedPlayerSchema>

/**
 * 管理者側からログイン不要のプレイヤーを新規作成する。
 * 作成後は既存の稼働アクション（startSession 等）を playerId 指定で代行実行できる。
 */
export async function createManagedPlayer(
  input: CreateManagedPlayerInput,
): Promise<ActionResult<{ playerId: string }>> {
  await requireAdmin()

  const parsed = createManagedPlayerSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: "入力内容を確認してください" }
  }

  const { screenName, realNameAlpha } = parsed.data
  const email = parsed.data.email ? parsed.data.email : null
  const phone = parsed.data.phone ? parsed.data.phone : null
  const dateOfBirth = parsed.data.dateOfBirth ? new Date(parsed.data.dateOfBirth) : null

  try {
    const player = await db.player.create({
      data: {
        email,
        passwordHash: null,
        accountType: "managed",
        realNameAlpha,
        screenName,
        phone,
        dateOfBirth,
        status: "active",
        registrationStage: "tier1",
      },
      select: { id: true },
    })
    return { success: true, data: { playerId: player.id } }
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return { success: false, error: "このメールアドレスは既に登録されています" }
    }
    return { success: false, error: userFacingMessage(error, "プレイヤーの作成に失敗しました") }
  }
}
