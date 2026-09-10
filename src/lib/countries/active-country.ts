import type { Prisma } from "@/generated/prisma/client"
import { AppError } from "@/lib/errors"

/** 国のアーカイブと新規操作を直列化し、保存完了まで有効な国を維持する。 */
export async function lockActiveCountry(tx: Prisma.TransactionClient, countryId: string) {
  const [country] = await tx.$queryRaw<Array<{ status: string }>>`
    SELECT status FROM countries WHERE id = ${countryId} FOR SHARE
  `
  if (!country || country.status !== "active") {
    throw new AppError("この国は現在利用できません")
  }
}
