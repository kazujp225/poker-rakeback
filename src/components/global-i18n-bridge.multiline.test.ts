import { expect, test } from "vitest"
import { compileTranslator } from "@/components/global-i18n-bridge"

// 管理画面で改行を入れて作った特典の説明。{value} 入りの UI 訳（「{value}時間{value}」など）に
// 丸ごと一致すると、空白を潰して照合するため改行が消え、本文の一部も UI 訳に置き換わっていた。
const body = [
  "フィリピン3店舗共通 Banana Pointキャンペーン",
  "Poker Banana経由で対象のキャッシュゲームをプレイすると、プレイ時間に応じてBanana Pointを獲得できます。",
  "",
  "【ポイント付与】",
  "プレイ1時間ごとに100 Banana Point",
  "",
  "詳細については、Poker Banana公式LINEまでお問い合わせください。",
].join("\n")

test.each(["ja", "en", "zh", "hk", "ko"] as const)("改行を含む特典の説明は改行と本文をそのまま保つ（%s）", (locale) => {
  expect(compileTranslator(locale, {})(body)).toBe(body)
})

test("1行の UI 文言は今までどおり {value} 入りの訳で訳す", () => {
  expect(compileTranslator("en", {})("1,500ptで申請する")).toBe("Request for 1,500pt")
})

test("特典の説明（data-i18n-content の中）は1行でも {value} 入りの UI 訳を当てない", () => {
  const translate = compileTranslator("en", {})
  expect(translate("1時間プレイ：100ポイント", { content: true })).not.toContain("hr")
  expect(translate("1,500ptで申請する", { content: true })).toBe("1,500ptで申請する")
})

// 稼働レポートの見出し・備考で、特典名の「1時間」だけが訳されて「…｜1시간 100ポイント」になっていた。
test.each(["en", "zh", "hk", "ko"] as const)("特典名の途中の「1時間」を {value}時間{value} で訳さない（%s）", (locale) => {
  const translate = compileTranslator(locale, {})
  const title = "フィリピン4店舗共通｜1時間100ポイント"
  expect(translate(title)).toBe(title)
  expect(translate(`会員限定特典「${title}」の稼働ポイント`)).toContain(title)
})

test("時間・分・日の数値は今までどおり訳す", () => {
  const translate = compileTranslator("ko", {})
  expect(translate("3時間20分")).toBe("3시간 20분")
  expect(translate("2日 3時間5分")).toBe("2일 3시간 5분")
  expect(translate("12時間到達: 500pt")).toBe("12시간 도달: 500pt")
  expect(translate("30分前")).toBe("30분 전")
})

test("日本語表示で「開始時間」が別項目の「稼働開始時刻」に置き換わらない", () => {
  expect(compileTranslator("ja", {})("開始時間")).toBe("開始時間")
})
