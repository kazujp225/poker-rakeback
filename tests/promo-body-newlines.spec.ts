import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, queryE2eDatabase } from "./e2e-helpers"

// 改行を入れずに1行に詰めて書かれた説明（本番の Banana Point キャンペーンと同じ書き方）
const blobBody = "フィリピン3店舗共通 Banana Pointキャンペーン Poker Banana経由で対象のキャッシュゲームをプレイすると、プレイ時間に応じてBanana Pointを獲得できます。 【ポイント付与】 プレイ1時間ごとに100 Banana Point 最低プレイ時間はありません。 【獲得ポイント例】 ・1時間プレイ：100ポイント ・3時間プレイ：300ポイント ・10時間プレイ：1,000ポイント 【対象ポーカールーム】 ■ Prime Poker Club Manila 対象レート：50/100 ■ Masters Poker 対象レート：25/50・50/100 ※対象レートやゲームの開催状況は日によって異なります。 【お申し込み方法】 ①サイト内の「この特典に申し込む」からお申し込みください②Poker Banana公式LINEへプレイ予定の店舗と日程をご連絡ください③店舗のプレイ記録を確認し、Banana Pointを付与します"

// 管理画面で改行を入れて書かれた説明（本番の海外友達紹介と同じ書き方）
const linedBody = "お友達への紹介特典は、1人につき1回限りです。\n\n【紹介人数】\n\n紹介できる人数に上限はありません。\n\n紹介したお友達全員が通常ポイント10,000ptを達成した場合、紹介者は以下のポイントを獲得できます。\n\n・1人紹介：最大2,500pt\n・2人紹介：最大5,000pt\n・4人紹介：最大10,000pt\n・10人紹介：最大25,000pt\n\n紹介するほど、獲得できるポイントが増えていきます。\n\n【対象国】\n\n以下の対象国で獲得した通常Banana Pointが対象です。"

for (const [label, viewport] of [["pc", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]] as const) {
  for (const [kind, body] of [["blob", blobBody], ["lined", linedBody]] as const) {
    test(`特典の説明は見出し・箇条書き・手順に分けて読みやすく表示する（${kind}・${label}）`, async ({ browser }) => {
      test.setTimeout(180_000)
      const id = `qa-body-${randomUUID().slice(0, 8)}`
      await queryE2eDatabase('INSERT INTO content_items (id, kind, title, summary, body, placement, status, "targetAllRooms", "createdBy", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8, NOW())', [id, "promo", kind === "blob" ? "フィリピン3店舗共通 Banana Pointキャンペーン" : "海外友達紹介", "Poker Banana経由でプレイするとBanana Pointを獲得できます。", body, "inline", "active", E2E_IDS.admin[0]])
      const context = await browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" })
      const page = await context.newPage()
      const errors: string[] = []
      page.on("pageerror", (error) => errors.push(error.message))
      await blockExternalBrowserRequests(page)
      await disableDevelopmentReloads(page)
      page.setDefaultNavigationTimeout(90_000)
      try {
        await page.goto(`/promotions/${id}`)
        const article = page.locator("article")
        if (kind === "blob") {
          await expect(article.getByRole("heading", { name: "ポイント付与" })).toBeVisible({ timeout: 30_000 })
          await expect(article.getByRole("heading", { name: "お申し込み方法" })).toBeVisible()
          await expect(article.locator("li").filter({ hasText: "3時間プレイ" })).toContainText("300ポイント")
          await expect(article.locator("ol > li")).toHaveCount(3)
          await expect(article.getByText("※ 対象レートやゲームの開催状況は日によって異なります。")).toBeVisible()
        } else {
          await expect(article.getByRole("heading", { name: "紹介人数" })).toBeVisible({ timeout: 30_000 })
          await expect(article.locator("li").filter({ hasText: "10人紹介" })).toContainText("最大25,000pt")
        }
        await page.waitForTimeout(2500) // 翻訳ブリッジの適用を待つ
        // 本文は1行の UI 訳に置き換わらない
        await expect(article.getByText("1時間プレイ", { exact: false }).first().or(article.getByText("1人紹介").first())).toBeVisible()
        // ページが横にはみ出さない
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        expect(overflow).toBeLessThanOrEqual(1)
        await article.scrollIntoViewIfNeeded()
        await page.screenshot({ path: test.info().outputPath(`promo-${kind}-${label}.png`), fullPage: true })
        expect(errors).toEqual([])
      } finally {
        await context.close()
      }
    })
  }
}
