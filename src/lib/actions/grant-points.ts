"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { requireShopStaff } from "@/lib/auth/require-role";
import type { ActionResult } from "./types";

const grantPointsSchema = z.object({
  playerId: z.string().min(1, "プレイヤーIDは必須です"),
  points: z.number().int().positive("ポイントは1以上を指定してください"),
  note: z.string().optional(),
});

export async function grantPointsToPlayer(
  input: z.infer<typeof grantPointsSchema>
): Promise<ActionResult<{ entryId: string }>> {
  const user = await requireShopStaff();

  const parsed = grantPointsSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.errors[0].message };
  }

  const { playerId, points, note } = parsed.data;

  try {
    const entry = await db.$transaction(async (tx) => {
      // プレイヤーの存在確認
      const player = await tx.player.findUnique({
        where: { id: playerId },
      });
      if (!player) {
        throw new Error("プレイヤーが見つかりません");
      }

      // PointLedgerEntryをpendingステータスで作成
      return tx.pointLedgerEntry.create({
        data: {
          playerId,
          entryType: "grant",
          pointsDelta: points,
          balanceAfter: 0, // pending時は計算しないか0でダミー値をセットし、承認時に正しい値にする
          status: "pending",
          effectiveAt: new Date(),
          note: note || "店舗担当者による付与",
        },
      });
    });

    return { success: true, data: { entryId: entry.id } };
  } catch (e) {
    const message = e instanceof Error ? e.message : "ポイント付与に失敗しました";
    return { success: false, error: message };
  }
}
