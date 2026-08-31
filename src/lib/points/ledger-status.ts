/**
 * 台帳の「確定」ステータス集合。
 *
 * 残高計算・履歴表示・有効期限表示で別々の文字列リテラルを書くと、
 * approved が履歴から漏れるといったドリフトが起きる。ここを唯一の正本にする。
 */
export const CONFIRMED_LEDGER_STATUSES = ["approved", "applied"] as const;

/** 審査が終わった（承認・適用・却下）ステータス。履歴表示用。 */
export const REVIEWED_LEDGER_STATUSES = [
  ...CONFIRMED_LEDGER_STATUSES,
  "rejected",
] as const;

export type ConfirmedLedgerStatus = (typeof CONFIRMED_LEDGER_STATUSES)[number];
