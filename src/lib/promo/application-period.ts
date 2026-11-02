// 特典申込の「期間終了」の扱い。
//
// promo_applications には「同じ会員・同じ特典で pending / approved は1件まで」という
// 一意制約（one_open_application_per_promotion）がある。訪問期間が終わった承認済みの
// 申込が approved のまま残ると、その特典へ二度と申し込めなくなる。
// 再申込のときだけ、期間の終わった承認済み申込を "ended" に移して履歴として残す。

import { dateKey, FALLBACK_TIMEZONE } from "@/lib/time/zoned-date";

export const PROMO_APPLICATION_ENDED = "ended";

/**
 * 承認済みとして扱う状態。"ended" は「承認済みのまま期間が終わり、再申込で役目を終えた」
 * 申込なので、履歴・集計・過去稼働のポイント再計算では承認済みと同じに数える。
 * 「申込済みか」「今日稼働できるか」の判定には使わない（そちらは "approved" のみ）。
 */
export const PROMO_APPLICATION_APPROVED_STATUSES: string[] = ["approved", PROMO_APPLICATION_ENDED];

/**
 * UTC 基準の "YYYY-MM-DD"。訪問期間との比較には使わない（visitCountryToday を使う）。
 * 全タイムゾーンを含む DB 絞り込みの目安など、国に依存しない用途向け。
 */
export function promoApplicationToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * 訪問国の「今日」の "YYYY-MM-DD"。
 * 訪問期間（visitStartDate / visitEndDate）は訪問国の暦日なので、今日との比較は
 * 日本時間や UTC ではなく、申込の訪問国（Country.timezone）の日付で行う。
 * ポイント計算（sessions/settlement.ts の countryTimezones）と同じ基準。
 */
export function visitCountryToday(
  timezone: string | null | undefined,
  now: Date | number = Date.now(),
): string {
  return dateKey(typeof now === "number" ? now : now.getTime(), timezone || FALLBACK_TIMEZONE);
}

/** 承認済みでも訪問期間が終わっていれば、再申込を妨げない。 */
export function isPromoApplicationPeriodOver(
  application: { adminStatus: string | null; visitEndDate: string },
  // 訪問期間は訪問国の暦日。呼び出し側で visitCountryToday(訪問国の timezone) を渡す。
  today: string,
): boolean {
  return application.adminStatus === "approved" && application.visitEndDate < today;
}
