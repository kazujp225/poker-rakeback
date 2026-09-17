/** 開始の押し忘れに気づいてから申告できる幅。修正依頼を減らすため、プレイヤーにも短い遡りを許す。 */
export const PLAYER_BACKDATE_LIMIT_MINUTES = 60

export type StartTimeOption = { minutesAgo: number; label: string }

/** 稼働開始時刻の選択肢（今すぐ、1分前〜上限まで1分刻み）。表示用の時刻は JST。 */
export function startTimeOptions(nowMs: number, limit = PLAYER_BACKDATE_LIMIT_MINUTES): StartTimeOption[] {
  return Array.from({ length: limit + 1 }, (_, minutesAgo) => {
    if (minutesAgo === 0) return { minutesAgo, label: "今すぐ（開始ボタンを押した時刻）" }
    const jst = new Date(nowMs - minutesAgo * 60_000 + 9 * 60 * 60 * 1000)
    const hh = String(jst.getUTCHours()).padStart(2, "0")
    const mm = String(jst.getUTCMinutes()).padStart(2, "0")
    return { minutesAgo, label: `${hh}:${mm}（${minutesAgo}分前）` }
  })
}

export type SeatHistoryEvent = {
  eventType: string
  occurredAt: Date
  tableId: string | null
  seatNo: number | null
}

const SEATING_EVENTS = new Set(["start", "seat_change", "transfer"])
const CLOSING_EVENTS = new Set(["end", "force_end"])

/**
 * 1セッションのイベント列から、指定の席に `since` より後の時刻に座っていたかを判定する。
 * 席移動イベントは移動先しか記録しないため、各着席イベントから次の着席・終了イベントまでを
 * その席の滞在区間とみなして組み立てる（席情報を持たないログ編集用イベントは無視する）。
 */
export function sessionUsedSeatSince(
  events: readonly SeatHistoryEvent[],
  endedAt: Date | null,
  seat: { tableId: string; seatNo: number },
  since: Date,
): boolean {
  const ordered = [...events].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())
  let onTargetSeat = false
  for (const event of ordered) {
    const seating = SEATING_EVENTS.has(event.eventType) && event.tableId !== null && event.seatNo !== null
    const closing = CLOSING_EVENTS.has(event.eventType)
    if (!seating && !closing) continue
    // 対象の席を離れた時刻が since より後なら、since 以降もその席に座っていた。
    if (onTargetSeat && event.occurredAt > since) return true
    onTargetSeat = seating && event.tableId === seat.tableId && event.seatNo === seat.seatNo
  }
  // 最後まで対象の席にいた場合は、まだ稼働中か since より後に終了していれば重なる。
  return onTargetSeat && (endedAt === null || endedAt > since)
}
