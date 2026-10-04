import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, queryE2eDatabase } from "./e2e-helpers"

const body = "フィリピン3店舗共通 Banana Pointキャンペーン\nPoker Banana経由で対象のキャッシュゲームをプレイすると、プレイ時間に応じてBanana Pointを獲得できます。\n\n【ポイント付与】\nプレイ1時間ごとに100 Banana Point\n・3時間プレイ：300ポイント\n・5時間プレイ：500ポイント\n\n【対象ポーカールーム】\n■ Prime Poker Club Manila 対象レート：50/100\n■ Masters Poker 対象レート：25/50・50/100\n\n【注意事項】\n・本特典はPoker Banana経由で登録された方が対象です。\n・詳細については、Poker Banana公式LINEまでお問い合わせください。"

for (const [label, viewport] of [["pc", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]] as const) {
  test(`特典の説明は管理画面で入れた改行のまま表示される（${label}）`, async ({ browser }) => {
    test.setTimeout(180_000)
    const id = `qa-body-${randomUUID().slice(0, 8)}`
    await queryE2eDatabase('INSERT INTO content_items (id, kind, title, summary, body, placement, status, "targetAllRooms", "createdBy", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8, NOW())', [id, "promo", "QA改行確認キャンペーン", "改行の確認用です。", body, "inline", "active", E2E_IDS.admin[0]])
    const context = await browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" })
    const page = await context.newPage()
    await blockExternalBrowserRequests(page)
    await disableDevelopmentReloads(page)
    page.setDefaultNavigationTimeout(90_000)
    try {
      await page.goto(`/promotions/${id}`)
      const about = page.getByText("【ポイント付与】", { exact: false }).first()
      await expect(about).toBeVisible({ timeout: 30_000 })
      await page.waitForTimeout(3000) // 翻訳ブリッジの適用を待つ
      const text = await about.evaluate((el) => (el as HTMLElement).innerText)
      expect(text).toContain("キャンペーン\nPoker Banana経由")
      expect(text).toContain("【ポイント付与】\nプレイ1時間ごとに")
      expect(text).toContain("\n■ Masters Poker")
      await about.scrollIntoViewIfNeeded()
      await page.screenshot({ path: test.info().outputPath(`promo-body-${label}.png`) })
    } finally {
      await context.close()
    }
  })
}
