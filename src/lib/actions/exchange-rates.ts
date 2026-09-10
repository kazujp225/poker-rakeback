"use server"

import { db } from "@/lib/db"
import { requireAdmin } from "@/lib/auth/require-role"
import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { AppError, userFacingMessage } from "@/lib/errors"
import type { ActionResult } from "./types"

const rateSchema = z.object({
  countryId: z.string().min(1),
  currencyCode: z.string().length(3).toUpperCase(),
  pointsPerCurrencyUnit: z.number().finite().positive().lt(10_000_000_000)
    .refine(value => new Prisma.Decimal(value).decimalPlaces() <= 8),
  effectiveFrom: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  effectiveTo: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional().nullable(),
})

// The creation screen sets a rate immediately. Client clocks must not determine
// the boundary between the old and new rates (including already-open clients).
const createRateSchema = rateSchema.omit({ effectiveFrom: true, effectiveTo: true })

export async function getExchangeRates() {
  await requireAdmin()
  const rows = await db.exchangeRate.findMany({
    include: {
      country: true,
    },
    orderBy: { effectiveFrom: "desc" },
  })
  // Prisma Decimal は plain object ではないため、Server Action 境界で
  // シリアライズできる形（number）に変換してから返す。
  return rows.map((row) => ({
    ...row,
    pointsPerCurrencyUnit: Number(row.pointsPerCurrencyUnit),
  }))
}

export async function createExchangeRate(input: z.infer<typeof createRateSchema>): Promise<ActionResult<{ id: string }>> {
  const user = await requireAdmin()
  const parsed = createRateSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  try {
    const item = await db.$transaction(async (tx) => {
      // Lock the parent even for the first rate, when there is no rate row yet.
      const [country] = await tx.$queryRaw<Array<{ currencyCode: string; status: string }>>`
        SELECT "currencyCode", status FROM countries WHERE id = ${parsed.data.countryId} FOR UPDATE
      `
      if (!country || country.status !== "active") throw new AppError("有効な国を選択してください")
      if (country.currencyCode !== parsed.data.currencyCode) throw new AppError("国の通貨設定が変更されています。再読み込みしてください")
      const now = new Date()
      const future = await tx.exchangeRate.findFirst({
        where: { countryId: parsed.data.countryId, effectiveFrom: { gt: now } },
        select: { id: true },
      })
      if (future) throw new AppError("未来の換算レートが登録されているため、即時設定できません")
      // クローズ処理
      await tx.exchangeRate.updateMany({
        where: { countryId: parsed.data.countryId, effectiveTo: null },
        data: { effectiveTo: now },
      })

      return tx.exchangeRate.create({
        data: {
          countryId: parsed.data.countryId,
          currencyCode: parsed.data.currencyCode,
          pointsPerCurrencyUnit: parsed.data.pointsPerCurrencyUnit,
          effectiveFrom: now,
          effectiveTo: null,
          createdByAdminId: user.id,
        },
      })
    })
    return { success: true, data: { id: item.id } }
  } catch (e) {
    if (!(e instanceof AppError)) console.error("[exchange-rates.create]", e)
    return { success: false, error: userFacingMessage(e, "作成に失敗しました") }
  }
}

export async function updateExchangeRate(
  id: string,
  input: Partial<z.infer<typeof rateSchema>>
): Promise<ActionResult> {
  await requireAdmin()
  const parsed = rateSchema.partial().safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  try {
    const data: any = { ...parsed.data }
    if (data.effectiveFrom) data.effectiveFrom = new Date(data.effectiveFrom)
    if (data.effectiveTo) data.effectiveTo = new Date(data.effectiveTo)
    
    await db.exchangeRate.update({
      where: { id },
      data,
    })
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: "更新に失敗しました" }
  }
}

export async function deleteExchangeRate(id: string): Promise<ActionResult> {
  await requireAdmin()
  try {
    await db.exchangeRate.delete({
      where: { id },
    })
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: "削除に失敗しました" }
  }
}
