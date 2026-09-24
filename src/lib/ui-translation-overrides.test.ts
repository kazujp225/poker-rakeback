import { describe, expect, test } from "vitest"
import { UI_TRANSLATION_OVERRIDES } from "@/lib/ui-translation-overrides"
import { CONTENT_TRANSLATION_OVERRIDES } from "@/lib/content-translation-overrides"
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

test.each([
  ["en", "Point Rules (山田さんの記念企画)"],
  ["zh", "积分规则（山田さんの記念企画）"],
  ["hk", "積分規則（山田さんの記念企画）"],
  ["ko", "포인트 규칙(山田さんの記念企画)"],
] as const)("%sでは名称の原文を保ちながら周囲のUIを翻訳する", (locale, expected) => {
  expect(compileTranslator(locale, {})("ポイントルール（山田さんの記念企画）")).toBe(expected)
})

test.each([
  ["en", "Table: ", "Accepting Applications"],
  ["zh", "牌桌：", "招募中"],
  ["hk", "牌桌：", "招募中"],
  ["ko", "테이블: ", "모집 중"],
] as const)("%sでは動的な卓名と数値を保ち、ラベル・募集状態を翻訳する", (locale, prefix, open) => {
  const translate = compileTranslator(locale, {})
  const table = "山田さんの卓 / Seat #9 ／ 25/50 5,000 PHP"
  expect(translate(`テーブル: ${table}`)).toBe(`${prefix}${table}`)
  expect(translate("募集中")).toBe(open)
})

test("募集状態を追加してもOpen操作の訳を上書きしない", () => {
  expect(compileTranslator("ko", {})("Open")).toBe("열기")
  expect(compileTranslator("zh", {})("Open")).toBe("打开")
})

test.each(["en", "zh", "hk", "ko"] as const)("%sでは公開本文の改行・金額を保って訳し、他言語からも切り替えられる", (locale) => {
  const translate = compileTranslator(locale, {})
  for (const item of CONTENT_TRANSLATION_OVERRIDES) {
    expect(item[locale], item.ja).not.toMatch(/[ぁ-んァ-ヶ]/)
    for (const sourceLocale of ["ja", "en", "zh", "hk", "ko"] as const) {
      expect(translate(item[sourceLocale].trim()), item.ja).toBe(item[locale].trim())
    }
    expect(translate(item.ja.replace(/\s+/g, " ").trim()), item.ja).toBe(item[locale].trim())
    // 月名や「毎時」の数字は言語ごとに表記が変わるが、特典金額は全件を保つ。
    const amounts = [...item.ja.matchAll(/([\d,]+)ペソ/g)].map((match) => match[1])
    const translatedNumbers = item[locale].match(/\d[\d,]*(?:\.\d+)?/g) ?? []
    for (const amount of new Set(amounts)) {
      expect(translatedNumbers.filter((value) => value === amount).length, item.ja)
        .toBeGreaterThanOrEqual(amounts.filter((value) => value === amount).length)
    }
    expect((item[locale].match(/\n\n/g) ?? []).length, item.ja).toBe((item.ja.match(/\n\n/g) ?? []).length)
  }
})

test("自動生成した複製名は既知の見出しを訳し、ユーザー入力を消さない", () => {
  const translate = compileTranslator("en", {})
  expect(translate("新規プロモーション（複製）")).toBe("New Promotion (Copy)")
  expect(translate("山田さんの記念企画（複製）")).toBe("山田さんの記念企画 (Copy)")
})

test("日本語表示は公開本文の先頭空白や改行を変更しない", () => {
  const translate = compileTranslator("ja", {})
  for (const item of CONTENT_TRANSLATION_OVERRIDES) {
    expect(translate(item.ja)).toBe(item.ja)
    expect(translate(`\n ${item.ja} \n`)).toBe(`\n ${item.ja} \n`)
  }
})

test("テーブルの小窓で新しいレートを作るときの文言を英語に訳す", () => {
  const translate = compileTranslator("en", {})
  expect(translate("新しいレートの金額（最小通貨単位）")).toBe("Amount for the new rate (minor unit)")
  expect(translate("金額（PHP）")).toBe("Amount (PHP)")
  expect(translate("新しいレート「1/2 NL」の金額を入力してください")).toBe("Enter the amount for the new rate \"1/2 NL\"")
  expect(translate("（新規 200 PHP）")).toBe("(new 200 PHP)")
  expect(translate("1/2 NL を外す")).toBe("Remove 1/2 NL")
  expect(translate("登録済みのレート名はそのまま使えます。新しいレートは金額（最小通貨単位）も入れてください。入力中のレートは保存時にも自動で確定します"))
    .toBe("Registered rate names can be used as they are. For a new rate, also enter its amount (minor unit). A rate being typed is confirmed automatically when you save.")
})
