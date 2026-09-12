"use server"

import { actionErrorMessage } from "@/lib/errors"
import { db } from "@/lib/db"
import { requirePlayer } from "@/lib/auth/require-role"
import { z } from "zod"
import type { ActionResult } from "./types"
import { AVAILABILITY_SLOTS } from "@/lib/availability-i18n"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type PlayerAvailability = {
  id: string
  playerId: string
  countryId: string
  startDate: string
  endDate: string
  timeSlots: string[]
  createdAt: string
  updatedAt: string
}

// ---------------------------------------------------------------------------
// Get my availabilities
// ---------------------------------------------------------------------------

export async function getMyAvailabilities(): Promise<PlayerAvailability[]> {
  const user = await requirePlayer()
  const rows = await db.playerAvailability.findMany({
    where: { playerId: user.id },
    orderBy: { endDate: "desc" },
  })
  return rows.map((r) => ({
    id: r.id,
    playerId: r.playerId,
    countryId: r.countryId,
    startDate: r.startDate.toISOString().slice(0, 10),
    endDate: r.endDate.toISOString().slice(0, 10),
    timeSlots: r.timeSlots,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }))
}

// ---------------------------------------------------------------------------
// Add availability
// ---------------------------------------------------------------------------

const addSchema = z.object({
  countryId: z.string().min(1),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  // 未知の値は表示側で一律「深夜」として扱われるため enum で弾く。
  timeSlots: z.array(z.enum(AVAILABILITY_SLOTS)).min(1),
})

export async function addAvailability(
  input: z.infer<typeof addSchema>,
): Promise<ActionResult<{ id: string }>> {
  const user = await requirePlayer()
  const parsed = addSchema.safeParse(input)
  if (!parsed.success) {
    return { success: false, error: "入力内容を確認してください" }
  }

  const { countryId, startDate, endDate, timeSlots } = parsed.data

  if (endDate <= startDate) {
    return { success: false, error: "終了日は開始日より後にしてください" }
  }

  try {
    const row = await db.playerAvailability.create({
      data: {
        playerId: user.id,
        countryId,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        timeSlots,
      },
    })
    return { success: true, data: { id: row.id } }
  } catch (e) {
    const message = actionErrorMessage("availability.addAvailability", e, "登録に失敗しました", { allowPlainError: true })
    return { success: false, error: message }
  }
}

// ---------------------------------------------------------------------------
// Delete availability
// ---------------------------------------------------------------------------

export async function deleteAvailability(id: string): Promise<ActionResult> {
  const user = await requirePlayer()
  try {
    await db.playerAvailability.deleteMany({
      where: { id, playerId: user.id },
    })
    return { success: true, data: undefined }
  } catch (e) {
    const message = actionErrorMessage("availability.deleteAvailability", e, "削除に失敗しました", { allowPlainError: true })
    return { success: false, error: message }
  }
}

// ---------------------------------------------------------------------------
// Update end date
// ---------------------------------------------------------------------------

export async function updateAvailabilityEndDate(
  id: string,
  newEndDate: string,
): Promise<ActionResult> {
  const user = await requirePlayer()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newEndDate)) {
    return { success: false, error: "日付の形式が正しくありません" }
  }
  try {
    const existing = await db.playerAvailability.findFirst({
      where: { id, playerId: user.id },
      select: { startDate: true },
    })
    if (!existing) {
      return { success: false, error: "対象の稼働可能日が見つかりません" }
    }
    if (new Date(newEndDate) <= existing.startDate) {
      return { success: false, error: "終了日は開始日より後にしてください" }
    }
    await db.playerAvailability.updateMany({
      where: { id, playerId: user.id },
      data: { endDate: new Date(newEndDate) },
    })
    return { success: true, data: undefined }
  } catch (e) {
    const message = actionErrorMessage("availability.updateAvailabilityEndDate", e, "更新に失敗しました", { allowPlainError: true })
    return { success: false, error: message }
  }
}
