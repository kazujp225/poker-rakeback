"use server"

import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { db } from "@/lib/db"
import { requireAdmin } from "@/lib/auth/require-role"
import { userFacingMessage } from "@/lib/errors"
import type { ActionResult } from "./types"
import { hashPassword } from "@/lib/auth/native-bcrypt"
import { zDateOfBirth, zPassword } from "@/lib/validations/common"

/**
 * 管理者が作成するプレイヤーの入力。
 * self はメール・パスワード必須、managed はログイン不可の代行型。
 * 既存の呼び出しでは managed を既定値とする。
 */
const createManagedPlayerSchema = z.object({
  accountType: z.enum(["managed", "self"]).default("managed"),
  password: zPassword.max(72).refine((value) => new TextEncoder().encode(value).length <= 72)
    .optional().or(z.literal("")),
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
  dateOfBirth: zDateOfBirth.optional().or(z.literal("")),
}).superRefine((value, ctx) => {
  if (value.accountType === "self" && (!value.email || !value.password)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "ログイン用のメールアドレスとパスワードを入力してください" })
  }
})

export type CreateManagedPlayerInput = z.input<typeof createManagedPlayerSchema>

/**
 * 管理者側からプレイヤーを新規作成する。本人の利用規約同意は代行記録しない。
 */
export async function createManagedPlayer(
  input: CreateManagedPlayerInput,
): Promise<ActionResult<{ playerId: string }>> {
  try {
    await requireAdmin()
    const parsed = createManagedPlayerSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "入力内容を確認してください" }
    }

    const { screenName, realNameAlpha, accountType } = parsed.data
    const email = parsed.data.email || null
    const phone = parsed.data.phone || null
    const dateOfBirth = parsed.data.dateOfBirth ? new Date(parsed.data.dateOfBirth) : null
    const passwordHash = accountType === "self" ? await hashPassword(parsed.data.password!, 12) : null
    const player = await db.player.create({
      data: {
        email,
        passwordHash,
        accountType,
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
