"use server"

import { actionErrorMessage } from "@/lib/errors"
import { db } from "@/lib/db"
import { requireAdmin } from "@/lib/auth/require-role"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import type { ActionResult } from "./types"
import type { TournamentItem } from "@/lib/news"

// ---------------------------------------------------------------------------
// 海外大会（トーナメント）
//
// 閲覧専用。サイト内でのエントリーや座席予約は行わないため、申込に関わる
// 項目や状態は持たない。
// ---------------------------------------------------------------------------

type TournamentRow = {
  id: string
  name: string
  countryName: string
  cityName: string | null
  venueName: string | null
  startDate: Date | null
  endDate: Date | null
  mainEventBuyIn: string | null
  guaranteeText: string | null
  imageUrl: string | null
  detailUrl: string | null
  summary: string | null
  body: string | null
  sortOrder: number
  status: string
}

function rowToItem(row: TournamentRow): TournamentItem {
  return {
    id: row.id,
    name: row.name,
    countryName: row.countryName,
    cityName: row.cityName,
    venueName: row.venueName,
    startDate: row.startDate ? row.startDate.toISOString().slice(0, 10) : null,
    endDate: row.endDate ? row.endDate.toISOString().slice(0, 10) : null,
    mainEventBuyIn: row.mainEventBuyIn,
    guaranteeText: row.guaranteeText,
    imageUrl: row.imageUrl,
    detailUrl: row.detailUrl,
    summary: row.summary,
    body: row.body,
    sortOrder: row.sortOrder,
    status: (row.status === "active" || row.status === "archived" ? row.status : "draft") as TournamentItem["status"],
  }
}

/**
 * 公開中の大会を開催日の近い順に取得する。
 * 終了済み（endDate が過去）は既定で除外する。
 */
export async function getPublishedTournaments(options?: {
  limit?: number
  includeFinished?: boolean
}): Promise<TournamentItem[]> {
  try {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const rows = await db.tournament.findMany({
      where: {
        status: "active",
        ...(options?.includeFinished
          ? {}
          : { OR: [{ endDate: null }, { endDate: { gte: today } }] }),
      },
      // 日程未定は末尾に置きたいので startDate の nulls last を指定する
      orderBy: [{ startDate: { sort: "asc", nulls: "last" } }, { sortOrder: "asc" }],
      take: options?.limit ?? 60,
    })
    return rows.map((row) => rowToItem(row as TournamentRow))
  } catch {
    return []
  }
}

export async function getPublishedTournament(id: string): Promise<TournamentItem | null> {
  try {
    const row = await db.tournament.findFirst({ where: { id, status: "active" } })
    return row ? rowToItem(row as TournamentRow) : null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// 管理
// ---------------------------------------------------------------------------

export async function getAdminTournaments(): Promise<TournamentItem[]> {
  await requireAdmin()
  try {
    const rows = await db.tournament.findMany({
      orderBy: [{ startDate: { sort: "asc", nulls: "last" } }, { sortOrder: "asc" }],
    })
    return rows.map((row) => rowToItem(row as TournamentRow))
  } catch {
    return []
  }
}

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "日付は YYYY-MM-DD 形式で入力してください")
  .optional()
  .or(z.literal(""))

const tournamentSchema = z
  .object({
    name: z.string().trim().min(1, "大会名を入力してください").max(120),
    countryName: z.string().trim().min(1, "開催国を入力してください").max(60),
    cityName: z.string().trim().max(60).optional().or(z.literal("")),
    venueName: z.string().trim().max(120).optional().or(z.literal("")),
    startDate: dateSchema,
    endDate: dateSchema,
    mainEventBuyIn: z.string().trim().max(60).optional().or(z.literal("")),
    guaranteeText: z.string().trim().max(60).optional().or(z.literal("")),
    imageUrl: z
      .string()
      .refine(
        (value) =>
          value === "" ||
          (value.startsWith("/") && !value.startsWith("//")) ||
          (/^https?:\/\//i.test(value) && z.string().url().safeParse(value).success),
        "画像URLが不正です",
      )
      .optional(),
    detailUrl: z
      .string()
      .refine(
        (value) => value === "" || (/^https?:\/\//i.test(value) && z.string().url().safeParse(value).success),
        "リンクURLは http/https で入力してください",
      )
      .optional(),
    summary: z.string().trim().max(200).optional().or(z.literal("")),
    body: z.string().trim().max(5000).optional().or(z.literal("")),
    sortOrder: z.number().int().min(0).max(999).default(0),
    status: z.enum(["draft", "active", "archived"]),
  })
  .superRefine((value, context) => {
    if (value.startDate && value.endDate && value.startDate > value.endDate) {
      context.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "開催終了日は開始日以降にしてください",
      })
    }
  })

export type TournamentInput = z.input<typeof tournamentSchema>

function toData(d: z.output<typeof tournamentSchema>) {
  return {
    name: d.name,
    countryName: d.countryName,
    cityName: d.cityName || null,
    venueName: d.venueName || null,
    startDate: d.startDate ? new Date(d.startDate) : null,
    endDate: d.endDate ? new Date(d.endDate) : null,
    mainEventBuyIn: d.mainEventBuyIn || null,
    guaranteeText: d.guaranteeText || null,
    imageUrl: d.imageUrl || null,
    detailUrl: d.detailUrl || null,
    summary: d.summary || null,
    body: d.body || null,
    sortOrder: d.sortOrder,
    status: d.status,
  }
}

export async function createTournament(
  input: TournamentInput,
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdmin()
  const parsed = tournamentSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "入力内容を確認してください" }
  }
  try {
    const created = await db.tournament.create({
      data: { ...toData(parsed.data), createdBy: admin.id },
      select: { id: true },
    })
    revalidateTournaments()
    return { success: true, data: created }
  } catch (e) {
    return { success: false, error: actionErrorMessage("tournaments.createTournament", e, "作成に失敗しました", { allowPlainError: true }) }
  }
}

export async function updateTournament(
  id: string,
  input: TournamentInput,
): Promise<ActionResult> {
  await requireAdmin()
  const parsed = tournamentSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "入力内容を確認してください" }
  }
  try {
    await db.tournament.update({ where: { id }, data: toData(parsed.data) })
    revalidateTournaments()
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: actionErrorMessage("tournaments.updateTournament", e, "更新に失敗しました", { allowPlainError: true }) }
  }
}

export async function setTournamentStatus(
  id: string,
  status: "draft" | "active" | "archived",
): Promise<ActionResult> {
  await requireAdmin()
  try {
    await db.tournament.update({ where: { id }, data: { status } })
    revalidateTournaments()
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "ステータスの変更に失敗しました" }
  }
}

export async function deleteTournament(id: string): Promise<ActionResult> {
  await requireAdmin()
  try {
    await db.tournament.delete({ where: { id } })
    revalidateTournaments()
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "削除に失敗しました" }
  }
}

function revalidateTournaments() {
  revalidatePath("/")
  revalidatePath("/events")
  revalidatePath("/admin/tournaments")
}
