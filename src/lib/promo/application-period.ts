// 特典申込の「期間終了」の扱い。
//
// promo_applications には「同じ会員・同じ特典で pending / approved は1件まで」という
// 一意制約（one_open_application_per_promotion）がある。訪問期間が終わった承認済みの
// 申込が approved のまま残ると、その特典へ二度と申し込めなくなる。
// 再申込のときだけ、期間の終わった承認済み申込を "ended" に移して履歴として残す。

export const PROMO_APPLICATION_ENDED = "ended";

/**
 * 承認済みとして扱う状態。"ended" は「承認済みのまま期間が終わり、再申込で役目を終えた」
 * 申込なので、履歴・集計・過去稼働のポイント再計算では承認済みと同じに数える。
 * 「申込済みか」「今日稼働できるか」の判定には使わない（そちらは "approved" のみ）。
 */
export const PROMO_APPLICATION_APPROVED_STATUSES: string[] = ["approved", PROMO_APPLICATION_ENDED];

/** 他の申込判定（/api/promo/me 等）と同じ UTC 基準の "YYYY-MM-DD"。 */
export function promoApplicationToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** 承認済みでも訪問期間が終わっていれば、再申込を妨げない。 */
export function isPromoApplicationPeriodOver(
  application: { adminStatus: string | null; visitEndDate: string },
  today: string = promoApplicationToday(),
): boolean {
  return application.adminStatus === "approved" && application.visitEndDate < today;
}
