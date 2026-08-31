/**
 * 稼働時間の整合性検証。
 *
 * "use server" モジュールは非同期関数しか export できないため、
 * 定数と同期関数はここに置いてサーバ・クライアント双方から参照する。
 */
// 1セッションの稼働時間上限（24時間）。任意の稼働時間がそのまま
// ポイント付与に流れるのを防ぐ。
export const MAX_SESSION_MINUTES = 1440

/**
 * 稼働時間の整合性検証。updateSessionLog と
 * approveSessionCorrectionRequest の双方から使う（別経路から同じ不正が入る）。
 */
export function validateSessionSpan(input: {
  startedAt: string | Date
  endedAt: string | Date
  totalPlayMinutes: number
  totalBreakMinutes: number
}): string | null {
  const startedAtMs = new Date(input.startedAt).getTime()
  const endedAtMs = new Date(input.endedAt).getTime()
  if (Number.isNaN(startedAtMs) || Number.isNaN(endedAtMs)) {
    return "日時の形式が正しくありません"
  }
  if (endedAtMs <= startedAtMs) {
    return "終了時刻は開始時刻より後にしてください"
  }
  if (input.totalPlayMinutes < 0 || input.totalBreakMinutes < 0) {
    return "稼働時間・休憩時間は0以上で指定してください"
  }
  if (input.totalPlayMinutes > MAX_SESSION_MINUTES) {
    return `稼働時間は${MAX_SESSION_MINUTES}分以内で指定してください`
  }
  const elapsedMinutes = Math.floor((endedAtMs - startedAtMs) / 60_000)
  if (input.totalPlayMinutes + input.totalBreakMinutes > elapsedMinutes) {
    return "稼働時間と休憩時間の合計が経過時間を超えています"
  }
  return null
}
