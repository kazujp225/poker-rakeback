import { describe, expect, test } from "vitest"
import { UI_TRANSLATION_OVERRIDES } from "@/lib/ui-translation-overrides"
import { compileTranslator } from "@/components/global-i18n-bridge"

/**
 * compileTranslator は全エントリを 1 つの Map に流し込むので、同じ日本語キー（別名も同じ
 * 引き当てキーになる）が 2 回現れると後勝ちで前のエントリが黙って死ぬ。
 * 訳が食い違ったまま片方だけ効く事故を防ぐため、重複を機械的に止める。
 *
 * 下は本 PR 以前から存在する重複で、訳の統合は別作業。ここに無い重複が増えたら落とす。
 */
const KNOWN_DUPLICATE_KEYS = [
  "EARN",
  "PLAY",
  "QR会計",
  "その他",
  "キャンセル",
  "キャンペーン",
  "セッション",
  "プレイ",
  "プレイヤー",
  "プレイヤーのQRコードを読み取り、店舗サービスをポイントで決済します",
  "プロモ",
  "プロモーション",
  "ポイント",
  "ポイントを返却して取消",
  "ポイント交換",
  "ポイント付与",
  "付与中...",
  "会員限定特典",
  "受付コードは8桁の数字で入力してください",
  "商品",
  "完了",
  "宿泊",
  "履歴",
  "店舗スタッフ",
  "戻る",
  "承認済",
  "提出書類",
  "更新",
  "残高へ付与",
  "残高不足",
  "決済",
  "決済処理中...",
  "無制限",
  "特典",
  "獲得",
  "現在の残高",
  "申請された稼働時間差",
  "確認",
  "確認中...",
  "管理者",
  "管理者承認日時",
  "訪問予定",
  "詳細",
  "誤決済を取り消す",
  "読み込み中...",
  "読取",
  "返却中...",
  "食事",
]

function duplicateLookupKeys(): string[] {
  const counts = new Map<string, number>()
  for (const entry of UI_TRANSLATION_OVERRIDES) {
    for (const key of [entry.ja, ...(entry.aliases ?? [])]) {
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  return [...counts]
    .filter(([, count]) => count > 1)
    .map(([key]) => key)
    .sort()
}

describe("UI_TRANSLATION_OVERRIDES", () => {
  test("日本語キー（別名含む）が重複しない", () => {
    const known = new Set(KNOWN_DUPLICATE_KEYS)
    const duplicates = duplicateLookupKeys()
    expect(
      duplicates.filter((key) => !known.has(key)),
      "同じキーのエントリが2つあります。後勝ちで前が死ぬので片方を消してください",
    ).toEqual([])
  })

  test("解消済みの重複は KNOWN_DUPLICATE_KEYS から消す", () => {
    const duplicates = new Set(duplicateLookupKeys())
    expect(KNOWN_DUPLICATE_KEYS.filter((key) => !duplicates.has(key))).toEqual([])
  })
})

test("見出しの改行位置 U+200B は辞書照合で無視され、ja では原文のまま残る", () => {
  expect(compileTranslator("en", {})("Poker\u00a0Banana\u200b会員限定特典")).toBe("Poker Banana Member Benefits")
  expect(compileTranslator("ja", {})("Poker\u00a0Banana\u200b会員限定特典")).toBe("Poker\u00a0Banana\u200b会員限定特典")
})
