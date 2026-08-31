"use server"

import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { requireAdmin, requireAuth } from "@/lib/auth/require-role"
import { Prisma } from "@/generated/prisma/client"
import { z } from "zod"
import type { ActionResult } from "./types"
import { getPointRuleTargetRoomIds } from "@/lib/points/rule-targets"
import { getPointRuleTargetRateLabels } from "@/lib/points/rule-rates"
import { validateDateRange, zIsoDate } from "@/lib/validations/date-range"

const campaignFields = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  startDate: zIsoDate,
  endDate: zIsoDate,
  status: z.enum(["draft", "active", "ended"]),
})

const campaignSchema = campaignFields.refine(
  (value) => validateDateRange(value.startDate, value.endDate) === null,
  { message: "期間の指定が正しくありません" },
)

const pointValueSchema = z.number().int().min(1).max(100_000_000)
const positiveDurationSchema = z.number().positive().max(1_000_000)

const continuousPointParamsSchema = z
  .object({
    minutesPerPoint: positiveDurationSchema.optional(),
    pointsPerUnit: pointValueSchema.optional(),
    tiers: z
      .array(
        z
          .object({
            minHours: z.number().nonnegative().max(100_000),
            intervalMinutes: positiveDurationSchema,
            points: pointValueSchema,
            specialReward: z.string().trim().max(200).optional(),
          })
          .passthrough(),
      )
      .min(1)
      .max(100)
      .optional(),
  })
  .passthrough()
  .refine(
    (value) =>
      Boolean(value.tiers?.length) ||
      (value.minutesPerPoint !== undefined && value.pointsPerUnit !== undefined),
    { message: "継続ポイント設定を確認してください" },
  )

const achievementLoopSchema = z
  .object({
    enabled: z.boolean(),
    startHours: z.number().nonnegative().max(100_000),
    intervalHours: z.number().nonnegative().max(1_000_000),
    points: z.number().int().nonnegative().max(100_000_000),
  })
  .passthrough()
  .superRefine((value, context) => {
    if (value.enabled && (value.intervalHours <= 0 || value.points <= 0)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "ループ報酬設定を確認してください",
      })
    }
  })

const achievementPointParamsSchema = z
  .object({
    thresholdMinutes: positiveDurationSchema.optional(),
    bonusPoints: pointValueSchema.optional(),
    milestones: z
      .array(
        z
          .object({
            thresholdHours: positiveDurationSchema,
            points: pointValueSchema,
          })
          .passthrough(),
      )
      .min(1)
      .max(100)
      .optional(),
    loop: achievementLoopSchema.optional(),
  })
  .passthrough()
  .refine(
    (value) =>
      Boolean(value.milestones?.length) ||
      (value.thresholdMinutes !== undefined && value.bonusPoints !== undefined),
    { message: "達成ポイント設定を確認してください" },
  )

function validPointRuleParams(type: string, params: unknown) {
  if (type === "continuous") {
    return continuousPointParamsSchema.safeParse(params).success
  }
  if (type === "achievement") {
    return achievementPointParamsSchema.safeParse(params).success
  }
  return false
}

const pointRuleSchema = z.object({
  campaignId: z.string().min(1),
  type: z.enum(["continuous", "achievement"]),
  targetRoomId: z.string().optional().nullable(),
  targetRoomIds: z.array(z.string().min(1)).max(100).optional(),
  targetRateLabel: z.string().optional().nullable(),
  targetRateLabels: z.array(z.string().min(1).max(30)).max(100).optional(),
  params: z.record(z.unknown()),
  status: z.enum(["active", "inactive"]),
})

const duplicateCampaignSchema = z
  .object({
    startDate: zIsoDate,
    endDate: zIsoDate,
  })
  .refine((value) => validateDateRange(value.startDate, value.endDate) === null, {
    message: "期間の指定が正しくありません",
  })

function uniqueRoomIds(roomIds: string[]) {
  return [...new Set(roomIds.filter(Boolean))]
}

function uniqueRateLabels(rateLabels: string[]) {
  return [...new Set(rateLabels.map((label) => label.trim()).filter(Boolean))]
}

function paramsWithTargetRooms(
  params: unknown,
  targetRoomIds: string[],
): Prisma.InputJsonValue {
  const base =
    params && typeof params === "object" && !Array.isArray(params)
      ? { ...(params as Record<string, unknown>) }
      : {}

  if (targetRoomIds.length > 0) {
    base.targetRoomIds = targetRoomIds
  } else {
    delete base.targetRoomIds
  }

  return base as Prisma.InputJsonValue
}

async function targetRoomsExist(targetRoomIds: string[]) {
  if (targetRoomIds.length === 0) return true
  const count = await db.pokerRoom.count({
    where: { id: { in: targetRoomIds }, status: "active" },
  })
  return count === targetRoomIds.length
}

async function targetRatesExist(
  targetRateLabels: string[],
  targetRoomIds: string[],
) {
  if (targetRateLabels.length === 0) return true
  const rates = await db.rateOption.findMany({
    where: {
      label: { in: targetRateLabels },
      status: "active",
      room: { status: "active" },
      ...(targetRoomIds.length > 0 ? { roomId: { in: targetRoomIds } } : {}),
    },
    select: { label: true },
  })
  return new Set(rates.map((rate) => rate.label)).size === targetRateLabels.length
}

export async function getCampaigns() {
  const user = await requireAuth()
  if (user.role === "player") {
    throw new Error("この操作の権限がありません")
  }
  return db.campaign.findMany({
    where: { promotionId: null },
    include: {
      rules: true,
    },
    orderBy: { createdAt: "desc" },
  })
}

export async function createCampaign(input: z.infer<typeof campaignSchema>): Promise<ActionResult<{ id: string }>> {
  await requireAdmin()
  const parsed = campaignSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  try {
    const item = await db.campaign.create({
      data: {
        name: parsed.data.name,
        description: parsed.data.description || null,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        status: parsed.data.status,
      },
    })
    return { success: true, data: { id: item.id } }
  } catch (e) {
    return { success: false, error: "作成に失敗しました" }
  }
}

export async function duplicateCampaign(
  sourceCampaignId: string,
  input: z.infer<typeof duplicateCampaignSchema>,
): Promise<ActionResult<{ id: string }>> {
  await requireAdmin()
  const parsed = duplicateCampaignSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }
  if (parsed.data.startDate > parsed.data.endDate) {
    return { success: false, error: "開始日は終了日以前にしてください" }
  }

  try {
    const source = await db.campaign.findUnique({
      where: { id: sourceCampaignId },
      include: { rules: true },
    })

    if (!source) {
      return { success: false, error: "複製元のキャンペーンが見つかりません" }
    }

    const duplicated = await db.$transaction(async (tx) => {
      const campaign = await tx.campaign.create({
        data: {
          name: source.name,
          description: source.description,
          startDate: parsed.data.startDate,
          endDate: parsed.data.endDate,
          // 複製で勝手に有効化しない。付与はプロモ経由のみなので、
          // active にすると「設定したのに効かない」状態を増やすだけになる。
          status: "draft",
        },
      })

      if (source.rules.length > 0) {
        await tx.pointRule.createMany({
          data: source.rules.map((rule) => ({
            campaignId: campaign.id,
            type: rule.type,
            targetRoomId: rule.targetRoomId,
            targetRateLabel: rule.targetRateLabel,
            targetRateLabels: rule.targetRateLabels,
            params: rule.params === null ? Prisma.JsonNull : rule.params,
            status: rule.status,
          })),
        })
      }

      return campaign
    })

    return { success: true, data: { id: duplicated.id } }
  } catch {
    return { success: false, error: "複製に失敗しました" }
  }
}

export async function updateCampaign(id: string, input: Partial<z.infer<typeof campaignSchema>>): Promise<ActionResult> {
  await requireAdmin()
  const parsed = campaignFields.partial().safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  // 部分更新でも期間の逆転・上限超過を通さない。
  if (parsed.data.startDate || parsed.data.endDate) {
    const current = await db.campaign.findUnique({
      where: { id },
      select: { startDate: true, endDate: true },
    })
    if (!current) return { success: false, error: "キャンペーンが見つかりません" }
    const rangeError = validateDateRange(
      parsed.data.startDate ?? current.startDate,
      parsed.data.endDate ?? current.endDate,
    )
    if (rangeError) return { success: false, error: rangeError }
  }

  try {
    await db.campaign.update({
      where: { id },
      data: parsed.data,
    })
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: "更新に失敗しました" }
  }
}

export async function createPointRule(input: z.infer<typeof pointRuleSchema>): Promise<ActionResult<{ id: string }>> {
  await requireAdmin()
  const parsed = pointRuleSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }
  if (!validPointRuleParams(parsed.data.type, parsed.data.params)) {
    return { success: false, error: "ポイントルール設定を確認してください" }
  }

  try {
    const targetRoomIds = uniqueRoomIds(
      parsed.data.targetRoomIds ??
        (parsed.data.targetRoomId ? [parsed.data.targetRoomId] : []),
    )
    if (!(await targetRoomsExist(targetRoomIds))) {
      return { success: false, error: "選択した対象店舗を確認してください" }
    }
    const targetRateLabels = uniqueRateLabels(
      parsed.data.targetRateLabels ??
        (parsed.data.targetRateLabel ? [parsed.data.targetRateLabel] : []),
    )
    if (!(await targetRatesExist(targetRateLabels, targetRoomIds))) {
      return { success: false, error: "選択した対象レートを確認してください" }
    }

    const item = await db.pointRule.create({
      data: {
        campaignId: parsed.data.campaignId,
        type: parsed.data.type,
        // 旧コードとの互換用に先頭店舗も保持し、複数店舗はparamsへ保存する。
        targetRoomId: targetRoomIds[0] ?? null,
        // 旧コードとの互換用に先頭レートも保持する。
        targetRateLabel: targetRateLabels[0] ?? null,
        targetRateLabels,
        params: paramsWithTargetRooms(parsed.data.params, targetRoomIds),
        status: parsed.data.status,
      },
    })
    return { success: true, data: { id: item.id } }
  } catch (e) {
    return { success: false, error: "ルールの追加に失敗しました" }
  }
}

export async function updatePointRule(id: string, input: Partial<z.infer<typeof pointRuleSchema>>): Promise<ActionResult> {
  await requireAdmin()
  const parsed = pointRuleSchema.partial().safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  try {
    const existing = await db.pointRule.findUnique({ where: { id } })
    if (!existing) {
      return { success: false, error: "ルールが見つかりません" }
    }
    if (
      !validPointRuleParams(
        parsed.data.type ?? existing.type,
        parsed.data.params ?? existing.params,
      )
    ) {
      return { success: false, error: "ポイントルール設定を確認してください" }
    }

    const targetSelectionChanged =
      parsed.data.targetRoomIds !== undefined ||
      Object.prototype.hasOwnProperty.call(parsed.data, "targetRoomId")
    const targetRoomIds = targetSelectionChanged
      ? uniqueRoomIds(
          parsed.data.targetRoomIds ??
            (parsed.data.targetRoomId ? [parsed.data.targetRoomId] : []),
        )
      : getPointRuleTargetRoomIds(existing)

    if (targetSelectionChanged && !(await targetRoomsExist(targetRoomIds))) {
      return { success: false, error: "選択した対象店舗を確認してください" }
    }

    const targetRateSelectionChanged =
      parsed.data.targetRateLabels !== undefined ||
      Object.prototype.hasOwnProperty.call(parsed.data, "targetRateLabel")
    const targetRateLabels = targetRateSelectionChanged
      ? uniqueRateLabels(
          parsed.data.targetRateLabels ??
            (parsed.data.targetRateLabel ? [parsed.data.targetRateLabel] : []),
        )
      : getPointRuleTargetRateLabels(existing)

    if (
      (targetRateSelectionChanged || targetSelectionChanged) &&
      !(await targetRatesExist(targetRateLabels, targetRoomIds))
    ) {
      return { success: false, error: "選択した対象レートを確認してください" }
    }

    const {
      targetRoomIds: _targetRoomIds,
      targetRoomId: _targetRoomId,
      targetRateLabels: _targetRateLabels,
      targetRateLabel: _targetRateLabel,
      params,
      ...scalarData
    } = parsed.data
    const shouldUpdateParams = params !== undefined || targetSelectionChanged

    await db.pointRule.update({
      where: { id },
      data: {
        ...scalarData,
        ...(targetSelectionChanged
          ? { targetRoomId: targetRoomIds[0] ?? null }
          : {}),
        ...(targetRateSelectionChanged
          ? {
              targetRateLabel: targetRateLabels[0] ?? null,
              targetRateLabels,
            }
          : {}),
        ...(shouldUpdateParams
          ? {
              params: paramsWithTargetRooms(
                params ?? existing.params,
                targetRoomIds,
              ),
            }
          : {}),
      },
    })
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: "ルールの更新に失敗しました" }
  }
}

export async function deletePointRule(id: string): Promise<ActionResult> {
  await requireAdmin()
  try {
    await db.pointRule.delete({
      where: { id },
    })
    return { success: true, data: undefined }
  } catch (e) {
    return { success: false, error: "ルールの削除に失敗しました" }
  }
}

export async function deleteCampaign(id: string): Promise<ActionResult> {
  await requireAdmin()
  try {
    await db.$transaction(async (tx) => {
      const ruleIds = (
        await tx.pointRule.findMany({
          where: { campaignId: id },
          select: { id: true },
        })
      ).map((rule) => rule.id)

      // 付与履歴はキャンペーンを消しても残す。
      // 参照だけ外して外部キー制約に引っかからないようにする。
      if (ruleIds.length > 0) {
        await tx.pointLedgerEntry.updateMany({
          where: { relatedRuleId: { in: ruleIds } },
          data: { relatedRuleId: null },
        })
        await tx.pointRule.deleteMany({ where: { campaignId: id } })
      }

      await tx.campaign.delete({ where: { id } })
    })
    revalidatePath("/admin/campaigns")
    return { success: true, data: undefined }
  } catch (e) {
    console.error("[deleteCampaign]", e)
    return { success: false, error: "キャンペーンの削除に失敗しました" }
  }
}
