"use server"

import { db } from "@/lib/db"
import { z } from "zod"
import { ALL_FEATURES, computeTotals, type Status } from "@/lib/estimate/catalog"
import { requireAdmin } from "@/lib/auth/require-role"
import type { ActionResult } from "./types"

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
      error: e instanceof Error ? e.message : "保存に失敗しました。しばらく経ってからお試しください。",
    }
  }
}

// ────────────────────────────────────────────────────────────────
// 管理者：回答の一覧取得・ステータス更新
// ────────────────────────────────────────────────────────────────

export interface EstimateResponseRow {
  id: string
  respondentName: string | null
  note: string | null
  selections: Record<string, Status>
  neededIds: string[]
  totalCount: number
  phase2Cost: number
  extraCost: number
  totalCost: number
  totalMonths: number
  status: string
  createdAt: string
}

async function fetchEstimateResponses(): Promise<ActionResult<EstimateResponseRow[]>> {
  try {
    const rows = await db.estimateResponse.findMany({ orderBy: { createdAt: "desc" } })
    return {
      success: true,
      data: rows.map((r) => ({
        id: r.id,
        respondentName: r.respondentName,
        note: r.note,
        selections: (r.selections as Record<string, Status>) ?? {},
        neededIds: r.neededIds,
        totalCount: r.totalCount,
        phase2Cost: r.phase2Cost,
        extraCost: r.extraCost,
        totalCost: r.totalCost,
        totalMonths: r.totalMonths,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      })),
    }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "取得に失敗しました" }
  }
}

export async function getEstimateResponses(): Promise<ActionResult<EstimateResponseRow[]>> {
  try {
    await requireAdmin()
  } catch {
    return { success: false, error: "管理者権限が必要です" }
  }
  return fetchEstimateResponses()
}

// 公開ビュー用（ログイン不要・閲覧専用）。一時フォーム運用のため認証なしで取得を許可。
export async function getPublicEstimateResponses(): Promise<ActionResult<EstimateResponseRow[]>> {
  return fetchEstimateResponses()
}

const statusSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["new", "reviewed", "quoted"]),
})

export async function updateEstimateResponseStatus(
  input: z.infer<typeof statusSchema>,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireAdmin()
  } catch {
    return { success: false, error: "管理者権限が必要です" }
  }

  const parsed = statusSchema.safeParse(input)
  if (!parsed.success) return { success: false, error: "入力内容を確認してください" }

  try {
    await db.estimateResponse.update({
      where: { id: parsed.data.id },
      data: { status: parsed.data.status },
    })
    return { success: true, data: { id: parsed.data.id } }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "更新に失敗しました" }
  }
}
