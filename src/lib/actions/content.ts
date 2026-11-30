"use server"

import { actionErrorMessage } from "@/lib/errors"
import { db } from "@/lib/db"
import { requireAdmin, requireShopStaff } from "@/lib/auth/require-role"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { sessionVisibleOnApplication } from "@/lib/sessions/selected-promo"
import { excludedApplicationIds } from "@/lib/sessions/settlement"
import { Prisma } from "@/generated/prisma/client"
import type { ActionResult } from "./types"
import { FALLBACK_SECTION_KEY } from "@/lib/content-sections"
import { addDays, FALLBACK_TIMEZONE, localParts } from "@/lib/time/zoned-date"
import { sessionLocalDays, visitOverlapsSession } from "@/lib/promo/visit-overlap"
import { articlePlacement, FEATURED_NEWS_KEY, TOP_ARTICLE_PLACEMENTS } from "@/lib/news"
import { calculateRatePlayPeriods, calculateRatePlaySegments, reconcileRatePlaySegments } from "@/lib/points/rate-segments"
import { PROMO_APPLICATION_APPROVED_STATUSES } from "@/lib/promo/application-period"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ContentItem = {
  id: string
  kind: "promo" | "ad" | "news" | "feature"
  // ニュース/特集の分類（NewsCategory.key）
  category: string | null
  title: string
  summary: string | null
  body: string | null
  imageUrl: string | null
  sponsor: string | null
  // ContentSection.key（組み込み枠 + 管理者が追加した枠）。旧値 inline も残る。
  placement: string
  displayStart: string | null
  displayEnd: string | null
  sortOrder: number
  status: "draft" | "active" | "archived"
  targetAllRooms: boolean
  requiresPassport?: boolean
  requiresFlightTicket?: boolean
  targetRoomIds: string[]
  targetRoomNames: string[]
  pointGrant: PromotionPointGrant | null
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

export type ContinuousTier = { minHours: number; intervalMinutes: number; points: number }

// rateLabel が空文字の行は「その他のレート／全レート共通」として、どのレート指定にも当たらない時に使う。
export type PromotionPointGrant =
  | { type: "per_buyin"; rates: { rateLabel: string; pointsPerBuyin: number }[] }
  | {
      type: "continuous"
      pointsPerHour: number
      tiers?: ContinuousTier[]
      rateTiers?: { rateLabel: string; tiers: ContinuousTier[] }[]
    }
  | {
      type: "achievement"
      // 後方互換のため単一値も保持（tiers の先頭と同じ）
      requiredHours: number
      bonusPoints: number
      // 複数の達成条件（10h→X pt, 25h→Y pt ...）
      tiers?: { requiredHours: number; bonusPoints: number }[]
    }

type ContentRow = {
  id: string
  kind: string
  category: string | null
  title: string
  summary: string | null
  body: string | null
  imageUrl: string | null
  sponsor: string | null
  placement: string
  displayStart: Date | null
  displayEnd: Date | null
  sortOrder: number
  status: string
  targetAllRooms: boolean
  requiresPassport?: boolean
  requiresFlightTicket?: boolean
  targetRoomIds: string[]
  createdBy: string | null
  createdAt: Date
  updatedAt: Date
  pointCampaign?: {
    id: string
    status: string
    rules: Array<{
      type: string
      params: unknown
      status: string
      targetRateLabels?: string[]
    }>
  } | null
}

function numericParam(params: unknown, key: string) {
  if (!params || typeof params !== "object" || Array.isArray(params)) return 0
  const value = (params as Record<string, unknown>)[key]
  const number = typeof value === "number" ? value : Number(value)
  return Number.isFinite(number) ? number : 0
}

function ruleRateLabel(rule: { targetRateLabels?: string[] }) {
  return rule.targetRateLabels?.[0]?.trim() ?? ""
}

function continuousTiersFromParams(params: unknown): ContinuousTier[] {
  const p = (params ?? {}) as Record<string, unknown>
  if (Array.isArray(p.tiers)) return p.tiers as ContinuousTier[]
  const intervalMinutes = numericParam(params, "minutesPerPoint")
  const points = numericParam(params, "pointsPerUnit")
  return intervalMinutes > 0 && points > 0 ? [{ minHours: 0, intervalMinutes, points }] : []
}

function pointGrantFromRow(row: ContentRow): PromotionPointGrant | null {
  const activeRules = row.pointCampaign?.rules.filter((item) => item.status === "active") ?? []
  // 共通（レート指定なし）の条件を先頭に読む。
  const rule = activeRules.find((item) => !ruleRateLabel(item)) ?? activeRules[0]
  if (!rule) return null
  if (rule.type === "per_buyin") {
    const rates = activeRules
      .filter((item) => item.type === "per_buyin")
      .map((item) => ({ rateLabel: ruleRateLabel(item), pointsPerBuyin: numericParam(item.params, "pointsPerBuyin") }))
      .filter((item) => item.pointsPerBuyin > 0)
    return rates.length > 0 ? { type: "per_buyin", rates } : null
  }
  if (rule.type === "achievement") {
    // 複数マイルストーン(params.milestones)を優先して読み取る
    const p = (rule.params ?? {}) as Record<string, unknown>
    const rawTiers = Array.isArray(p.milestones) ? p.milestones : []
    const tiers = rawTiers
      .map((m) => {
        const o = (m ?? {}) as Record<string, unknown>
        return {
          requiredHours: Number(o.thresholdHours) || 0,
          bonusPoints: Number(o.points) || 0,
        }
      })
      .filter((t) => t.requiredHours > 0 && t.bonusPoints > 0)
      .sort((a, b) => a.requiredHours - b.requiredHours)
    if (tiers.length > 0) {
      return { type: "achievement", requiredHours: tiers[0].requiredHours, bonusPoints: tiers[0].bonusPoints, tiers }
    }
    // 旧形式（単一）フォールバック
    const requiredHours = numericParam(rule.params, "thresholdMinutes") / 60
    const bonusPoints = numericParam(rule.params, "bonusPoints")
    return requiredHours > 0 && bonusPoints > 0
      ? { type: "achievement", requiredHours, bonusPoints, tiers: [{ requiredHours, bonusPoints }] }
      : null
  }
  const continuousRules = activeRules.filter((item) => item.type === "continuous")
  const common = continuousRules.find((item) => !ruleRateLabel(item))
  const rateTiers = continuousRules
    .filter((item) => ruleRateLabel(item))
    .map((item) => ({ rateLabel: ruleRateLabel(item), tiers: continuousTiersFromParams(item.params) }))
    .filter((item) => item.tiers.length > 0)
  const intervalMinutes = common ? numericParam(common.params, "minutesPerPoint") : 0
  const pointsPerUnit = common ? numericParam(common.params, "pointsPerUnit") : 0
  const hasCommon = intervalMinutes > 0 && pointsPerUnit > 0
  if (!hasCommon && rateTiers.length === 0) return null
  return {
    type: "continuous",
    pointsPerHour: hasCommon ? Math.round((60 / intervalMinutes) * pointsPerUnit) : 0,
    tiers: common && Array.isArray((common.params as Record<string, unknown>)?.tiers)
      ? (common.params as Record<string, unknown>).tiers as ContinuousTier[]
      : undefined,
    ...(rateTiers.length > 0 ? { rateTiers } : {}),
  }
}

function rowToContentItem(row: ContentRow, roomNames: Map<string, string>): ContentItem {
  return {
    id: row.id,
    kind: (row.kind ?? "promo") as ContentItem["kind"],
    category: row.category ?? null,
    title: row.title,
    summary: row.summary,
    body: row.body,
    imageUrl: row.imageUrl,
    sponsor: row.sponsor,
    placement: row.placement ?? "inline",
    displayStart: row.displayStart ? row.displayStart.toISOString().slice(0, 10) : null,
    displayEnd: row.displayEnd ? row.displayEnd.toISOString().slice(0, 10) : null,
    sortOrder: row.sortOrder,
    status: (row.status ?? "draft") as "draft" | "active" | "archived",
    targetAllRooms: row.targetAllRooms,
    requiresPassport: row.requiresPassport ?? true,
    requiresFlightTicket: row.requiresFlightTicket ?? true,
    targetRoomIds: row.targetRoomIds,
    targetRoomNames: row.targetRoomIds.map((id) => roomNames.get(id) ?? id),
    pointGrant: row.kind === "promo" ? pointGrantFromRow(row) : null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

async function rowsToContentItems(
  rows: ContentRow[],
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
  try {
    // 公開日/終了日は日付だけの値。日付入力の "2026-08-27" は UTC 0時として
    // 保存されるため「今日0時」と比べると当日中は公開されない。
    // 開始は「今日の終わり」、終了は「今日の始まり」と比べて日単位で判定する。
    const startOfToday = new Date()
    startOfToday.setHours(0, 0, 0, 0)
    const endOfToday = new Date()
    endOfToday.setHours(23, 59, 59, 999)

    const rows = await db.contentItem.findMany({
      where: {
        status: "active",
        // ニュース/特集は公開サイト側で別途扱うため、ここでは対象外にする
        kind: { in: ["promo", "ad"] },
        AND: [
          { OR: [{ displayStart: null }, { displayStart: { lte: endOfToday } }] },
          { OR: [{ displayEnd: null }, { displayEnd: { gte: startOfToday } }] },
        ],
      },
      include: {
        pointCampaign: { include: { rules: { orderBy: { createdAt: "desc" } } } },
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    })
    return rowsToContentItems(rows as ContentRow[])
  } catch {
    return []
  }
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
    include: {
      pointCampaign: { include: { rules: { orderBy: { createdAt: "desc" } } } },
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
  })
  return rowsToContentItems(rows as ContentRow[])
}

// ---------------------------------------------------------------------------
// Admin: 新規作成
// ---------------------------------------------------------------------------

const rateLabelSchema = z.string().trim().max(40)
const continuousTiersSchema = z.array(z.object({
  minHours: z.number().min(0).max(10_000),
  intervalMinutes: z.number().int().min(1).max(10_000),
  points: z.number().int().min(1).max(100_000_000),
})).min(1).max(20)

function uniqueRateLabels(rows: { rateLabel: string }[]) {
  const labels = rows.map((row) => row.rateLabel.trim())
  return new Set(labels).size === labels.length
}

const promotionPointGrantSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("per_buyin"),
    rates: z.array(z.object({
      rateLabel: rateLabelSchema,
      pointsPerBuyin: z.number().int().min(1).max(1_000_000),
    })).min(1).max(50).refine(uniqueRateLabels, "同じレートが複数あります"),
  }),
  z.object({
    type: z.literal("continuous"),
    pointsPerHour: z.number().int().min(0).max(1_000_000),
    tiers: continuousTiersSchema.optional(),
    rateTiers: z.array(z.object({
      rateLabel: z.string().trim().min(1, "レートを入力してください").max(40),
      tiers: continuousTiersSchema,
    })).max(50).refine(uniqueRateLabels, "同じレートが複数あります").optional(),
  }),
  z.object({
    type: z.literal("achievement"),
    // 後方互換のための単一値（tiers の先頭と同じ）
    requiredHours: z.number().positive().max(10_000),
    bonusPoints: z.number().int().min(1).max(100_000_000),
    // 複数の達成条件。定義が無いと zod が黙って捨ててしまい、
    // 画面で条件を追加しても1件目しか保存されない。
    tiers: z.array(z.object({
      requiredHours: z.number().positive().max(10_000),
      bonusPoints: z.number().int().min(1).max(100_000_000),
    })).min(1).max(50).optional(),
  }),
])

const contentSchema = z.object({
  kind: z.enum(["promo", "ad", "news", "feature"]),
  // ニュース/特集の分類。キーの実在はサーバー側で検証する
  category: z.string().trim().max(40).optional().or(z.literal("")),
  title: z.string().min(1).max(120),
  summary: z.string().max(200).optional(),
  body: z.string().max(5000).optional(),
  imageUrl: z
    .string()
    .refine(
      (value) =>
        value === "" ||
        // 同一オリジンのパス（アップロード画像の /api/content/image?key=... と、
        // public/ に置いた既定画像の /promo/xxx.jpeg など）。
        // "//example.com" は別ホストを指すプロトコル相対URLなので除外する。
        (value.startsWith("/") && !value.startsWith("//")) ||
        // 外部URLは http/https のみ（zodのurl()は javascript: なども通すため）
        /^https?:\/\//i.test(value) && z.string().url().safeParse(value).success,
      "画像URLが不正です",
    )
    .optional(),
  sponsor: z.string().max(80).optional(),
  // 表示枠は管理者が追加できるためenumで固定しない（キーの実在はサーバー側で検証する）
  placement: z.string().trim().min(1).max(40),
  displayStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  displayEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  sortOrder: z.number().int().min(1).max(999),
  status: z.enum(["draft", "active", "archived"]),
  targetAllRooms: z.boolean().default(true),
  requiresPassport: z.boolean().default(true),
  requiresFlightTicket: z.boolean().default(true),
  targetRoomIds: z.array(z.string().min(1)).max(100).default([]),
  pointGrant: promotionPointGrantSchema.optional().nullable(),
}).superRefine((value, context) => {
  if (value.kind === "promo" && !value.targetAllRooms && value.targetRoomIds.length === 0) {
    context.addIssue({
      code: "custom",
      path: ["targetRoomIds"],
      message: "対象店舗を1店舗以上選択してください",
    })
  }
}).transform((value) => {
  // トップページ記事は種別で掲載先が決まり、注目ニュースは表示枠で表す。
  // 種別と表示枠が食い違った保存（特集なのに特集枠以外など）を防ぐ。
  if (!TOP_ARTICLE_PLACEMENTS.includes(value.placement)) return value
  const kind = value.kind === "feature" ? "feature" : "news"
  return { ...value, kind, placement: articlePlacement(kind, value.placement === FEATURED_NEWS_KEY) }
})

type ContentInput = z.infer<typeof contentSchema>

// 表示枠(placement)は ContentSection の key。管理者が枠を追加・削除できるため、
// 存在しないキーが来た場合は受け皿の「その他」に寄せる（保存を失敗させない）。
async function normalizePlacementKey(placement: string) {
  const key = placement.trim()
  if (!key) return FALLBACK_SECTION_KEY
  try {
    const section = await db.contentSection.findFirst({
      where: { key, status: "active" },
      select: { key: true },
    })
    if (section) return section.key
    const count = await db.contentSection.count()
    // テーブルが空＝マイグレーション直後などは既定キーをそのまま通す
    if (count === 0) return key
  } catch {
    // テーブル未作成でも保存できるようにする
    return key
  }
  return FALLBACK_SECTION_KEY
}

async function normalizeContentTargets(input: ContentInput) {
  if (input.kind !== "promo" || input.targetAllRooms) {
    return { targetAllRooms: true, targetRoomIds: [] as string[] }
  }

  const requested = Array.from(new Set(input.targetRoomIds))
  // 選択IDのうち「今も有効な店舗」だけに絞り込む。
  // 過去に選んだ店舗がアーカイブ/削除されると、その古いIDが残ったままになり
  // 有効な店舗を選んでいても保存時にエラーになる（間欠的な誤エラー）ため、
  // 無効なIDは静かに除外し、有効な店舗が1つも無い時だけエラーにする。
  const validRooms = await db.pokerRoom.findMany({
    where: { id: { in: requested }, status: "active" },
    select: { id: true },
  })
  const targetRoomIds = validRooms.map((r) => r.id)
  // (targetAllRooms=false, targetRoomIds=[]) は「対象店舗なし」として
  // 一切効かない設定になるため、保存を許さない。
  if (targetRoomIds.length === 0) return null
  return { targetAllRooms: false, targetRoomIds }
}

function revalidatePublishedContent(contentId?: string) {
  // 実在するキャッシュ経路だけを無効化する（存在しないパスの指定は死にコード）。
  revalidatePath("/api/content/published")
  revalidatePath("/api/content/sections")
  if (contentId) revalidatePath(`/api/content/${contentId}`)
}

function campaignStatusForContent(status: ContentInput["status"]) {
  if (status === "active") return "active" as const
  if (status === "archived") return "ended" as const
  return "draft" as const
}

function continuousRuleParams(tiers: ContinuousTier[]) {
  return {
    minutesPerPoint: tiers[0]?.intervalMinutes ?? 60,
    pointsPerUnit: tiers[0]?.points ?? 0,
    tiers,
  } satisfies Prisma.InputJsonValue
}

// 付与方式1つを、レートごとの PointRule 行（rateLabel="" は共通）に展開する。
function pointRulesData(pointGrant: PromotionPointGrant): { type: string; rateLabel: string; params: Prisma.InputJsonValue }[] {
  if (pointGrant.type === "per_buyin") {
    return pointGrant.rates.map((rate) => ({
      type: "per_buyin",
      rateLabel: rate.rateLabel.trim(),
      params: { pointsPerBuyin: rate.pointsPerBuyin },
    }))
  }
  if (pointGrant.type === "continuous") {
    const commonTiers = pointGrant.tiers ?? (pointGrant.pointsPerHour > 0
      ? [{ minHours: 0, intervalMinutes: 60, points: pointGrant.pointsPerHour }]
      : [])
    return [
      ...(commonTiers.length > 0 ? [{ type: "continuous", rateLabel: "", params: continuousRuleParams(commonTiers) }] : []),
      ...(pointGrant.rateTiers ?? []).map((group) => ({
        type: "continuous",
        rateLabel: group.rateLabel.trim(),
        params: continuousRuleParams(group.tiers),
      })),
    ]
  }
  return [{ rateLabel: "", ...pointRuleData(pointGrant) }]
}

function pointRuleData(pointGrant: Extract<PromotionPointGrant, { type: "achievement" }>) {
  {
    const tiers = pointGrant.tiers?.length
      ? pointGrant.tiers
      : [{ requiredHours: pointGrant.requiredHours, bonusPoints: pointGrant.bonusPoints }]
    const first = tiers[0]
    return {
      type: "achievement" as const,
      params: {
        // 後方互換のため単一値も残しつつ、複数達成条件を milestones で保存
        thresholdMinutes: Math.round((first?.requiredHours ?? 0) * 60),
        bonusPoints: first?.bonusPoints ?? 0,
        milestones: tiers.map((t) => ({ thresholdHours: t.requiredHours, points: t.bonusPoints })),
      } satisfies Prisma.InputJsonValue,
    }
  }
}

function campaignDates(input: ContentInput) {
  return {
    startDate: input.displayStart || "2000-01-01",
    endDate: input.displayEnd || "2099-12-31",
  }
}

export async function createContent(
  input: ContentInput,
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdmin()
  const parsed = contentSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "入力内容を確認してください" }
  }
  const d = parsed.data
  try {
    const targets = await normalizeContentTargets(d)
    if (!targets) return { success: false, error: "対象店舗が有効ではありません。アーカイブ済みの店舗しか選ばれていないため、有効な店舗を選び直してください" }
    const placement = await normalizePlacementKey(d.placement)
    const item = await db.$transaction(async (tx) => {
      const content = await tx.contentItem.create({
        data: {
          kind: d.kind,
          category: d.category || null,
          title: d.title,
          summary: d.summary || null,
          body: d.body || null,
          imageUrl: d.imageUrl || null,
          linkUrl: null,
          sponsor: d.sponsor || null,
          requiresPassport: d.requiresPassport,
          requiresFlightTicket: d.requiresFlightTicket,
          placement,
          displayStart: d.displayStart ? new Date(d.displayStart) : null,
          displayEnd: d.displayEnd ? new Date(d.displayEnd) : null,
          sortOrder: d.sortOrder,
          status: d.status,
          ...targets,
          createdBy: admin.id,
        },
      })

      if (d.kind === "promo" && d.pointGrant) {
        const rules = pointRulesData(d.pointGrant)
        const dates = campaignDates(d)
        await tx.campaign.create({
          data: {
            promotionId: content.id,
            name: content.title,
            description: "コンテンツ管理で設定する会員限定特典ポイント",
            ...dates,
            status: campaignStatusForContent(d.status),
            rules: {
              create: rules.map((rule) => ({
                type: rule.type,
                targetRateLabels: rule.rateLabel ? [rule.rateLabel] : [],
                targetRateLabel: rule.rateLabel || null,
                params: rule.params,
                status: "active",
              })),
            },
          },
        })
      }

      return content
    })
    revalidatePublishedContent(item.id)
    return { success: true, data: { id: item.id } }
  } catch (e) {
    return { success: false, error: actionErrorMessage("content.createContent", e, "作成に失敗しました", { allowPlainError: true }) }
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
    return { success: false, error: parsed.error.issues[0]?.message ?? "入力内容を確認してください" }
  }
  const d = parsed.data
  try {
    const targets = await normalizeContentTargets(d)
    if (!targets) return { success: false, error: "対象店舗が有効ではありません。アーカイブ済みの店舗しか選ばれていないため、有効な店舗を選び直してください" }
    const placement = await normalizePlacementKey(d.placement)
    await db.$transaction(async (tx) => {
      await tx.contentItem.update({
        where: { id },
        data: {
          kind: d.kind,
          category: d.category || null,
          title: d.title,
          summary: d.summary || null,
          body: d.body || null,
          imageUrl: d.imageUrl || null,
          linkUrl: null,
          sponsor: d.sponsor || null,
          requiresPassport: d.requiresPassport,
          requiresFlightTicket: d.requiresFlightTicket,
          placement,
          displayStart: d.displayStart ? new Date(d.displayStart) : null,
          displayEnd: d.displayEnd ? new Date(d.displayEnd) : null,
          sortOrder: d.sortOrder,
          status: d.status,
          ...targets,
        },
      })

      const existingCampaign = await tx.campaign.findUnique({
        where: { promotionId: id },
        include: { rules: { orderBy: { createdAt: "desc" } } },
      })

      if (d.kind === "promo" && d.pointGrant) {
        const dates = campaignDates(d)
        const campaign = existingCampaign
          ? await tx.campaign.update({
              where: { id: existingCampaign.id },
              data: {
                name: d.title,
                ...dates,
                status: campaignStatusForContent(d.status),
              },
            })
          : await tx.campaign.create({
              data: {
                promotionId: id,
                name: d.title,
                description: "コンテンツ管理で設定する会員限定特典ポイント",
                ...dates,
                status: campaignStatusForContent(d.status),
              },
            })

        // 既存の条件はレートで照合して同じIDのまま更新する。IDを作り直すと、
        // 条件IDに紐づく達成ボーナスなどが二重に付与されるおそれがある。
        const nextRules = pointRulesData(d.pointGrant)
        const activeRules = existingCampaign?.rules.filter((rule) => rule.status === "active") ?? []
        const reused = new Set<string>()
        for (const nextRule of nextRules) {
          const current =
            activeRules.find((rule) => !reused.has(rule.id) && rule.type === nextRule.type && ruleRateLabel(rule) === nextRule.rateLabel) ??
            activeRules.find((rule) => !reused.has(rule.id) && ruleRateLabel(rule) === nextRule.rateLabel && !nextRules.some((other) => other.type === rule.type && other.rateLabel === ruleRateLabel(rule)))
          const data = {
            type: nextRule.type,
            targetRoomId: null,
            targetRateLabel: nextRule.rateLabel || null,
            targetRateLabels: nextRule.rateLabel ? [nextRule.rateLabel] : [],
            params: nextRule.params,
            status: "active",
          }
          if (current) {
            reused.add(current.id)
            await tx.pointRule.update({ where: { id: current.id }, data })
          } else {
            await tx.pointRule.create({ data: { campaignId: campaign.id, ...data } })
          }
        }
        const removedRuleIds = activeRules.filter((rule) => !reused.has(rule.id)).map((rule) => rule.id)
        if (removedRuleIds.length > 0) {
          await tx.pointRule.updateMany({ where: { id: { in: removedRuleIds } }, data: { status: "inactive" } })
        }
      } else if (existingCampaign) {
        await tx.campaign.update({
          where: { id: existingCampaign.id },
          data: { status: "ended" },
        })
        await tx.pointRule.updateMany({
          where: { campaignId: existingCampaign.id },
          data: { status: "inactive" },
        })
      }
    })
    revalidatePublishedContent(id)
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: actionErrorMessage("content.updateContent", e, "更新に失敗しました", { allowPlainError: true }) }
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
    await db.$transaction(async (tx) => {
      await tx.contentItem.update({ where: { id }, data: { status } })
      await tx.campaign.updateMany({
        where: { promotionId: id },
        data: { status: campaignStatusForContent(status) },
      })
    })
    revalidatePublishedContent(id)
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: actionErrorMessage("content.setContentStatus", e, "更新に失敗しました", { allowPlainError: true }) }
  }
}

// ---------------------------------------------------------------------------
// Admin: 削除
// ---------------------------------------------------------------------------

export async function deleteContent(id: string): Promise<ActionResult> {
  await requireAdmin()
  try {
    // 物理削除すると promotionId が null の孤児申込が生まれ、
    // パスポート・航空券画像が同一国の全店舗から見えてしまう。論理削除に限定する。
    const archived = await db.contentItem.updateMany({
      where: { id, status: { not: "archived" } },
      data: { status: "archived" },
    })
    if (archived.count !== 1) {
      const existing = await db.contentItem.findUnique({
        where: { id },
        select: { id: true },
      })
      if (!existing) {
        return { success: false, error: "対象のコンテンツが見つかりません" }
      }
    }
    revalidatePublishedContent(id)
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: actionErrorMessage("content.deleteContent", e, "削除に失敗しました", { allowPlainError: true }) }
  }
}

// 終了済みコンテンツの完全削除。申込・未承認ポイント・ポイント付与の履歴が
// 1件でもあれば孤児データや履歴の欠落になるため拒否し、終了一覧に残す。
export async function purgeContent(id: string): Promise<ActionResult> {
  await requireAdmin()
  try {
    return await db.$transaction(async (tx): Promise<ActionResult> => {
      // 確認〜削除の間に再公開・申込が割り込むと申込の promotionId が SetNull で
      // 孤児化するため、行をロックして状態変更と申込（FK参照）をブロックする。
      await tx.$queryRaw`SELECT id FROM content_items WHERE id = ${id} FOR UPDATE`
      const item = await tx.contentItem.findUnique({
        where: { id },
        select: {
          status: true,
          pointCampaign: { select: { id: true } },
          _count: { select: { promoApplications: true, pointAllocations: true } },
        },
      })
      if (!item) return { success: false, error: "対象のコンテンツが見つかりません" }
      if (item.status !== "archived") {
        return { success: false, error: "公開終了したコンテンツのみ削除できます" }
      }
      const campaignId = item.pointCampaign?.id
      const ledgerCount = campaignId
        ? await tx.pointLedgerEntry.count({ where: { relatedRule: { campaignId } } })
        : 0
      if (item._count.promoApplications > 0 || item._count.pointAllocations > 0 || ledgerCount > 0) {
        return { success: false, error: "申込またはポイントの履歴があるため削除できません" }
      }
      if (campaignId) {
        await tx.pointRule.deleteMany({ where: { campaignId } })
        await tx.campaign.delete({ where: { id: campaignId } })
      }
      // お気に入りは onDelete: Cascade で一緒に消える
      await tx.contentItem.delete({ where: { id } })
      return { success: true, data: undefined }
    })
  } catch (e) {
    return { success: false, error: actionErrorMessage("content.purgeContent", e, "削除に失敗しました", { allowPlainError: true }) }
  } finally {
    revalidatePublishedContent(id)
  }
}

export async function getContentItem(id: string): Promise<ContentItem | null> {
  await requireAdmin()
  const row = await db.contentItem.findUnique({
    where: { id },
    include: {
      pointCampaign: { include: { rules: { orderBy: { createdAt: "desc" } } } },
    },
  })
  if (!row) return null
  const items = await rowsToContentItems([row])
  return items[0]
}

export type PromoReportRecord = {
  date: string
  // 月ごとの絞り込み用（YYYY-MM）。date は年を持たないため別に返す。
  month: string
  name: string
  startTime: string
  endTime: string
  playTime: number
  buyinCount: number
  reward: number
  roomName: string
  rateLabel: string
  note: string | null
  sessionId: string
  tableName: string | null
  seatNo: number | null
}

export type PromoPlayerSummary = {
  name: string
  hours: number
  reward: number
}

export type PromoReportResponse = {
  records: PromoReportRecord[]
  playerSummaries: PromoPlayerSummary[]
}

// プロモレポート1回あたりに読むセッションの上限。訪問期間レンジと併用する。
const PROMO_REPORT_SESSION_LIMIT = 5000
const VISIT_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export async function getPromoReportData(
  promotionId: string,
): Promise<PromoReportResponse> {
  await requireAdmin()
  return buildPromoReport(promotionId, null)
}

/**
 * プロモレポートを作る。roomId を渡すと、その店舗の稼働だけに絞る（店舗スタッフ用）。
 * 店舗を絞るときは、レポート外の稼働に紐づく達成ボーナスの補完は行わない（他店舗の分が混ざるため）。
 */
async function buildPromoReport(
  promotionId: string,
  roomId: string | null,
): Promise<PromoReportResponse> {
  // 1. プロモーション・専用ルール・承認済み申込を取得
  const promo = await db.contentItem.findUnique({
    where: { id: promotionId },
    include: {
      pointCampaign: {
        include: {
          rules: true,
        },
      },
      promoApplications: {
        where: { adminStatus: { in: PROMO_APPLICATION_APPROVED_STATUSES } },
      },
    },
  })
  const rules = promo?.pointCampaign?.rules ?? []
  const ruleIds = rules.map((rule: { id: string }) => rule.id)
  if (!promo) {
    return { records: [], playerSummaries: [] }
  }
  // 店舗用は、その店舗が対象のプロモだけ。
  if (roomId && !promo.targetAllRooms && !promo.targetRoomIds.includes(roomId)) {
    return { records: [], playerSummaries: [] }
  }

  // プロモ条件の時給ポイントを継続型ルールの実パラメータ（minutesPerPoint / pointsPerUnit）から算出（デフォルト1000pt/時間）
  const isTimed = rules.some((rule) => rule.status === "active" && rule.type === "per_buyin")
  let hourlyRate = isTimed ? 0 : 1000
  for (const rule of rules) {
    if (!isTimed && rule.type === "continuous" && rule.params && typeof rule.params === "object") {
      const paramsObj = rule.params as Record<string, unknown>
      const minutesPerPoint = paramsObj.minutesPerPoint
      const pointsPerUnit = paramsObj.pointsPerUnit
      if (
        typeof minutesPerPoint === "number" &&
        minutesPerPoint > 0 &&
        typeof pointsPerUnit === "number" &&
        pointsPerUnit > 0
      ) {
        hourlyRate = (pointsPerUnit * 60) / minutesPerPoint
        break
      }
    }
  }

  // 承認済み申込が無いプロモで完了セッションを全件走査しない。
  if (promo.promoApplications.length === 0) {
    return { records: [], playerSummaries: [] }
  }

  const applicationsByPlayer = new Map<
    string,
    Array<{ id: string; visitStartDate: string; visitEndDate: string }>
  >()
  for (const application of promo.promoApplications) {
    const rows = applicationsByPlayer.get(application.playerId) ?? []
    rows.push(application)
    applicationsByPlayer.set(application.playerId, rows)
  }

  // 2. セッション取得。申込の訪問期間で必ずレンジを絞り、件数上限も付ける。
  const visitStartDates = promo.promoApplications
    .map((application) => application.visitStartDate)
    .filter((date) => VISIT_DATE_PATTERN.test(date))
    .sort()
  const visitEndDates = promo.promoApplications
    .map((application) => application.visitEndDate)
    .filter((date) => VISIT_DATE_PATTERN.test(date))
    .sort()
  if (visitStartDates.length === 0 || visitEndDates.length === 0) {
    return { records: [], playerSummaries: [] }
  }
  // 訪問開始日の前夜に始めて開始日にまたぐ稼働も対象にするため、取得範囲は前後に余裕を取り、
  // 下で店舗の現地日付により絞る。
  const rangeStart = new Date(`${addDays(visitStartDates[0], -2)}T00:00:00.000Z`)
  const rangeEnd = new Date(`${addDays(visitEndDates[visitEndDates.length - 1], 1)}T23:59:59.999Z`)

  const candidateSessions = await db.session.findMany({
    where: {
      status: { in: ["completed", "force_closed"] },
      startedAt: { gte: rangeStart, lte: rangeEnd },
      playerId: { in: [...applicationsByPlayer.keys()] },
      ...(roomId
        ? { roomId }
        : promo.targetAllRooms ? {} : { roomId: { in: promo.targetRoomIds } }),
    },
    take: PROMO_REPORT_SESSION_LIMIT,
    include: {
      player: {
        select: {
          id: true,
          realNameAlpha: true,
          screenName: true,
        },
      },
      room: { select: { name: true, country: { select: { timezone: true } } } },
      currentTable: { select: { name: true } },
      events: {
        select: { eventType: true, occurredAt: true, rateLabel: true },
        orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
      },
      _count: { select: { buyins: { where: { status: "approved" } } } },
      ledger: {
        where: {
          // ルールが無い特典に、他特典の付与行（別の特典名のメモ）を載せない。
          relatedRuleId: { in: ruleIds.length > 0 ? ruleIds : ["__no_promo_rule__"] },
          entryType: { in: ["grant", "grant_bonus", "point2_activate"] },
          status: { in: ["applied", "pending"] },
        },
        select: { pointsDelta: true, note: true, status: true },
      },
    },
    orderBy: { startedAt: "asc" },
  })

  // 申込ごとの訪問期間に少しでもかかるセッションを採用する
  // （店舗ローカルの暦日で、開始日〜終了日が訪問期間と重なるか。ポイント付与エンジンと同じ基準）。
  const exclusions = await excludedApplicationIds(db, candidateSessions.map((session) => session.id))
  const sessions = candidateSessions.filter((session) => {
    const days = sessionLocalDays(session.startedAt, session.endedAt, session.room?.country?.timezone)
    return applicationsByPlayer.get(session.playerId)?.some(
      (application) =>
        sessionVisibleOnApplication(session.promoApplicationId, application.id, exclusions.get(session.id)) &&
        visitOverlapsSession(application, days),
    )
  })

  // 3. データ整形（稼働時間とプロモ条件に合わせた付与ポイント・報酬計算）
  // 日付・時刻は店舗の国のタイムゾーンで出す（サーバーのTZに依存させない）。
  const pad2 = (value: number) => String(value).padStart(2, "0")

  const records: PromoReportRecord[] = sessions.map((s) => {
    const ledgerSum = s.ledger.reduce((sum, entry) => sum + entry.pointsDelta, 0)
    const playTimeHours = s.totalPlayMinutes ? s.totalPlayMinutes / 60 : 0
    // 台帳記録があれば優先、なければ稼働時間 × プロモ時給レートで報酬ポイントを自動算出
    const reward = ledgerSum > 0 ? ledgerSum : Math.round(playTimeHours * hourlyRate)
    const note = s.ledger[0]?.note ?? null
    const name = s.player.realNameAlpha || s.player.screenName
    const roomTimezone = s.room?.country?.timezone ?? FALLBACK_TIMEZONE
    const started = localParts(s.startedAt.getTime(), roomTimezone)
    const ended = s.endedAt ? localParts(s.endedAt.getTime(), roomTimezone) : null
    const events = s.events ?? []
    const effectiveEndAt = s.endedAt ?? s.startedAt
    const timeline = events.filter((event) =>
      !["end", "force_end"].includes(event.eventType) || event.occurredAt.getTime() === effectiveEndAt.getTime(),
    )
    const segments = reconcileRatePlaySegments(
      calculateRatePlaySegments(timeline, effectiveEndAt),
      s.totalPlayMinutes ?? 0,
    )
    const hasStart = events.some((event) => event.eventType === "start")
    // 途中でレートを変えた稼働は、レートごとに「何時から何時まで・何時間」打ったかを並べる。
    const clock = (ms: number) => {
      const parts = localParts(ms, roomTimezone)
      return `${pad2(parts.hour)}:${pad2(parts.minute)}`
    }
    const periods = hasStart ? calculateRatePlayPeriods(timeline, effectiveEndAt) : []
    const rateLabel = !hasStart
      ? s.currentRateLabel ? `${s.currentRateLabel}（最終記録）` : "未記録"
      : periods.length > 1
        ? periods
          .map((period) => `${period.rateLabel ?? "未記録"} ${clock(period.startMs)}-${clock(period.endMs)} (${(period.minutes / 60).toFixed(2)}h)`)
          .join(" → ")
        : segments.map((segment) => segment.rateLabel ?? "未記録").join(" → ") || events.find((event) => event.eventType === "start")?.rateLabel || "未記録"

    return {
      date: `${pad2(started.month)}/${pad2(started.day)}`,
      month: `${started.year}-${pad2(started.month)}`,
      name,
      startTime: `${pad2(started.hour)}:${pad2(started.minute)}`,
      endTime: ended ? `${pad2(ended.hour)}:${pad2(ended.minute)}` : "-",
      playTime: playTimeHours,
      buyinCount: s._count?.buyins ?? 0,
      reward,
      roomName: s.room.name,
      rateLabel,
      note,
      sessionId: s.id,
      tableName: s.currentTable?.name ?? null,
      seatNo: s.currentSeatNo ?? null,
    }
  })

  // 4. プレイヤー別集計データ
  const summaryMap = new Map<
    string,
    { playerId: string; hours: number; reward: number }
  >()

  sessions.forEach((session, index) => {
    const record = records[index]
    const current = summaryMap.get(session.playerId) || {
      playerId: session.playerId,
      hours: 0,
      reward: 0,
    }
    summaryMap.set(session.playerId, {
      ...current,
      hours: current.hours + record.playTime,
      reward: current.reward + record.reward,
    })
  })

  // 達成ボーナス(grant_bonus)は relatedSessionId 付きで作られる(sessions.ts)ため、
  // レポートに載っているセッションの分は既に record.reward に入っている。
  // ここで無条件に足すと二重加算になるので、載っているセッション分は除外し、
  // レポート外のセッションに紐づく分だけを補完する。
  const listedSessionIds = sessions.map((session) => session.id)
  const achievementRewards = ruleIds.length && !roomId
    ? await db.pointLedgerEntry.groupBy({
        by: ["playerId"],
        where: {
          playerId: { in: [...applicationsByPlayer.keys()] },
          relatedRuleId: { in: ruleIds },
          entryType: "grant_bonus",
          status: "applied",
          ...(listedSessionIds.length
            ? { NOT: { relatedSessionId: { in: listedSessionIds } } }
            : {}),
        },
        _sum: { pointsDelta: true },
      })
    : []
  for (const reward of achievementRewards) {
    const current = summaryMap.get(reward.playerId)
    if (current) {
      current.reward += reward._sum.pointsDelta ?? 0
    }
  }

  const playerNames = new Map(
    sessions.map((session) => [
      session.playerId,
      session.player.realNameAlpha || session.player.screenName,
    ]),
  )

  const playerSummaries: PromoPlayerSummary[] = Array.from(summaryMap.entries()).map(
    ([playerId, data]) => ({
      name: playerNames.get(playerId) ?? playerId,
      hours: data.hours,
      reward: data.reward,
    }),
  ).sort((a, b) => b.hours - a.hours)

  return { records, playerSummaries }
}

export type ShopPromoReportSummary = {
  id: string
  title: string
  status: string
  approvedApplications: number
}

/** 店舗スタッフ用：自店舗が対象の会員限定特典（承認済みの申込があるもの）の一覧。 */
export async function getShopPromoReports(): Promise<ShopPromoReportSummary[]> {
  const user = await requireShopStaff()
  const roomId = user.scopeId
  const promos = await db.contentItem.findMany({
    where: {
      kind: "promo",
      OR: [{ targetAllRooms: true }, { targetRoomIds: { has: roomId } }],
      promoApplications: { some: { adminStatus: { in: PROMO_APPLICATION_APPROVED_STATUSES } } },
    },
    select: {
      id: true,
      title: true,
      status: true,
      _count: { select: { promoApplications: { where: { adminStatus: { in: PROMO_APPLICATION_APPROVED_STATUSES } } } } },
    },
    orderBy: { updatedAt: "desc" },
    take: 200,
  })
  return promos.map((promo) => ({
    id: promo.id,
    title: promo.title,
    status: promo.status,
    approvedApplications: promo._count.promoApplications,
  }))
}

export type ShopPromoReportResponse = PromoReportResponse & {
  promo: { id: string; title: string; pointGrantType: string | null; roomName: string }
}

export type ShopCombinedPromoReportResponse = {
  roomName: string
  records: Array<PromoReportRecord & {
    promoId: string
    promoTitle: string
    pointGrantType: string | null
  }>
}

/** 自店舗に公開対象を持つ全特典のレポートを統合する。店舗スコープは認証情報から取得する。 */
export async function getShopCombinedPromoReportData(): Promise<ShopCombinedPromoReportResponse> {
  const user = await requireShopStaff()
  const roomId = user.scopeId
  const [promos, room] = await Promise.all([
    db.contentItem.findMany({
      where: {
        kind: "promo",
        OR: [{ targetAllRooms: true }, { targetRoomIds: { has: roomId } }],
        promoApplications: { some: { adminStatus: { in: PROMO_APPLICATION_APPROVED_STATUSES } } },
      },
      include: { pointCampaign: { include: { rules: { orderBy: { createdAt: "desc" } } } } },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    }),
    db.pokerRoom.findUnique({ where: { id: roomId }, select: { name: true } }),
  ])
  const records: ShopCombinedPromoReportResponse["records"] = []
  // 特典数に比例してDB接続を使い切らないよう、レポート取得は4件ずつ行う。
  for (let offset = 0; offset < promos.length; offset += 4) {
    const reports = await Promise.all(promos.slice(offset, offset + 4).map(async (promo) => {
      const report = await buildPromoReport(promo.id, roomId)
      const pointGrantType = pointGrantFromRow(promo)?.type ?? null
      return report.records.map((record) => ({
        ...record,
        promoId: promo.id,
        promoTitle: promo.title,
        pointGrantType,
      }))
    }))
    records.push(...reports.flat())
  }
  return { roomName: room?.name ?? "", records }
}

/** 店舗スタッフ用：自店舗の稼働だけに絞ったプロモレポート。自店舗が対象外のプロモは見られない。 */
export async function getShopPromoReportData(promotionId: string): Promise<ShopPromoReportResponse | null> {
  const user = await requireShopStaff()
  const roomId = user.scopeId
  const row = await db.contentItem.findFirst({
    where: {
      id: promotionId,
      kind: "promo",
      OR: [{ targetAllRooms: true }, { targetRoomIds: { has: roomId } }],
    },
    include: { pointCampaign: { include: { rules: { orderBy: { createdAt: "desc" } } } } },
  })
  if (!row) return null
  const [item] = await rowsToContentItems([row])
  const room = await db.pokerRoom.findUnique({ where: { id: roomId }, select: { name: true } })
  const report = await buildPromoReport(promotionId, roomId)
  return {
    ...report,
    promo: {
      id: row.id,
      title: row.title,
      pointGrantType: item?.pointGrant?.type ?? null,
      roomName: room?.name ?? "",
    },
  }
}
