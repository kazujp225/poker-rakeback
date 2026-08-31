"use server"

import { db } from "@/lib/db"
import { requireAdmin } from "@/lib/auth/require-role"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import type { ActionResult } from "./types"
import {
  DEFAULT_CONTENT_SECTIONS as DEFAULT_SECTIONS,
  FALLBACK_SECTION_KEY,
  SYSTEM_SECTION_KEYS,
  type ContentSection,
} from "@/lib/content-sections"

// ---------------------------------------------------------------------------
// プレイヤーホーム/LPの表示枠（セクション）マスタ
//
// ContentItem.placement はここの key を参照する。ラベルを変更しても割当が
// 壊れないよう、key は作成時に決めたら変えない。
// 型と定数は "use server" 制約のため @/lib/content-sections に置いている。
// ---------------------------------------------------------------------------

type SectionRow = {
  id: string
  key: string
  label: string
  eyebrow: string | null
  sortOrder: number
  isSystem: boolean
  status: string
}

function rowToSection(row: SectionRow): ContentSection {
  return {
    id: row.id,
    key: row.key,
    label: row.label,
    eyebrow: row.eyebrow,
    sortOrder: row.sortOrder,
    isSystem: row.isSystem,
    status: (row.status === "archived" ? "archived" : "active") as ContentSection["status"],
  }
}

async function readSections(includeArchived: boolean): Promise<ContentSection[]> {
  try {
    const rows = await db.contentSection.findMany({
      where: includeArchived ? {} : { status: "active" },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    })
    if (rows.length === 0) return DEFAULT_SECTIONS
    return rows.map(rowToSection)
  } catch {
    // テーブル未作成（マイグレーション未適用）でも既定の枠で動かす
    return DEFAULT_SECTIONS
  }
}

/** 公開向け（認証不要）。有効な枠のみを並び順で返す。 */
export async function getContentSections(): Promise<ContentSection[]> {
  return readSections(false)
}

/** 管理画面向け。アーカイブ済みも含めて返す。 */
export async function getAdminContentSections(): Promise<ContentSection[]> {
  await requireAdmin()
  return readSections(true)
}

const labelSchema = z.string().trim().min(1, "枠の名称を入力してください").max(30, "枠の名称は30文字以内で入力してください")
const eyebrowSchema = z
  .string()
  .trim()
  .max(20, "英字ラベルは20文字以内で入力してください")
  .optional()
  .or(z.literal(""))

function sectionKeyFromLabel(label: string, taken: Set<string>) {
  // 日本語ラベルはスラッグ化できないので、ASCIIのみ利用しつつ衝突時は連番を足す。
  const ascii = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24)
  const base = ascii.length >= 2 ? ascii : "section"
  if (!taken.has(base)) return base
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `${base}_${i}`
    if (!taken.has(candidate)) return candidate
  }
  return `${base}_${Date.now()}`
}

export async function createContentSection(input: {
  label: string
  eyebrow?: string
}): Promise<ActionResult<{ id: string; key: string }>> {
  await requireAdmin()
  const parsed = z.object({ label: labelSchema, eyebrow: eyebrowSchema }).safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "入力内容を確認してください" }
  }

  try {
    const existing = await db.contentSection.findMany({ select: { key: true, sortOrder: true } })
    if (existing.length >= 20) {
      return { success: false, error: "表示枠は20個までです" }
    }
    const key = sectionKeyFromLabel(parsed.data.label, new Set(existing.map((s) => s.key)))
    const maxOrder = existing.reduce((max, s) => Math.max(max, s.sortOrder), -1)
    const created = await db.contentSection.create({
      data: {
        key,
        label: parsed.data.label,
        eyebrow: parsed.data.eyebrow?.trim() || null,
        sortOrder: maxOrder + 1,
        isSystem: false,
        status: "active",
      },
      select: { id: true, key: true },
    })
    // 実際の取得先である sections API を無効化しないと、
    // 300秒キャッシュのあいだ変更が反映されない。
    revalidatePath("/api/content/sections")
    revalidatePath("/api/content/published")
    revalidatePath("/admin/content")
    return { success: true, data: created }
  } catch {
    return { success: false, error: "表示枠の追加に失敗しました" }
  }
}

export async function updateContentSection(
  id: string,
  input: { label: string; eyebrow?: string },
): Promise<ActionResult> {
  await requireAdmin()
  const parsed = z.object({ label: labelSchema, eyebrow: eyebrowSchema }).safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "入力内容を確認してください" }
  }

  try {
    await db.contentSection.update({
      where: { id },
      data: {
        label: parsed.data.label,
        eyebrow: parsed.data.eyebrow?.trim() || null,
      },
    })
    // 実際の取得先である sections API を無効化しないと、
    // 300秒キャッシュのあいだ変更が反映されない。
    revalidatePath("/api/content/sections")
    revalidatePath("/api/content/published")
    revalidatePath("/admin/content")
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "表示枠の更新に失敗しました" }
  }
}

/** 並び順を配列の順番で振り直す。 */
export async function reorderContentSections(ids: string[]): Promise<ActionResult> {
  await requireAdmin()
  const parsed = z.array(z.string().min(1)).min(1).max(50).safeParse(ids)
  if (!parsed.success) return { success: false, error: "並び順の指定が不正です" }

  try {
    await db.$transaction(
      parsed.data.map((id, index) =>
        db.contentSection.update({ where: { id }, data: { sortOrder: index } }),
      ),
    )
    // 実際の取得先である sections API を無効化しないと、
    // 300秒キャッシュのあいだ変更が反映されない。
    revalidatePath("/api/content/sections")
    revalidatePath("/api/content/published")
    revalidatePath("/admin/content")
    return { success: true, data: undefined }
  } catch {
    return { success: false, error: "並び替えに失敗しました" }
  }
}

/**
 * 枠を削除する。所属コンテンツは失わずに「その他」へ寄せる。
 * 組み込み枠（top_hero / other）は削除不可。
 */
export async function deleteContentSection(
  id: string,
): Promise<ActionResult<{ movedCount: number }>> {
  await requireAdmin()
  try {
    const section = await db.contentSection.findUnique({ where: { id } })
    if (!section) return { success: false, error: "表示枠が見つかりません" }
    if (section.isSystem || SYSTEM_SECTION_KEYS.includes(section.key as (typeof SYSTEM_SECTION_KEYS)[number])) {
      return { success: false, error: "この表示枠は削除できません（名称の変更は可能です）" }
    }

    const moved = await db.contentItem.updateMany({
      where: { placement: section.key },
      data: { placement: FALLBACK_SECTION_KEY },
    })
    await db.contentSection.delete({ where: { id } })

    // 実際の取得先である sections API を無効化しないと、
    // 300秒キャッシュのあいだ変更が反映されない。
    revalidatePath("/api/content/sections")
    revalidatePath("/api/content/published")
    revalidatePath("/admin/content")
    return { success: true, data: { movedCount: moved.count } }
  } catch {
    return { success: false, error: "表示枠の削除に失敗しました" }
  }
}
