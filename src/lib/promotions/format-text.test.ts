import { describe, expect, test } from "vitest"
import { formatPromoText } from "./format-text"

// 本番の特典で、改行を入れずに1行に詰めて書かれていた説明（スクリーンショットより）
const blob = "フィリピン3店舗共通 Banana Pointキャンペーン Poker Banana経由で対象のキャッシュゲームをプレイすると、プレイ時間に応じてBanana Pointを獲得できます。 【ポイント付与】 プレイ1時間ごとに100 Banana Point 最低プレイ時間はありません。 【獲得ポイント例】 ・1時間プレイ：100ポイント ・3時間プレイ：300ポイント ・10時間プレイ：1,000ポイント 【対象ポーカールーム】 ■ Prime Poker Club Manila 対象レート：50/100 ■ Masters Poker 対象レート：25/50・50/100 ※対象レートやゲームの開催状況は日によって異なります。 【お申し込み方法】 ①サイト内の「この特典に申し込む」からお申し込みください②Poker Banana公式LINEへプレイ予定の店舗と日程をご連絡ください③店舗のプレイ記録を確認し、Banana Pointを付与します"

// 管理画面で改行を入れて書かれた説明（スクリーンショットより）
const lined = "お友達への紹介特典は、1人につき1回限りです。\n\n【紹介人数】\n\n紹介できる人数に上限はありません。\n\n紹介したお友達全員が通常ポイント10,000ptを達成した場合、紹介者は以下のポイントを獲得できます。\n\n・1人紹介：最大2,500pt\n・2人紹介：最大5,000pt\n・4人紹介：最大10,000pt\n\n紹介するほど、獲得できるポイントが増えていきます。\n\n【対象国】\n\n以下の対象国で獲得した通常Banana Pointが対象です。"

describe("formatPromoText", () => {
  test("1行に詰めて書かれた説明も、見出し・箇条書き・手順・補足に分ける", () => {
    expect(formatPromoText(blob)).toEqual([
      { type: "paragraph", lines: ["フィリピン3店舗共通 Banana Pointキャンペーン Poker Banana経由で対象のキャッシュゲームをプレイすると、プレイ時間に応じてBanana Pointを獲得できます。"] },
      { type: "heading", text: "ポイント付与" },
      { type: "paragraph", lines: ["プレイ1時間ごとに100 Banana Point 最低プレイ時間はありません。"] },
      { type: "heading", text: "獲得ポイント例" },
      { type: "bullets", items: [
        { text: "1時間プレイ：100ポイント", label: "1時間プレイ", value: "100ポイント" },
        { text: "3時間プレイ：300ポイント", label: "3時間プレイ", value: "300ポイント" },
        { text: "10時間プレイ：1,000ポイント", label: "10時間プレイ", value: "1,000ポイント" },
      ] },
      { type: "heading", text: "対象ポーカールーム" },
      { type: "bullets", items: [
        { text: "Prime Poker Club Manila 対象レート：50/100", label: "Prime Poker Club Manila 対象レート", value: "50/100" },
        { text: "Masters Poker 対象レート：25/50・50/100", label: "Masters Poker 対象レート", value: "25/50・50/100" },
      ] },
      { type: "note", text: "対象レートやゲームの開催状況は日によって異なります。" },
      { type: "heading", text: "お申し込み方法" },
      { type: "steps", items: [
        "サイト内の「この特典に申し込む」からお申し込みください",
        "Poker Banana公式LINEへプレイ予定の店舗と日程をご連絡ください",
        "店舗のプレイ記録を確認し、Banana Pointを付与します",
      ] },
    ])
  })

  test("改行を入れて書かれた説明は、空行で段落を分け、文ごとに行を分ける", () => {
    const blocks = formatPromoText(lined)
    // 書き手が空行で分けた段落はそのまま別の段落にする。
    expect(blocks.map((block) => block.type)).toEqual([
      "paragraph", "heading", "paragraph", "paragraph", "bullets", "paragraph", "heading", "paragraph",
    ])
    expect(blocks[2]).toEqual({ type: "paragraph", lines: ["紹介できる人数に上限はありません。"] })
    expect(blocks[4]).toMatchObject({ type: "bullets", items: [{ label: "1人紹介", value: "最大2,500pt" }, { label: "2人紹介" }, { label: "4人紹介" }] })
  })

  test("値の区切りの「・」や空の入力では分けない", () => {
    expect(formatPromoText("対象レートは25/50・50/100です。")).toEqual([{ type: "paragraph", lines: ["対象レートは25/50・50/100です。"] }])
    expect(formatPromoText("")).toEqual([])
    expect(formatPromoText(null)).toEqual([])
  })
})
