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
