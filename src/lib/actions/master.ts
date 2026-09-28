"use server"

import { z } from "zod"
import { amountFromRateLabel } from "@/lib/tables/rate-label-amount"
import type { Prisma } from "@/generated/prisma/client"
import { AppError, userFacingMessage } from "@/lib/errors"
import { lockRoomSeating } from "@/lib/sessions/seating-lock"
import { lockActiveCountry } from "@/lib/countries/active-country"
import { db } from "@/lib/db"
import { requireAdmin, requireShopContext } from "@/lib/auth/require-role"
import type { ActionResult } from "./types"
import { RATE_CURRENCY_CODES } from "@/lib/constants/rate-currencies"

// ---------------------------------------------------------------------------
// Countries
// ---------------------------------------------------------------------------

const countrySchema = z.object({
  code: z.string().length(2).toUpperCase(),
  name: z.string().min(1).max(100),
  timezone: z.string().trim().min(1).max(100).refine((timezone) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: timezone })
      return true
    } catch {
      return false
    }
  }),
  currencyCode: z.string().length(3).toUpperCase(),
})

export async function createCountry(
  input: z.infer<typeof countrySchema>,
): Promise<ActionResult<{ id: string }>> {
  await requireAdmin()
  const parsed = countrySchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  try {
    const country = await db.country.create({ data: parsed.data })
    return { success: true, data: { id: country.id } }
  } catch {
    return { success: false, error: "国の作成に失敗しました（コードが重複している可能性があります）" }
  }
}

export async function getCountries() {
  await requireAdmin()

  return db.country.findMany({
    where: { status: "active" },
    orderBy: { name: "asc" },
  })
}

export async function archiveCountry(id: string): Promise<ActionResult> {
  await requireAdmin()
  try {
    await db.country.update({ where: { id }, data: { status: "archived" } })
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "国のアーカイブに失敗しました" }
  }
}

// ---------------------------------------------------------------------------
// Poker Rooms
// ---------------------------------------------------------------------------

const roomSchema = z.object({
  countryId: z.string().min(1),
  name: z.string().min(1).max(200),
  address: z.string().max(500).optional(),
  imageUrl: z.string().max(1000).optional().or(z.literal("")),
})

export async function createRoom(
  input: z.infer<typeof roomSchema>,
): Promise<ActionResult<{ id: string }>> {
  await requireAdmin()
  const parsed = roomSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  try {
    const room = await db.$transaction(async (tx) => {
      await lockActiveCountry(tx, parsed.data.countryId)
      return tx.pokerRoom.create({
        data: { ...parsed.data, imageUrl: parsed.data.imageUrl?.trim() || null },
      })
    })
    return { success: true, data: { id: room.id } }
  } catch (error) {
    console.error("[master.createRoom]", error)
    return { success: false, error: userFacingMessage(error, "ルームの作成に失敗しました") }
  }
}

export async function getRooms(countryId?: string) {
  await requireAdmin()

  return db.pokerRoom.findMany({
    where: {
      status: "active",
      country: { status: "active" },
      ...(countryId && { countryId }),
    },
    include: { country: true },
    orderBy: { name: "asc" },
  })
}

export async function updateRoom(
  id: string,
  input: Partial<z.infer<typeof roomSchema>>,
): Promise<ActionResult> {
  await requireAdmin()
  const parsed = roomSchema.partial().safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  try {
    const data = {
      ...parsed.data,
      ...(parsed.data.imageUrl !== undefined
        ? { imageUrl: parsed.data.imageUrl?.trim() || null }
        : {}),
    }
    await db.$transaction(async (tx) => {
      // 稼働開始と同じ順序でロックし、店舗の所属国が検証後に変わることを防ぐ。
      await lockRoomSeating(tx, id)
      if (data.countryId !== undefined) await lockActiveCountry(tx, data.countryId)
      await tx.pokerRoom.update({ where: { id }, data })
    })
    return { success: true, data: undefined }
  } catch (error) {
    return { success: false, error: userFacingMessage(error, "ルームの更新に失敗しました") }
  }
}

export async function archiveRoom(id: string): Promise<ActionResult> {
  await requireAdmin()
  try {
    await db.pokerRoom.update({ where: { id }, data: { status: "archived" } })
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "ルームのアーカイブに失敗しました" }
  }
}

// 稼働・購入・スタッフなどの記録が無い店舗だけ消す。記録がある店舗は外部キー制約で失敗するので無効化を促す。
export async function deleteRoom(id: string): Promise<ActionResult> {
  await requireAdmin()
  try {
    await db.$transaction(async (tx) => {
      await tx.pokerTable.deleteMany({ where: { roomId: id } })
      await tx.rateOption.deleteMany({ where: { roomId: id } })
      await tx.storeProduct.deleteMany({ where: { roomId: id } })
      await tx.pokerRoom.delete({ where: { id } })
    })
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "稼働や購入などの記録があるため削除できません。無効化してください" }
  }
}

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

const tableSchema = z.object({
  roomId: z.string().min(1),
  name: z.string().min(1).max(100),
  seatCount: z.number().int().min(2).max(20).default(9),
  sortOrder: z.number().int().min(0).default(0),
  rateOptionId: z.string().min(1),
})

export async function createTable(
  input: z.infer<typeof tableSchema>,
): Promise<ActionResult<{ id: string }>> {
  await requireShopContext(input.roomId)
  const parsed = tableSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  try {
    const rate = await db.rateOption.findFirst({
      where: {
        id: parsed.data.rateOptionId,
        roomId: parsed.data.roomId,
        status: "active",
      },
      select: { id: true },
    })
    if (!rate) {
      return { success: false, error: "この店舗で利用できるレートを選択してください" }
    }

    const table = await db.pokerTable.create({ data: parsed.data })
    return { success: true, data: { id: table.id } }
  } catch {
    return { success: false, error: "テーブルの作成に失敗しました" }
  }
}

const tableRateLabelSchema = z.string().trim().min(1).max(30)
const tableRateLabelsSchema = z.array(tableRateLabelSchema).min(1).max(20)
const tableRateNameSchema = z.string().trim().min(1).max(100)
const tableRateSeatCountSchema = z.number().int().min(2).max(20)
const tableRateCurrencySchema = z.enum(RATE_CURRENCY_CODES)
// 新しく作るレートの金額（最小通貨単位）。レート名 → 金額。
const tableRateAmountsSchema = z.record(z.string(), z.number().int().positive())

type RateLookupClient = Pick<Prisma.TransactionClient, "rateOption">

/**
 * レート名から、テーブルに付けるレートを解決する。
 * 登録済みのレートはそのまま使い、無いレートは金額つきで作る。
 * 金額の指定が無ければ、レート名の「/」の右側の数字（25/50 なら 50）を金額にする。
 * 金額を決められない新しいレートがあれば、何も書き込まずにエラーを返す（金額0のレートを作らない）。
 */
async function resolveTableRates(
  client: RateLookupClient,
  roomId: string,
  labels: string[],
  amounts: Record<string, number> | undefined,
  currencyCode: string | undefined,
): Promise<{ ok: true; rateIds: string[] } | { ok: false; error: string }> {
  const found: { label: string; id: string | null }[] = []
  for (const label of labels) {
    const rate = await client.rateOption.findFirst({
      where: { roomId, label, status: "active" },
      select: { id: true },
    })
    found.push({ label, id: rate?.id ?? null })
  }
  const newAmounts: Record<string, number> = {}
  for (const rate of found) {
    if (rate.id) continue
    const amount = amounts?.[rate.label] ?? amountFromRateLabel(rate.label)
    if (!amount) {
      return { ok: false, error: `レート「${rate.label}」は「25/50」のように数字で入力してください` }
    }
    newAmounts[rate.label] = amount
  }

  const rateIds: string[] = []
  for (const rate of found) {
    if (rate.id) {
      rateIds.push(rate.id)
      continue
    }
    const maxOrder = await client.rateOption.count({ where: { roomId } })
    const created = await client.rateOption.create({
      data: {
        roomId,
        label: rate.label,
        amountMinor: newAmounts[rate.label],
        currencyCode: currencyCode ?? "PHP",
        sortOrder: maxOrder,
      },
      select: { id: true },
    })
    rateIds.push(created.id)
  }
  return { ok: true, rateIds }
}

const createTableWithRateLabelSchema = z.object({
  roomId: z.string().min(1),
  name: tableRateNameSchema,
  seatCount: tableRateSeatCountSchema,
  sortOrder: z.number().int().min(0).max(9999),
  rateLabel: tableRateLabelSchema.optional(),
  rateLabels: tableRateLabelsSchema.optional(),
  rateAmounts: tableRateAmountsSchema.optional(),
  currencyCode: tableRateCurrencySchema.optional(),
})

const updateTableWithRateLabelSchema = z.object({
  roomId: z.string().min(1),
  name: tableRateNameSchema.optional(),
  seatCount: tableRateSeatCountSchema.optional(),
  rateLabel: tableRateLabelSchema.optional(),
  rateLabels: tableRateLabelsSchema.optional(),
  rateAmounts: tableRateAmountsSchema.optional(),
  currencyCode: tableRateCurrencySchema.optional(),
}).refine(
  ({ name, seatCount, rateLabel, rateLabels }) =>
    name !== undefined
    || seatCount !== undefined
    || rateLabel !== undefined
    || rateLabels !== undefined,
)

/**
 * テーブル作成（レートをテキスト入力で指定。複数レート対応）。
 * 既存のRateOptionがあれば再利用、なければ自動作成する。
 */
export async function createTableWithRateLabel(
  input: { roomId: string; name: string; seatCount: number; sortOrder: number; rateLabel?: string; rateLabels?: string[]; rateAmounts?: Record<string, number>; currencyCode?: string },
): Promise<ActionResult<{ id: string }>> {
  await requireShopContext(input.roomId)
  const parsed = createTableWithRateLabelSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  // 複数レート対応: rateLabelsがあればそちらを使用、なければrateLabelを配列化
  const labels = parsed.data.rateLabels ?? (parsed.data.rateLabel ? [parsed.data.rateLabel] : [])
  if (labels.length === 0) return { success: false, error: "レートを入力してください" }

  try {
    // 新しいレートとテーブルは同じトランザクションで作る。テーブル作成が失敗したら、レートも残さない。
    return await db.$transaction(async (tx): Promise<ActionResult<{ id: string }>> => {
      const resolved = await resolveTableRates(
        tx,
        parsed.data.roomId,
        labels,
        parsed.data.rateAmounts,
        parsed.data.currencyCode,
      )
      if (!resolved.ok) return { success: false, error: resolved.error }
      const rateIds = resolved.rateIds

      const table = await tx.pokerTable.create({
        data: {
          roomId: parsed.data.roomId,
          name: parsed.data.name,
          seatCount: parsed.data.seatCount,
          sortOrder: parsed.data.sortOrder,
          rateOptionId: rateIds[0],
          rateOptions: { connect: rateIds.map(id => ({ id })) },
        },
      })
      return { success: true, data: { id: table.id } }
    })
  } catch {
    return { success: false, error: "テーブルの作成に失敗しました" }
  }
}

async function assertTableSeatingChange(
  tx: Prisma.TransactionClient,
  tableId: string,
  input: { seatCount?: number; status?: string },
) {
  if (input.status !== "archived" && input.seatCount === undefined) return
  const occupied = await tx.session.count({
    where: {
      currentTableId: tableId,
      status: { in: ["active", "on_break"] },
      ...(input.status !== "archived" ? { currentSeatNo: { gt: input.seatCount! } } : {}),
    },
  })
  if (occupied > 0) {
    throw new AppError(input.status === "archived"
      ? "稼働中・休憩中のセッションがあるためアーカイブできません。先にセッションを終了してください。"
      : "使用中の席があるため席数を減らせません。先に席を移動するかセッションを終了してください。")
  }
}

/**
 * テーブル更新（レートをテキスト入力で指定。複数レート対応）
 */
export async function updateTableWithRateLabel(
  id: string,
  roomId: string,
  input: { name?: string; seatCount?: number; rateLabel?: string; rateLabels?: string[]; rateAmounts?: Record<string, number>; currencyCode?: string },
): Promise<ActionResult> {
  await requireShopContext(roomId)
  const parsed = updateTableWithRateLabelSchema.safeParse({ ...input, roomId })
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  try {
    return await db.$transaction(async (tx): Promise<ActionResult> => {
      await lockRoomSeating(tx, roomId)
      const table = await tx.pokerTable.findFirst({
        where: { id, roomId: parsed.data.roomId },
        select: { id: true },
      })
      if (!table) return { success: false, error: "テーブルが見つかりません" }

      await assertTableSeatingChange(tx, id, parsed.data)

      const labels = parsed.data.rateLabels ?? (parsed.data.rateLabel ? [parsed.data.rateLabel] : [])

      const resolved = await resolveTableRates(
        tx,
        parsed.data.roomId,
        labels,
        parsed.data.rateAmounts,
        parsed.data.currencyCode,
      )
      if (!resolved.ok) return { success: false, error: resolved.error }
      const rateIds = resolved.rateIds

      await tx.pokerTable.update({
        where: { id, roomId: parsed.data.roomId },
        data: {
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.seatCount !== undefined ? { seatCount: parsed.data.seatCount } : {}),
          ...(rateIds.length > 0 ? {
            rateOptionId: rateIds[0],
            rateOptions: { set: rateIds.map(rid => ({ id: rid })) },
          } : {}),
        },
      })
      return { success: true, data: undefined }
    })
  } catch (error) {
    if (
      typeof error === "object"
      && error !== null
      && "code" in error
      && error.code === "P2025"
    ) {
      return { success: false, error: "テーブルが見つかりません" }
    }
    return { success: false, error: userFacingMessage(error, "テーブルの更新に失敗しました") }
  }
}

export async function getTables(roomId: string) {
  await requireShopContext(roomId)

  return db.pokerTable.findMany({
    where: { roomId },
    include: { rateOption: true, rateOptions: true },
    orderBy: { sortOrder: "asc" },
  })
}

const updateTableSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  seatCount: z.number().int().min(2).max(20).optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  status: z.enum(["active", "archived"]).optional(),
  rateOptionId: z.string().min(1).optional(),
})

export async function updateTable(
  id: string,
  roomId: string,
  input: { name?: string; seatCount?: number; sortOrder?: number; status?: string; rateOptionId?: string },
): Promise<ActionResult> {
  await requireShopContext(roomId)
  const parsed = updateTableSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }
  try {
    return await db.$transaction(async (tx): Promise<ActionResult> => {
      await lockRoomSeating(tx, roomId)
      const table = await tx.pokerTable.findFirst({ where: { id, roomId }, select: { id: true } })
      if (!table) return { success: false, error: "テーブルが見つかりません" }
      await assertTableSeatingChange(tx, id, parsed.data)
      if (parsed.data.rateOptionId) {
        const rate = await tx.rateOption.findFirst({ where: { id: parsed.data.rateOptionId, roomId, status: "active" }, select: { id: true } })
        if (!rate) return { success: false, error: "この店舗で利用できるレートを選択してください" }
      }
      const updated = await tx.pokerTable.updateMany({ where: { id, roomId }, data: parsed.data })
      if (updated.count !== 1) return { success: false, error: "テーブルが見つかりません" }
      return { success: true, data: undefined }
    })
  } catch (error) {
    return { success: false, error: userFacingMessage(error, "テーブルの更新に失敗しました") }
  }
}

export async function archiveTable(id: string, roomId: string): Promise<ActionResult> {
  await requireShopContext(roomId)
  try {
    return await db.$transaction(async (tx): Promise<ActionResult> => {
      await lockRoomSeating(tx, roomId)
      const table = await tx.pokerTable.findFirst({ where: { id, roomId }, select: { id: true } })
      if (!table) return { success: false, error: "テーブルが見つかりません" }
      await assertTableSeatingChange(tx, id, { status: "archived" })
      const updated = await tx.pokerTable.updateMany({
        where: { id, roomId },
        data: { status: "archived" },
      })
      if (updated.count !== 1) return { success: false, error: "テーブルが見つかりません" }
      return { success: true, data: undefined }
    })
  } catch (error) {
    return { success: false, error: userFacingMessage(error, "テーブルのアーカイブに失敗しました") }
  }
}

export async function deleteTable(id: string, roomId: string): Promise<ActionResult> {
  await requireShopContext(roomId)
  try {
    return await db.$transaction(async (tx): Promise<ActionResult> => {
      await lockRoomSeating(tx, roomId)
      const table = await tx.pokerTable.findFirst({ where: { id, roomId }, select: { id: true } })
      if (!table) return { success: false, error: "テーブルが見つかりません" }

      // 休憩中も座席を占有しているため、セッション終了までは削除しない。
      const activeSessions = await tx.session.count({
        where: { currentTableId: id, status: { in: ["active", "on_break"] } },
      })
      if (activeSessions > 0) {
        return { success: false, error: "稼働中のセッションがあるため削除できません。先にセッションを終了してください。" }
      }
      await tx.pokerTable.delete({ where: { id, roomId } })
      return { success: true, data: undefined }
    })
  } catch {
    return { success: false, error: "テーブルの削除に失敗しました。関連するセッションデータが存在する場合はアーカイブを使用してください。" }
  }
}

// ---------------------------------------------------------------------------
// Rate Options
// ---------------------------------------------------------------------------

const rateOptionSchema = z.object({
  roomId: z.string().min(1),
  // PointRule の対象レートは trim して保存・照合するため、こちらも揃える。
  label: z.string().trim().min(1).max(30),
  amountMinor: z.number().int().positive(),
  currencyCode: z.enum(RATE_CURRENCY_CODES),
  sortOrder: z.number().int().min(0).default(0),
})

export async function createRateOption(
  input: z.infer<typeof rateOptionSchema>,
): Promise<ActionResult<{ id: string }>> {
  await requireShopContext(input.roomId)
  const parsed = rateOptionSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  try {
    const rate = await db.rateOption.create({ data: parsed.data })
    return { success: true, data: { id: rate.id } }
  } catch {
    return { success: false, error: "レートの作成に失敗しました（ラベルが重複している可能性があります）" }
  }
}

export async function getRateOptions(roomId: string) {
  await requireShopContext(roomId)
  return db.rateOption.findMany({
    where: { roomId, status: "active" },
    orderBy: { sortOrder: "asc" },
  })
}

/** 管理者のキャンペーン設計など、複数店舗を横断する画面向け。 */
export async function getAdminRateOptions(roomIds?: string[]) {
  await requireAdmin()

  return db.rateOption.findMany({
    where: {
      status: "active",
      room: { status: "active" },
      ...(roomIds && roomIds.length > 0 ? { roomId: { in: roomIds } } : {}),
    },
    orderBy: [
      { sortOrder: "asc" },
      { label: "asc" },
    ],
  })
}

export async function archiveRateOption(id: string, roomId: string): Promise<ActionResult> {
  await requireShopContext(roomId)
  try {
    const assignedTable = await db.pokerTable.findFirst({
      where: { roomId, rateOptionId: id, status: "active" },
      select: { name: true },
    })
    if (assignedTable) {
      return {
        success: false,
        error: `「${assignedTable.name}」で使用中です。先にテーブルの固定レートを変更してください`,
      }
    }
    const updated = await db.rateOption.updateMany({
      where: { id, roomId },
      data: { status: "archived" },
    })
    if (updated.count !== 1) return { success: false, error: "レートが見つかりません" }
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "レートのアーカイブに失敗しました" }
  }
}

export async function updateRateOption(
  id: string,
  roomId: string,
  input: Pick<z.infer<typeof rateOptionSchema>, "label" | "amountMinor" | "currencyCode">,
): Promise<ActionResult> {
  await requireShopContext(roomId)
  const parsed = rateOptionSchema.pick({
    label: true,
    amountMinor: true,
    currencyCode: true,
  }).safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  try {
    const updated = await db.rateOption.updateMany({
      where: { id, roomId },
      data: parsed.data,
    })
    if (updated.count !== 1) return { success: false, error: "レートが見つかりません" }
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "レートの更新に失敗しました（表示名が重複している可能性があります）" }
  }
}
