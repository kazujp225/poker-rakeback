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
