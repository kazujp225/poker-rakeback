"use server"

import { db } from "@/lib/db"
import { requireAdmin, requireAuth } from "@/lib/auth/require-role"
import { z } from "zod"
import type { ActionResult } from "./types"

const campaignSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(["draft", "active", "ended"]),
})

const pointRuleSchema = z.object({
  campaignId: z.string().min(1),
  type: z.enum(["continuous", "achievement"]),
  targetRoomId: z.string().optional().nullable(),
  targetRateLabel: z.string().optional().nullable(),
  params: z.any(),
  status: z.enum(["active", "inactive"]),
})

export async function getCampaigns() {
  const user = await requireAuth()
  if (user.role === "player") {
    throw new Error("この操作の権限がありません")
  }
  return db.campaign.findMany({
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

export async function updateCampaign(id: string, input: Partial<z.infer<typeof campaignSchema>>): Promise<ActionResult> {
  await requireAdmin()
  const parsed = campaignSchema.partial().safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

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

  try {
    const item = await db.pointRule.create({
      data: {
        campaignId: parsed.data.campaignId,
        type: parsed.data.type,
        targetRoomId: parsed.data.targetRoomId || null,
        targetRateLabel: parsed.data.targetRateLabel || null,
        params: parsed.data.params,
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
    await db.pointRule.update({
      where: { id },
      data: parsed.data,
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
