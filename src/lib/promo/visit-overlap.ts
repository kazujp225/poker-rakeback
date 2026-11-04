import { FALLBACK_TIMEZONE, dateKey } from "@/lib/time/zoned-date"

// 稼働が特典の対象になるかは「稼働が訪問期間に少しでもかかるか」で判定する。
// 例: 訪問期間 11/02〜 の申込で、マニラ 11/01 23:16 に始めて 11/02 02:28 に終えた稼働は対象。
// 日付は店舗の国の現地日付（稼働の開始日〜終了日）で比べる。稼働中は終了日を開始日とみなす。
// ポイント付与・稼働レポート・稼働時間サマリー・管理者の期間変更で同じ判定を使う。

export type SessionLocalDays = { startDay: string; endDay: string }

type DateLike = Date | string | number

export function sessionLocalDays(
  startedAt: DateLike,
  endedAt: DateLike | null | undefined,
  timezone: string | null | undefined,
): SessionLocalDays {
  const zone = timezone || FALLBACK_TIMEZONE
  const startMs = new Date(startedAt).getTime()
  const endMs = endedAt === null || endedAt === undefined ? startMs : new Date(endedAt).getTime()
  const startDay = dateKey(startMs, zone)
  const endDay = dateKey(Math.max(startMs, endMs), zone)
  return { startDay, endDay }
}

/** 期間（YYYY-MM-DD の両端を含む）と稼働の現地日付が1日でも重なるか。 */
export function periodOverlapsSession(
  period: { start: string; end: string },
  days: SessionLocalDays,
): boolean {
  return period.start <= days.endDay && period.end >= days.startDay
}

export function visitOverlapsSession(
  application: { visitStartDate: string; visitEndDate: string },
  days: SessionLocalDays,
): boolean {
  return periodOverlapsSession({ start: application.visitStartDate, end: application.visitEndDate }, days)
}
