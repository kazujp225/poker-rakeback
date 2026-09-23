"use server";

import { z } from "zod";
import { nanoid } from "nanoid";
import { Prisma } from "@/generated/prisma/client";
import { hashPassword } from "@/lib/auth/native-bcrypt";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/require-role";
import { zEmail, zPassword } from "@/lib/validations/common";
import type { ActionResult } from "./types";

const createAdminSchema = z.object({
  email: zEmail,
  name: z.string().min(1).max(100),
});

export async function createAdmin(
  input: z.infer<typeof createAdminSchema>
): Promise<ActionResult<{ id: string; initialPassword: string }>> {
  await requireAdmin();
  const parsed = createAdminSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" };

  const existing = await db.admin.findUnique({ where: { email: parsed.data.email } });
  if (existing) {
    return { success: false, error: "このメールアドレスは既に使用されています" };
  }

  const initialPassword = nanoid(12);
  const passwordHash = await hashPassword(initialPassword, 12);

  try {
    const admin = await db.admin.create({
      data: {
        email: parsed.data.email,
        passwordHash,
        name: parsed.data.name,
      },
    });
    return { success: true, data: { id: admin.id, initialPassword } };
  } catch (error) {
    // 事前のfindUniqueチェックはTOCTOU(同時作成)を防げないため、
    // create自体のunique制約違反もここで拾う。
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { success: false, error: "このメールアドレスは既に使用されています" };
    }
    console.error("[admin-users.createAdmin]", error);
    return { success: false, error: "管理者の作成に失敗しました" };
  }
}

export async function getAdmins() {
  await requireAdmin();
  return db.admin.findMany({
    where: { status: { in: ["active", "suspended"] } },
    select: {
      id: true,
      email: true,
      name: true,
      status: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

async function deactivateAdmin(
  actorId: string,
  targetId: string,
  operation: "delete" | "suspend"
): Promise<ActionResult> {
  return db.$transaction(async (tx) => {
    // Lock both accounts in a consistent order so concurrent peer operations
    // cannot revoke each other's authority and leave no active administrator.
    const accounts = await tx.$queryRaw<Array<{ id: string; status: string }>>`
      SELECT id, status FROM admins
      WHERE id IN (${actorId}, ${targetId})
      ORDER BY id FOR UPDATE
    `;
    if (!accounts.some((account) => account.id === actorId && account.status === "active")) {
      return { success: false, error: "管理者アカウントが無効です" };
    }
    if (operation === "delete") {
      await tx.admin.delete({ where: { id: targetId } });
    } else {
      await tx.admin.update({ where: { id: targetId }, data: { status: "suspended" } });
    }
    return { success: true, data: undefined };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}

export async function suspendAdmin(id: string): Promise<ActionResult> {
  const user = await requireAdmin();
  if (user.id === id) {
    return { success: false, error: "自分自身を停止することはできません" };
  }
  try {
    return await deactivateAdmin(user.id, id, "suspend");
  } catch {
    return { success: false, error: "管理者の停止に失敗しました" };
  }
}

export async function deleteAdmin(id: string): Promise<ActionResult> {
  const user = await requireAdmin();
  if (user.id === id) {
    return { success: false, error: "自分自身を削除することはできません" };
  }
  try {
    return await deactivateAdmin(user.id, id, "delete");
  } catch {
    return { success: false, error: "管理者の削除に失敗しました" };
  }
}

export async function resetAdminPassword(
  id: string
): Promise<ActionResult<{ newPassword: string }>> {
  await requireAdmin();
  try {
    const newPassword = nanoid(12);
    const passwordHash = await hashPassword(newPassword, 12);
    await db.admin.update({ where: { id }, data: { passwordHash } });
    return { success: true, data: { newPassword } };
  } catch {
    return { success: false, error: "パスワードのリセットに失敗しました" };
  }
}

const setAdminPasswordSchema = z
  .object({
    newPassword: zPassword,
    newPasswordConfirmation: z.string().min(1, "確認用パスワードを入力してください"),
  })
  .refine((value) => value.newPassword === value.newPasswordConfirmation, {
    message: "パスワードが一致しません",
  });

// 管理者が指定したパスワードに変更する（PW再発行のランダム値ではなく任意の値）。
export async function setAdminPassword(
  id: string,
  input: z.infer<typeof setAdminPasswordSchema>,
): Promise<ActionResult> {
  await requireAdmin();
  const parsed = setAdminPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "入力内容を確認してください" };
  }
  try {
    const passwordHash = await hashPassword(parsed.data.newPassword, 12);
    const updated = await db.admin.updateMany({ where: { id }, data: { passwordHash } });
    if (updated.count !== 1) return { success: false, error: "対象の管理者が見つかりません" };
    return { success: true, data: undefined };
  } catch {
    return { success: false, error: "パスワードの変更に失敗しました" };
  }
}
