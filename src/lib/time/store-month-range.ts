import { FALLBACK_TIMEZONE, addDays, addMonths, dateKey } from "@/lib/time/zoned-date"

// 店舗画面の「今月」「先月」は、端末や日本時間ではなく店舗の国の暦で決める。
// 例: Asia/Manila の 3/1 00:30 は日本時間では 3/1 01:30 だが、UTC では 2/28。

export type StoreMonthRange = {
  /** 月初（YYYY-MM-DD、店舗ローカル） */
  from: string
  /** 翌月初（YYYY-MM-DD、排他的な終端） */
  to: string
  /** 月末（YYYY-MM-DD、含む終端） */
  inclusiveTo: string
}

/** 店舗ローカルの今日（YYYY-MM-DD）。 */
export function storeToday(nowMs: number, timezone: string | null | undefined): string {
  return dateKey(nowMs, timezone || FALLBACK_TIMEZONE)
}

/** monthOffset=0 で今月、-1 で先月の範囲を店舗ローカルの暦日で返す。 */
export function storeMonthRange(nowMs: number, timezone: string | null | undefined, monthOffset = 0): StoreMonthRange {
  const thisMonthStart = `${storeToday(nowMs, timezone).slice(0, 8)}01`
  const from = addMonths(thisMonthStart, monthOffset)
  const to = addMonths(thisMonthStart, monthOffset + 1)
  return { from, to, inclusiveTo: addDays(to, -1) }
}
