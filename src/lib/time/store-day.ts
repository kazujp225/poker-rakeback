import { FALLBACK_TIMEZONE, addDays, dateKey, zonedMidnightUtc } from "@/lib/time/zoned-date"

// 「本日」は店舗の国の現地日付で数える。複数の国の店舗をまとめる集計は、
// 店舗のタイムゾーンごとにその国の本日の範囲を取り、OR で束ねる。

/** 店舗の国の本日 00:00 から翌日 00:00 まで（半開区間）。 */
export function storeDayRange(now: Date | number, timezone: string | null | undefined): { start: Date; end: Date } {
  const zone = timezone || FALLBACK_TIMEZONE
  const today = dateKey(new Date(now).getTime(), zone)
  return {
    start: new Date(zonedMidnightUtc(today, zone)),
    end: new Date(zonedMidnightUtc(addDays(today, 1), zone)),
  }
}

/** 値が、店舗の国の現地日付で本日に当たるか。値が無い・不正なら false。 */
export function isStoreToday(
  value: Date | string | number | null | undefined,
  timezone: string | null | undefined,
  now: Date | number,
): boolean {
  if (value === null || value === undefined || value === "") return false
  const ms = new Date(value).getTime()
  if (!Number.isFinite(ms)) return false
  const zone = timezone || FALLBACK_TIMEZONE
  return dateKey(ms, zone) === dateKey(new Date(now).getTime(), zone)
}

/** 重複と空を除いたタイムゾーン一覧。 */
export function uniqueTimezones(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))]
}
