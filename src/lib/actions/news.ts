"use server"

import { db } from "@/lib/db"
import { requireAdmin } from "@/lib/auth/require-role"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import type { ActionResult } from "./types"
import {
  DEFAULT_NEWS_CATEGORIES,
  FEATURED_NEWS_KEY,
  type NewsArticle,
  type NewsCategory,
} from "@/lib/news"

// ---------------------------------------------------------------------------
// ニュース / 特集
//
// 記事は既存の content_items を kind=news|feature で流用する（管理画面と
// 画像アップロードをそのまま使えるため）。分類は category に NewsCategory.key
// を持つ。ラベルを変えても割当が壊れないよう key は不変。
// ---------------------------------------------------------------------------

type CategoryRow = {
  id: string
  key: string
  label: string
  sortOrder: number
  status: string
}

function rowToCategory(row: CategoryRow): NewsCategory {
  return {
    id: row.id,
    key: row.key,
    label: row.label,
    sortOrder: row.sortOrder,
    status: row.status === "archived" ? "archived" : "active",
  }
}

async function readCategories(includeArchived: boolean): Promise<NewsCategory[]> {
  try {
    const rows = await db.newsCategory.findMany({
      where: includeArchived ? {} : { status: "active" },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    })
    if (rows.length === 0) return DEFAULT_NEWS_CATEGORIES
    return rows.map(rowToCategory)
  } catch {
    // テーブル未作成（マイグレーション未適用）でも既定の分類で動かす
    return DEFAULT_NEWS_CATEGORIES
  }
}

/** 公開向け（認証不要） */
export async function getNewsCategories(): Promise<NewsCategory[]> {
  return readCategories(false)
}

/** 管理画面向け */
export async function getAdminNewsCategories(): Promise<NewsCategory[]> {
  await requireAdmin()
  return readCategories(true)
}

const labelSchema = z
  .string()
  .trim()
  .min(1, "カテゴリー名を入力してください")
  .max(30, "カテゴリー名は30文字以内で入力してください")

function categoryKeyFromLabel(label: string, taken: Set<string>) {
  // 日本語ラベルはスラッグ化できないため、ASCIIのみ利用し衝突時は連番を足す
  const ascii = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24)
  const base = ascii.length >= 2 ? ascii : "category"
  if (!taken.has(base)) return base
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `${base}_${i}`
    if (!taken.has(candidate)) return candidate
  }
  return `${base}_${taken.size}`
}

export async function createNewsCategory(
  input: { label: string },
): Promise<ActionResult<{ id: string; key: string }>> {
  await requireAdmin()
  const parsed = z.object({ label: labelSchema }).safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "入力内容を確認してください" }
  }
  try {
    const existing = await db.newsCategory.findMany({ select: { key: true, sortOrder: true } })
    if (existing.length >= 30) return { success: false, error: "カテゴリーは30個までです" }
    const key = categoryKeyFromLabel(parsed.data.label, new Set(existing.map((c) => c.key)))
    const maxOrder = existing.reduce((max, c) => Math.max(max, c.sortOrder), 0)
    const created = await db.newsCategory.create({
      data: { key, label: parsed.data.label, sortOrder: maxOrder + 1, status: "active" },
      select: { id: true, key: true },
    })
    revalidateNews()
    return { success: true, data: created }
  } catch {
    return { success: false, error: "カテゴリーの追加に失敗しました" }
  }
}

export async function updateNewsCategory(
  id: string,
  input: { label: string },
): Promise<ActionResult> {
  await requireAdmin()
  const parsed = z.object({ label: labelSchema }).safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "入力内容を確認してください" }
  }
  try {
    await db.newsCategory.update({ where: { id }, data: { label: parsed.data.label } })
    revalidateNews()
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "カテゴリーの更新に失敗しました" }
  }
}

export async function reorderNewsCategories(ids: string[]): Promise<ActionResult> {
  await requireAdmin()
  const parsed = z.array(z.string().min(1)).min(1).max(50).safeParse(ids)
  if (!parsed.success) return { success: false, error: "並び順の指定が不正です" }
  try {
    await db.$transaction(
      parsed.data.map((id, index) =>
        db.newsCategory.update({ where: { id }, data: { sortOrder: index + 1 } }),
      ),
    )
    revalidateNews()
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "並び替えに失敗しました" }
  }
}

/** カテゴリーを削除する。所属記事は分類なしに戻すだけで記事自体は残す。 */
export async function deleteNewsCategory(
  id: string,
): Promise<ActionResult<{ clearedCount: number }>> {
  await requireAdmin()
  try {
    const category = await db.newsCategory.findUnique({ where: { id } })
    if (!category) return { success: false, error: "カテゴリーが見つかりません" }
    const cleared = await db.contentItem.updateMany({
      where: { category: category.key },
      data: { category: null },
    })
    await db.newsCategory.delete({ where: { id } })
    revalidateNews()
    return { success: true, data: { clearedCount: cleared.count } }
  } catch {
    return { success: false, error: "カテゴリーの削除に失敗しました" }
  }
}

// ---------------------------------------------------------------------------
// 記事の取得（公開・認証不要）
// ---------------------------------------------------------------------------

type ArticleRow = {
  id: string
  kind: string
  title: string
  summary: string | null
  body: string | null
  imageUrl: string | null
  category: string | null
  placement: string
  displayStart: Date | null
  sortOrder: number
  status: string
  createdAt: Date
}

function rowToArticle(row: ArticleRow, labels: Map<string, string>): NewsArticle {
  return {
    id: row.id,
    kind: row.kind === "feature" ? "feature" : "news",
    title: row.title,
    summary: row.summary,
    body: row.body,
    imageUrl: row.imageUrl,
    category: row.category,
    categoryLabel: row.category ? labels.get(row.category) ?? null : null,
    placement: row.placement ?? "latest_news",
    // 公開日が未設定の記事は作成日を公開日として扱う
    publishedAt: (row.displayStart ?? row.createdAt).toISOString().slice(0, 10),
    sortOrder: row.sortOrder,
    status: (row.status === "active" || row.status === "archived" ? row.status : "draft") as NewsArticle["status"],
  }
}

function publishedWhere(kind: "news" | "feature") {
  // 公開日/終了日は日付だけの値。日付入力の "2026-08-27" は UTC 0時として
  // 保存されるため、「今日0時」と比べると当日中は公開されない。
  // 開始は「今日の終わり」、終了は「今日の始まり」と比べて日単位で判定する。
  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)
  const endOfToday = new Date()
  endOfToday.setHours(23, 59, 59, 999)
  return {
    // 特集には、注目ニュース枠に置いたニュースも並べる（トップの注目枠と特集欄の両方に出す）
    ...(kind === "feature"
      ? { OR: [{ kind: "feature" }, { kind: "news", placement: FEATURED_NEWS_KEY }] }
      : { kind }),
    status: "active",
    AND: [
      { OR: [{ displayStart: null }, { displayStart: { lte: endOfToday } }] },
      { OR: [{ displayEnd: null }, { displayEnd: { gte: startOfToday } }] },
    ],
  }
}

async function categoryLabelMap(): Promise<Map<string, string>> {
  const categories = await readCategories(true)
  return new Map(categories.map((c) => [c.key, c.label]))
}

/**
 * 公開中の記事を新しい順に取得する。
 * category に NewsCategory.key を渡すと絞り込む。
 */
export async function getPublishedArticles(options?: {
  kind?: "news" | "feature"
  category?: string | null
  limit?: number
}): Promise<NewsArticle[]> {
  const kind = options?.kind ?? "news"
  try {
    const rows = await db.contentItem.findMany({
      where: {
        ...publishedWhere(kind),
        ...(options?.category ? { category: options.category } : {}),
      },
      orderBy: [{ displayStart: "desc" }, { createdAt: "desc" }],
      take: options?.limit ?? 60,
    })
    const labels = await categoryLabelMap()
    return rows.map((row) => rowToArticle(row as ArticleRow, labels))
  } catch {
    return []
  }
}

/** 記事1件。非公開・存在しない場合は null。 */
export async function getPublishedArticle(id: string): Promise<NewsArticle | null> {
  try {
    const row = await db.contentItem.findFirst({
      where: { id, status: "active", kind: { in: ["news", "feature"] } },
    })
    if (!row) return null
    const labels = await categoryLabelMap()
    return rowToArticle(row as ArticleRow, labels)
  } catch {
    return null
  }
}

function revalidateNews() {
  revalidatePath("/")
  revalidatePath("/news")
  revalidatePath("/features")
  revalidatePath("/admin/content")
}
