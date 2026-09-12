"use server"

import { actionErrorMessage } from "@/lib/errors"
import { db } from "@/lib/db"
import { z } from "zod"
import { ALL_FEATURES, computeTotals, type Status } from "@/lib/estimate/catalog"
import type { ActionResult } from "./types"

const ESTIMATE_WINDOW_MS = 15 * 60 * 1000
// ponytail: 送信者を識別する手段が無い公開フォームなので全体の上限。IP単位にするなら信頼できる前段の x-forwarded-for が要る。
const ESTIMATE_LIMIT = 30

const VALID_IDS = new Set(ALL_FEATURES.map((f) => f.id))

const estimateSchema = z.object({
  respondentName: z.string().max(80).optional(),
  note: z.string().max(2000).optional(),
  selections: z.record(z.enum(["need", "skip", "hold", "none"])),
})

export type EstimateInput = z.infer<typeof estimateSchema>

export async function submitEstimate(
  input: EstimateInput,
): Promise<ActionResult<{ id: string }>> {
  const parsed = estimateSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: "入力内容を確認してください" }
  }

  const { respondentName, note, selections } = parsed.data

  // 未知のIDを除外し、サーバー側で合計を再計算（クライアントの数値は信用しない）
  const clean: Record<string, Status> = {}
  for (const [id, status] of Object.entries(selections)) {
    if (VALID_IDS.has(id)) clean[id] = status
  }

  const totals = computeTotals(clean)

  if (totals.neededIds.length === 0) {
    return { success: false, error: "「必要」な機能を1つ以上選択してください" }
  }

  try {
    // 完全公開のため、15分あたりの件数に上限をかけて無制限書き込みを防ぐ。
    const recent = await db.estimateResponse.count({
      where: { createdAt: { gt: new Date(Date.now() - ESTIMATE_WINDOW_MS) } },
    })
    if (recent >= ESTIMATE_LIMIT) {
      console.warn(`[estimate] global rate limit hit: ${recent} responses in the last 15 minutes`)
      return { success: false, error: "送信回数が多すぎます。15分後にもう一度お試しください" }
    }
    const row = await db.estimateResponse.create({
      data: {
        respondentName: respondentName?.trim() || null,
        note: note?.trim() || null,
        selections: clean,
        neededIds: totals.neededIds,
        totalCount: totals.totalCount,
        phase2Cost: totals.phase2Cost,
        extraCost: totals.extraCost,
        totalCost: totals.totalCost,
        totalMonths: totals.totalMonths,
      },
    })
    return { success: true, data: { id: row.id } }
  } catch (e) {
    return {
      success: false,
      error: actionErrorMessage("estimate.submitEstimate", e, "保存に失敗しました。しばらく経ってからお試しください。", { allowPlainError: true }),
    }
  }
}


