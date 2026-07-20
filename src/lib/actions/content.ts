"use server"

import { db } from "@/lib/db"
import { requireAdmin } from "@/lib/auth/require-role"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import type { ActionResult } from "./types"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ContentItem = {
  id: string
  kind: "promo" | "ad"
  title: string
  summary: string | null
  body: string | null
  imageUrl: string | null
  linkUrl: string | null
  sponsor: string | null
  placement: "top_hero" | "inline"
  displayStart: string | null
  displayEnd: string | null
  sortOrder: number
  status: "draft" | "active" | "archived"
  targetAllRooms: boolean
  targetRoomIds: string[]
  targetRoomNames: string[]
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

function rowToContentItem(row: {
  id: string
  kind: string
  title: string
  summary: string | null
  body: string | null
  imageUrl: string | null
  linkUrl: string | null
  sponsor: string | null
  placement: string
  displayStart: Date | null
  displayEnd: Date | null
  sortOrder: number
  status: string
  targetAllRooms: boolean
  targetRoomIds: string[]
  createdBy: string | null
  createdAt: Date
  updatedAt: Date
}, roomNames: Map<string, string>): ContentItem {
  return {
    id: row.id,
    kind: (row.kind ?? "promo") as "promo" | "ad",
    title: row.title,
    summary: row.summary,
    body: row.body,
    imageUrl: row.imageUrl,
    linkUrl: row.linkUrl,
    sponsor: row.sponsor,
    placement: (row.placement ?? "inline") as "top_hero" | "inline",
    displayStart: row.displayStart ? row.displayStart.toISOString().slice(0, 10) : null,
    displayEnd: row.displayEnd ? row.displayEnd.toISOString().slice(0, 10) : null,
    sortOrder: row.sortOrder,
    status: (row.status ?? "draft") as "draft" | "active" | "archived",
    targetAllRooms: row.targetAllRooms,
    targetRoomIds: row.targetRoomIds,
    targetRoomNames: row.targetRoomIds.map((id) => roomNames.get(id) ?? id),
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

async function rowsToContentItems(
  rows: Parameters<typeof rowToContentItem>[0][],
): Promise<ContentItem[]> {
  const roomIds = Array.from(new Set(rows.flatMap((row) => row.targetRoomIds)))
  const rooms = roomIds.length
    ? await db.pokerRoom.findMany({
        where: { id: { in: roomIds } },
        select: { id: true, name: true, country: { select: { name: true } } },
      })
    : []
  const roomNames = new Map(
    rooms.map((room) => [room.id, `${room.name}（${room.country.name}）`]),
  )
  return rows.map((row) => rowToContentItem(row, roomNames))
}

// ---------------------------------------------------------------------------
// Public: トップページ向け公開コンテンツ取得（認証不要）
// ---------------------------------------------------------------------------

export async function getPublishedContent(): Promise<ContentItem[]> {
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const rows = await db.contentItem.findMany({
    where: {
      status: "active",
      AND: [
        { OR: [{ displayStart: null }, { displayStart: { lte: today } }] },
        { OR: [{ displayEnd: null }, { displayEnd: { gte: today } }] },
      ],
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
  })
  return rowsToContentItems(rows)
}

// ---------------------------------------------------------------------------
// Admin: 全件取得（ドラフト・アーカイブ含む）
// ---------------------------------------------------------------------------

type AdminContentFilter = "all" | "draft" | "active" | "archived"

export async function getAdminContent(
  filter: AdminContentFilter = "all",
): Promise<ContentItem[]> {
  await requireAdmin()
  const rows = await db.contentItem.findMany({
    where: filter === "all" ? {} : { status: filter },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
  })
  return rowsToContentItems(rows)
}

// ---------------------------------------------------------------------------
// Admin: 新規作成
// ---------------------------------------------------------------------------

const contentSchema = z.object({
  kind: z.enum(["promo", "ad"]),
  title: z.string().min(1).max(120),
  summary: z.string().max(200).optional(),
  body: z.string().max(5000).optional(),
  imageUrl: z
    .string()
    .refine(
      (value) =>
        value === "" ||
        value.startsWith("/api/content/image?key=") ||
        z.string().url().safeParse(value).success,
      "画像URLが不正です",
    )
    .optional(),
  linkUrl: z.string().url().optional().or(z.literal("")),
  sponsor: z.string().max(80).optional(),
  placement: z.enum(["top_hero", "inline"]),
  displayStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  displayEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  sortOrder: z.number().int().min(1).max(999),
  status: z.enum(["draft", "active", "archived"]),
  targetAllRooms: z.boolean().default(true),
  targetRoomIds: z.array(z.string().min(1)).max(100).default([]),
}).superRefine((value, context) => {
  if (value.kind === "promo" && !value.targetAllRooms && value.targetRoomIds.length === 0) {
    context.addIssue({
      code: "custom",
      path: ["targetRoomIds"],
      message: "対象店舗を1店舗以上選択してください",
    })
  }
})

type ContentInput = z.infer<typeof contentSchema>

async function normalizeContentTargets(input: ContentInput) {
  if (input.kind !== "promo" || input.targetAllRooms) {
    return { targetAllRooms: true, targetRoomIds: [] as string[] }
  }

  const targetRoomIds = Array.from(new Set(input.targetRoomIds))
  const roomCount = await db.pokerRoom.count({
    where: { id: { in: targetRoomIds }, status: "active" },
  })
  if (roomCount !== targetRoomIds.length) return null
  return { targetAllRooms: false, targetRoomIds }
}

function revalidatePublishedContent() {
  revalidatePath("/api/content/published")
  revalidatePath("/")
  revalidatePath("/player/home")
}

export async function createContent(
  input: ContentInput,
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdmin()
  const parsed = contentSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: "入力内容を確認してください" }
  }
  const d = parsed.data
  try {
    const targets = await normalizeContentTargets(d)
    if (!targets) return { success: false, error: "対象店舗を確認してください" }
    const item = await db.contentItem.create({
      data: {
        kind: d.kind,
        title: d.title,
        summary: d.summary || null,
        body: d.body || null,
        imageUrl: d.imageUrl || null,
        linkUrl: d.linkUrl || null,
        sponsor: d.sponsor || null,
        placement: d.placement,
        displayStart: d.displayStart ? new Date(d.displayStart) : null,
        displayEnd: d.displayEnd ? new Date(d.displayEnd) : null,
        sortOrder: d.sortOrder,
        status: d.status,
        ...targets,
        createdBy: admin.id,
      },
    })
    revalidatePublishedContent()
    return { success: true, data: { id: item.id } }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "作成に失敗しました" }
  }
}

// ---------------------------------------------------------------------------
// Admin: 更新
// ---------------------------------------------------------------------------

export async function updateContent(
  id: string,
  input: ContentInput,
): Promise<ActionResult> {
  await requireAdmin()
  const parsed = contentSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: "入力内容を確認してください" }
  }
  const d = parsed.data
  try {
    const targets = await normalizeContentTargets(d)
    if (!targets) return { success: false, error: "対象店舗を確認してください" }
    await db.contentItem.update({
      where: { id },
      data: {
        kind: d.kind,
        title: d.title,
        summary: d.summary || null,
        body: d.body || null,
        imageUrl: d.imageUrl || null,
        linkUrl: d.linkUrl || null,
        sponsor: d.sponsor || null,
        placement: d.placement,
        displayStart: d.displayStart ? new Date(d.displayStart) : null,
        displayEnd: d.displayEnd ? new Date(d.displayEnd) : null,
        sortOrder: d.sortOrder,
        status: d.status,
        ...targets,
      },
    })
    revalidatePublishedContent()
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "更新に失敗しました" }
  }
}

// ---------------------------------------------------------------------------
// Admin: ステータス変更
// ---------------------------------------------------------------------------

export async function setContentStatus(
  id: string,
  status: "draft" | "active" | "archived",
): Promise<ActionResult> {
  await requireAdmin()
  try {
    await db.contentItem.update({ where: { id }, data: { status } })
    revalidatePublishedContent()
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "更新に失敗しました" }
  }
}

// ---------------------------------------------------------------------------
// Admin: 削除
// ---------------------------------------------------------------------------

export async function deleteContent(id: string): Promise<ActionResult> {
  await requireAdmin()
  try {
    await db.contentItem.delete({ where: { id } })
    revalidatePublishedContent()
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "削除に失敗しました" }
  }
}
