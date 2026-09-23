"use server";

import { escapeLikePattern, hasControlChars } from "@/lib/search-term";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/require-role";
import { calculatePlayerBalance, lockPlayerBalance } from "@/lib/points/balance";
import type { ActionResult } from "./types";
import { actionErrorMessage, AppError } from "@/lib/errors";

const POINT_VALIDITY_MS = 365 * 24 * 60 * 60 * 1000;

const grantPointsSchema = z.object({
  playerId: z.string().min(1, "プレイヤーIDは必須です"),
  points: z.number().int().positive("ポイントは1以上を指定してください").max(2_147_483_647, "ポイントが上限を超えています"),
  note: z.string().trim().min(1, "付与理由は必須です").max(300),
  idempotencyKey: z
    .string()
    .min(8)
    .max(100)
    .refine((value) => !value.startsWith("sys:"), {
      message: "予約済みの処理キーです",
    }),
});

/**
 * 管理者による通常ポイントの直接付与。
 * 店舗付与はQRを一度だけ消費する grantPointsFromPaymentCode を使う。
 */
export async function grantPointsToPlayer(
  input: z.infer<typeof grantPointsSchema>,
): Promise<ActionResult<{ entryId: string; balanceAfter: number }>> {
  const user = await requireAdmin();
  const parsed = grantPointsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "入力内容を確認してください",
    };
  }

  const { playerId, points, note, idempotencyKey } = parsed.data;

  try {
    const prior = await db.pointLedgerEntry.findUnique({
      where: { idempotencyKey },
      select: {
        id: true,
        playerId: true,
        entryType: true,
        pointsDelta: true,
        createdByActorType: true,
        createdByActorId: true,
        note: true,
        balanceAfter: true,
      },
    });
    if (prior) {
      if (
        prior.playerId !== playerId ||
        prior.entryType !== "grant" ||
        prior.pointsDelta !== points ||
        prior.createdByActorType !== "admin" ||
        prior.createdByActorId !== user.id ||
        prior.note !== note
      ) {
        return { success: false, error: "付与キーが別の処理で使用されています" };
      }
      return {
        success: true,
        data: { entryId: prior.id, balanceAfter: prior.balanceAfter },
      };
    }

    let result: { entryId: string; balanceAfter: number } | undefined;
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        result = await db.$transaction(
          async (tx) => {
            const duplicate = await tx.pointLedgerEntry.findUnique({
              where: { idempotencyKey },
              select: {
                id: true,
                playerId: true,
                entryType: true,
                pointsDelta: true,
                createdByActorType: true,
                createdByActorId: true,
                note: true,
                balanceAfter: true,
              },
            });
            if (duplicate) {
              if (
                duplicate.playerId !== playerId ||
                duplicate.entryType !== "grant" ||
                duplicate.pointsDelta !== points ||
                duplicate.createdByActorType !== "admin" ||
                duplicate.createdByActorId !== user.id ||
                duplicate.note !== note
              ) {
                throw new AppError("付与キーが別の処理で使用されています");
              }
              return {
                entryId: duplicate.id,
                balanceAfter: duplicate.balanceAfter,
              };
            }

            const [admin, player] = await Promise.all([
              tx.admin.findFirst({
                where: { id: user.id, status: "active" },
                select: { id: true },
              }),
              tx.player.findUnique({
                where: { id: playerId },
                select: { status: true },
              }),
            ]);
            if (!admin) throw new AppError("管理者アカウントが無効です");
            if (!player || player.status !== "active") {
              throw new AppError("有効なプレイヤーが見つかりません");
            }

            await lockPlayerBalance(tx, playerId);
            const now = new Date();
            const proposedExpiry = new Date(now.getTime() + POINT_VALIDITY_MS);
            const currentAccountExpiry =
              await tx.pointLedgerEntry.aggregate({
                where: {
                  playerId,
                  pointsDelta: { gt: 0 },
                  status: { in: ["applied", "approved", "pending"] },
                  expiresAt: { gt: now },
                },
                _max: { expiresAt: true },
              });
            const accountExpiresAt =
              currentAccountExpiry._max.expiresAt &&
              currentAccountExpiry._max.expiresAt > proposedExpiry
                ? currentAccountExpiry._max.expiresAt
                : proposedExpiry;
            const currentBalance = await calculatePlayerBalance(tx, playerId);
            const balanceAfter = currentBalance + points;
            if (!Number.isSafeInteger(balanceAfter) || balanceAfter > 2_147_483_647) {
              throw new AppError("付与後のポイント残高が上限を超えています");
            }
            const entry = await tx.pointLedgerEntry.create({
              data: {
                playerId,
                entryType: "grant",
                pointsDelta: points,
                balanceAfter,
                idempotencyKey,
                status: "applied",
                approvedByActorType: "admin",
                approvedByActorId: user.id,
                approvedAt: now,
                effectiveAt: now,
                expiresAt: accountExpiresAt,
                createdByActorType: "admin",
                createdByActorId: user.id,
                note,
              },
            });
            await tx.pointLedgerEntry.updateMany({
              where: {
                playerId,
                pointsDelta: { gt: 0 },
                status: { in: ["applied", "approved", "pending"] },
                expiresAt: { gt: now, not: accountExpiresAt },
              },
              data: { expiresAt: accountExpiresAt },
            });
            return { entryId: entry.id, balanceAfter };
          },
          { isolationLevel: "Serializable" },
        );
        break;
      } catch (error) {
        lastError = error;
        const code = (error as { code?: string }).code;
        if (code !== "P2034" && code !== "P2002") break;
      }
    }

    if (!result) {
      const retried = await db.pointLedgerEntry.findUnique({
        where: { idempotencyKey },
        select: {
          id: true,
          playerId: true,
          entryType: true,
          pointsDelta: true,
          createdByActorType: true,
          createdByActorId: true,
          note: true,
          balanceAfter: true,
        },
      });
      if (
        retried?.playerId === playerId &&
        retried.entryType === "grant" &&
        retried.pointsDelta === points &&
        retried.createdByActorType === "admin" &&
        retried.createdByActorId === user.id &&
        retried.note === note
      ) {
        result = { entryId: retried.id, balanceAfter: retried.balanceAfter };
      } else {
        throw lastError ?? new AppError("ポイント付与が混み合っています");
      }
    }

    return { success: true, data: result };
  } catch (error) {
    return {
      success: false,
      error: actionErrorMessage("grant-points.grantPointsToPlayer", error, "ポイント付与に失敗しました", { context: { actorId: user.id } }),
    };
  }
}

/**
 * 管理者用: プレイヤーをメールまたはスクリーンネームで検索
 */
export async function searchPlayersForGrant(query: string): Promise<
  { id: string; email: string | null; screenName: string }[]
> {
  await requireAdmin();
  const q = query.trim();
  if (!q || q.length < 2 || hasControlChars(q)) return [];

  const players = await db.player.findMany({
    where: {
      status: "active",
      OR: [
        { email: { contains: escapeLikePattern(q), mode: "insensitive" } },
        { screenName: { contains: escapeLikePattern(q), mode: "insensitive" } },
      ],
    },
    select: { id: true, email: true, screenName: true },
    take: 10,
    orderBy: { createdAt: "desc" },
  });
  return players;
}
