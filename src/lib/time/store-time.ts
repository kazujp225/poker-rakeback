import { FALLBACK_TIMEZONE, localParts } from "@/lib/time/zoned-date"

// 稼働の時刻は、プレイヤーの端末や日本時間ではなく、店舗の国のタイムゾーンで表示・入力する。
// 入力欄の値を時刻に戻すときは parseStoreEndTime（sessions/scheduled-end.ts）を使う。

const pad = (value: number) => String(value).padStart(2, "0")

function toMs(value: Date | string | number): number | null {
  const ms = new Date(value).getTime()
  return Number.isFinite(ms) ? ms : null
}

/** 店舗の国の時刻を "HH:mm" で返す。 */
export function formatStoreTime(value: Date | string | number, timezone: string | null | undefined): string {
  const ms = toMs(value)
  if (ms === null) return "-"
  const parts = localParts(ms, timezone || FALLBACK_TIMEZONE)
  return `${pad(parts.hour)}:${pad(parts.minute)}`
}

/** 店舗の国の日時を "MM/DD HH:mm" で返す。 */
export function formatStoreDateTime(value: Date | string | number | null | undefined, timezone: string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "-"
  const ms = toMs(value)
  if (ms === null) return "-"
  const parts = localParts(ms, timezone || FALLBACK_TIMEZONE)
  return `${pad(parts.month)}/${pad(parts.day)} ${pad(parts.hour)}:${pad(parts.minute)}`
}

/** 日時入力欄（datetime-local）に入れる、店舗の国の "YYYY-MM-DDTHH:mm"。 */
export function toStoreDateTimeInput(value: Date | string | number, timezone: string | null | undefined): string {
  const parts = localParts(new Date(value).getTime(), timezone || FALLBACK_TIMEZONE)
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`
}

/** 店舗の国の日時を "YYYY/MM/DD HH:mm" で返す（管理・店舗の一覧用）。 */
export function formatStoreDateTimeYmd(value: Date | string | number | null | undefined, timezone: string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "-"
  const ms = toMs(value)
  if (ms === null) return "-"
  const parts = localParts(ms, timezone || FALLBACK_TIMEZONE)
  return `${parts.year}/${pad(parts.month)}/${pad(parts.day)} ${pad(parts.hour)}:${pad(parts.minute)}`
}
