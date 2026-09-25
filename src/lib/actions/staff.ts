"use server"

import { z } from "zod"
import { nanoid } from "nanoid"
import { Prisma } from "@/generated/prisma/client"
import { hashPassword } from "@/lib/auth/native-bcrypt"
import { db } from "@/lib/db"
import { requireAdmin } from "@/lib/auth/require-role"
import { zEmail } from "@/lib/validations/common"
import type { ActionResult } from "./types"

// ---------------------------------------------------------------------------
// Create Shop Staff
// ---------------------------------------------------------------------------

const createStaffSchema = z.object({
  email: zEmail,
  name: z.string().max(100).optional(),
  roomId: z.string().min(1),
})

export async function createShopStaff(
  input: z.infer<typeof createStaffSchema>,
): Promise<ActionResult<{ id: string; initialPassword: string }>> {
  await requireAdmin()
  const parsed = createStaffSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  const existing = await db.shopStaff.findUnique({ where: { email: parsed.data.email } })
  if (existing) {
    return { success: false, error: "このメールアドレスは既に使用されています" }
  }

  // 氏名が未入力の場合はルーム名から自動生成
  let staffName = parsed.data.name?.trim() || ""
  if (!staffName) {
    const room = await db.pokerRoom.findUnique({ where: { id: parsed.data.roomId }, select: { name: true } })
    staffName = room ? `${room.name} アカウント` : "店舗アカウント"
  }

  const initialPassword = nanoid(12)
  const passwordHash = await hashPassword(initialPassword, 12)

  try {
    const staff = await db.shopStaff.create({
      data: {
        email: parsed.data.email,
        passwordHash,
        name: staffName,
        roomId: parsed.data.roomId,
        mustChangePassword: true,
      },
    })
    return { success: true, data: { id: staff.id, initialPassword } }
  } catch (error) {
    // 事前のfindUniqueチェックはTOCTOU(同時作成)を防げないため、
    // create自体のunique制約違反もここで拾う。
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { success: false, error: "このメールアドレスは既に使用されています" }
    }
    console.error("[staff.createShopStaff]", error)
    return { success: false, error: "スタッフの作成に失敗しました" }
  }
}

// ---------------------------------------------------------------------------
// List Staff
// ---------------------------------------------------------------------------

export async function getShopStaffs(roomId?: string) {
  await requireAdmin()
  return db.shopStaff.findMany({
    where: {
      ...(roomId && { roomId }),
      status: { in: ["active", "suspended"] },
    },
    select: {
      id: true,
      email: true,
      name: true,
      roomId: true,
      mustChangePassword: true,
      status: true,
      createdAt: true,
      room: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  })
}

// ---------------------------------------------------------------------------
// Suspend / Reactivate
// ---------------------------------------------------------------------------

export async function suspendStaff(id: string): Promise<ActionResult> {
  await requireAdmin()
  try {
    await db.shopStaff.update({ where: { id }, data: { status: "suspended" } })
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "スタッフの停止に失敗しました" }
  }
}

export async function reactivateStaff(id: string): Promise<ActionResult> {
  await requireAdmin()
  try {
    await db.shopStaff.update({ where: { id }, data: { status: "active" } })
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "スタッフの再有効化に失敗しました" }
  }
}

export async function deleteStaff(id: string): Promise<ActionResult> {
  await requireAdmin()
  try {
    const deleted = await db.shopStaff.deleteMany({ where: { id } })
    if (deleted.count !== 1) return { success: false, error: "対象のアカウントが見つかりません" }
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "アカウントの削除に失敗しました" }
  }
}

// ---------------------------------------------------------------------------
// Reset Password
// ---------------------------------------------------------------------------

export async function resetStaffPassword(
  id: string,
): Promise<ActionResult<{ newPassword: string }>> {
  await requireAdmin()

  try {
    const newPassword = nanoid(12)
    const passwordHash = await hashPassword(newPassword, 12)

    await db.shopStaff.update({
      where: { id },
      data: { passwordHash, mustChangePassword: true },
    })

    return { success: true, data: { newPassword } }
  } catch {
    return { success: false, error: "パスワードのリセットに失敗しました" }
  }
}
