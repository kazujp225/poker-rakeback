"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/require-role";
import { AppError, actionErrorMessage } from "@/lib/errors";
import { PLAYER_ADMIN_NOTE_MAX_LENGTH } from "@/lib/player-admin-note";
import type { ActionResult } from "./types";

// 管理者がプレイヤーごとに書き込むメモ。管理者だけが読み書きし、本人・店舗には出さない。

export type PlayerAdminNote = {
  note: string;
  updatedAt: string | null;
  updatedByName: string | null;
};

const playerIdSchema = z.string().min(1).max(191);

const saveSchema = z.object({
  playerId: playerIdSchema,
  note: z.string().max(PLAYER_ADMIN_NOTE_MAX_LENGTH, `メモは${PLAYER_ADMIN_NOTE_MAX_LENGTH.toLocaleString()}文字以内で入力してください`),
  // 読み込んだ時点のメモの更新日時（未作成なら null）。別の管理者の保存を上書きしないために使う。
  expectedUpdatedAt: z.string().datetime().nullable(),
});

async function toNote(row: { note: string; updatedAt: Date; updatedByAdminId: string | null } | null): Promise<PlayerAdminNote> {
  if (!row) return { note: "", updatedAt: null, updatedByName: null };
  const admin = row.updatedByAdminId
    ? await db.admin.findUnique({ where: { id: row.updatedByAdminId }, select: { name: true } })
    : null;
  return { note: row.note, updatedAt: row.updatedAt.toISOString(), updatedByName: admin?.name ?? null };
}

export async function getPlayerAdminNote(playerId: string): Promise<ActionResult<PlayerAdminNote>> {
  try {
    await requireAdmin();
    const parsed = playerIdSchema.safeParse(playerId);
    if (!parsed.success) return { success: false, error: "プレイヤーを確認してください" };
    const row = await db.playerAdminNote.findUnique({
      where: { playerId: parsed.data },
      select: { note: true, updatedAt: true, updatedByAdminId: true },
    });
    return { success: true, data: await toNote(row) };
  } catch (error) {
    return { success: false, error: actionErrorMessage("admin-player-notes.get", error, "メモを読み込めませんでした") };
  }
}

export async function savePlayerAdminNote(input: z.infer<typeof saveSchema>): Promise<ActionResult<PlayerAdminNote>> {
  try {
    const admin = await requireAdmin();
    const parsed = saveSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "入力内容を確認してください" };
    const { playerId, note, expectedUpdatedAt } = parsed.data;

    const row = await db.$transaction(async (tx) => {
      const player = await tx.player.findUnique({ where: { id: playerId }, select: { id: true } });
      if (!player) throw new AppError("プレイヤーが見つかりません");
      const current = await tx.playerAdminNote.findUnique({
        where: { playerId },
        select: { updatedAt: true },
      });
      const currentUpdatedAt = current?.updatedAt.toISOString() ?? null;
      if (currentUpdatedAt !== expectedUpdatedAt) {
        throw new AppError("別の管理者がメモを更新しました。最新の内容を読み込んでから保存してください");
      }
      const select = { note: true, updatedAt: true, updatedByAdminId: true } as const;
      if (!current) {
        return tx.playerAdminNote.create({ data: { playerId, note, updatedByAdminId: admin.id }, select });
      }
      // 読み込み後に更新されていないことを条件に書き込む（同時保存の後勝ちを防ぐ）。
      const updated = await tx.playerAdminNote.updateMany({
        where: { playerId, updatedAt: current.updatedAt },
        data: { note, updatedByAdminId: admin.id },
      });
      if (updated.count !== 1) {
        throw new AppError("別の管理者がメモを更新しました。最新の内容を読み込んでから保存してください");
      }
      return tx.playerAdminNote.findUniqueOrThrow({ where: { playerId }, select });
    });
    return { success: true, data: await toNote(row) };
  } catch (error) {
    if (error && typeof error === "object" && (error as { code?: string }).code === "P2002") {
      return { success: false, error: "別の管理者がメモを更新しました。最新の内容を読み込んでから保存してください" };
    }
    return { success: false, error: actionErrorMessage("admin-player-notes.save", error, "メモを保存できませんでした") };
  }
}
