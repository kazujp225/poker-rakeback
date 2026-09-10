import type { Prisma } from "@/generated/prisma/client"

/** 席の占有確認とテーブル編集を、同じ店舗のトランザクション間で直列化する。 */
export async function lockRoomSeating(tx: Prisma.TransactionClient, roomId: string) {
  const key = `room-seating:${roomId}`
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`
}
