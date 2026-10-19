"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/require-role";
import { calculatePlayerBalance, lockPlayerBalance } from "@/lib/points/balance";
import { withSerializableRetry } from "@/lib/db/serializable-retry";
import { AppError, actionErrorMessage } from "@/lib/errors";
import type { ActionResult } from "./types";

const schema = z.object({
  playerId: z.string().min(1).max(191),
  points: z.number().int().positive("減算ポイントは1以上の整数で入力してください").max(2_147_483_647),
  note: z.string().trim().min(1, "減算理由は必須です").max(300),
  idempotencyKey: z.string().min(8).max(100).refine((value) => !value.startsWith("sys:")),
});

export async function deductPointsFromPlayer(input: z.infer<typeof schema>): Promise<ActionResult<{ entryId: string; balanceAfter: number }>> {
  try {
    const admin = await requireAdmin();
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "入力内容を確認してください" };
    const { playerId, points, note, idempotencyKey } = parsed.data;
    const checkPrior = (prior: { id: string; playerId: string; entryType: string; pointsDelta: number; createdByActorType: string | null; createdByActorId: string | null; note: string | null; balanceAfter: number }) => {
      if (prior.playerId !== playerId || prior.entryType !== "adjust" || prior.pointsDelta !== -points || prior.createdByActorType !== "admin" || prior.createdByActorId !== admin.id || prior.note !== note) {
        throw new AppError("処理キーが別の処理で使用されています");
      }
      return { entryId: prior.id, balanceAfter: prior.balanceAfter };
    };
    try {
      const data = await withSerializableRetry(() => db.$transaction(async (tx) => {
        await lockPlayerBalance(tx, playerId);
        const prior = await tx.pointLedgerEntry.findUnique({ where: { idempotencyKey } });
        if (prior) return checkPrior(prior);
        const [activeAdmin, player] = await Promise.all([
          tx.admin.findFirst({ where: { id: admin.id, status: "active" }, select: { id: true } }),
          tx.player.findUnique({ where: { id: playerId }, select: { status: true } }),
        ]);
        if (!activeAdmin) throw new AppError("管理者アカウントが無効です");
        if (player?.status !== "active") throw new AppError("有効なプレイヤーが見つかりません");
        const now = new Date();
        const balance = await calculatePlayerBalance(tx, playerId, now);
        if (balance < points) throw new AppError("利用可能なポイント残高が不足しています");
        const balanceAfter = balance - points;
        const entry = await tx.pointLedgerEntry.create({ data: {
          playerId, entryType: "adjust", pointsDelta: -points, balanceAfter,
          idempotencyKey, note, status: "applied", effectiveAt: now,
          approvedAt: now, approvedByActorType: "admin", approvedByActorId: admin.id,
          createdByActorType: "admin", createdByActorId: admin.id,
        } });
        return { entryId: entry.id, balanceAfter };
      }, { isolationLevel: "Serializable" }));
      return { success: true, data };
    } catch (error) {
      // COMMIT応答が途切れた場合も同じキーの記録を確認し、二重減算を防ぐ。
      const prior = await db.pointLedgerEntry.findUnique({ where: { idempotencyKey } });
      if (prior) return { success: true, data: checkPrior(prior) };
      throw error;
    }
  } catch (error) {
    return { success: false, error: actionErrorMessage("deduct-points", error, "ポイント減算に失敗しました") };
  }
}
