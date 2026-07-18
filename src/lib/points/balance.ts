import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { calculateAvailableBalance } from "./balance-calculation";

type BalanceClient = {
  pointLedgerEntry: typeof db.pointLedgerEntry;
};

/**
 * 利用可能残高の唯一の計算元。
 * Server Actionとして公開せず、認可済み処理からだけ呼び出す。
 */
export async function calculatePlayerBalance(
  client: BalanceClient,
  playerId: string,
): Promise<number> {
  const now = new Date();
  const entries = await client.pointLedgerEntry.findMany({
    where: {
      playerId,
      status: { in: ["approved", "applied"] },
      effectiveAt: { lte: now },
    },
    orderBy: [
      { effectiveAt: "asc" },
      { createdAt: "asc" },
      { id: "asc" },
    ],
    select: {
      id: true,
      entryType: true,
      pointsDelta: true,
      effectiveAt: true,
      expiresAt: true,
      createdAt: true,
    },
  });

  return calculateAvailableBalance(entries, now);
}

/**
 * 全ての残高writerが共有する排他点。
 * 集計型台帳でも、同じプレイヤーへの同時更新を直列化できる。
 */
export async function lockPlayerBalance(
  client: Prisma.TransactionClient,
  playerId: string,
): Promise<void> {
  await client.$queryRaw`
    SELECT "id"
    FROM "players"
    WHERE "id" = ${playerId}
    FOR UPDATE
  `;
}
