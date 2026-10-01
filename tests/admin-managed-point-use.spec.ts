import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

for (const [label, viewport] of [["pc", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]] as const) {
  test(`管理者が代行プレイヤーのポイントで店舗の商品を決済できる（${label}）`, async ({ browser }) => {
    test.setTimeout(240_000)
    const playerId = `qa-managed-${randomUUID()}`
    const screenName = `QA代行VIP ${randomUUID().slice(0, 6)}`
    const quoteName = `QA代行ホテル ${randomUUID().slice(0, 6)}`
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60_000)
    await queryE2eDatabase('INSERT INTO players (id, "accountType", "screenName", "realNameAlpha", "updatedAt") VALUES ($1, $2, $3, $4, NOW())', [playerId, "managed", screenName, "QA MANAGED VIP"])
    await queryE2eDatabase('INSERT INTO point_ledger_entries (id, "playerId", "entryType", "pointsDelta", "balanceAfter", status, "effectiveAt", "expiresAt", "updatedAt") VALUES ($1, $2, $3, $4, $4, $5, NOW(), $6, NOW())', [randomUUID(), playerId, "grant", 10_000, "applied", expiresAt])
    await queryE2eDatabase('INSERT INTO store_products (id, "roomId", name, "pricePoints", category, status, "createdByStaffId", "updatedAt") VALUES ($1, $2, $3, 0, $4, $5, $6, NOW())', [`qa-quote-${randomUUID()}`, "qa-e2e-room", quoteName, "lodging", "active", E2E_IDS.admin[0]])

    const context = await browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" })
    const page = await context.newPage()
    const errors: string[] = []
    page.on("pageerror", error => errors.push(`${page.url()}: ${error.message}`))
    await blockExternalBrowserRequests(page)
    await disableDevelopmentReloads(page)
    page.setDefaultNavigationTimeout(90_000)

    try {
      await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
      await page.waitForURL(/\/admin\/dashboard/)
      await page.goto(`/admin/players/${playerId}`)
      await expect(page.getByRole("heading", { name: "ポイントを使う（代行）" })).toBeVisible({ timeout: 30_000 })

      // 固定価格の商品（QA store product・300pt）を決済する
      await expect(page.getByLabel("ポイントを使う店舗")).toBeVisible({ timeout: 30_000 })
      await page.getByLabel("ポイントを使う店舗").selectOption("qa-e2e-room")
      await page.getByRole("radio", { name: /QA store product/ }).click()
      await expect(page.getByText("決済後の残高 9,700pt")).toBeVisible()
      await page.getByRole("heading", { name: "ポイントを使う（代行）" }).locator("xpath=../..").screenshot({ path: test.info().outputPath(`admin-point-use-${label}.png`) })
      await page.getByRole("button", { name: "300ptで決済する" }).click()
      await page.getByRole("dialog", { name: "代行で決済しますか？" }).getByRole("button", { name: "決済する" }).click()
      await expect(page.getByText(/QA store productを300ptで決済しました（残高 9,700pt）/)).toBeVisible({ timeout: 15_000 })

      // 要見積りの商品は見積り額を入れて決済する
      await page.getByLabel("ポイントを使う店舗").selectOption("qa-e2e-room")
      await page.getByRole("radio", { name: new RegExp(quoteName) }).click()
      await page.getByLabel("お見積り額（pt）").fill("20000")
      await expect(page.getByText("ポイントが不足しています（不足 10,300pt）")).toBeVisible()
      await page.getByLabel("お見積り額（pt）").fill("4000")
      await page.getByRole("button", { name: "4,000ptで決済する" }).click()
      await page.getByRole("dialog", { name: "代行で決済しますか？" }).getByRole("button", { name: "決済する" }).click()
      await expect(page.getByText(new RegExp(`${quoteName}を4,000ptで決済しました（残高 5,700pt）`))).toBeVisible({ timeout: 15_000 })

      // 決済直後に、使えるポイントが決済後の残高に変わる（読み込み中で隠れない）
      const panel = page.getByRole("heading", { name: "ポイントを使う（代行）" }).locator("xpath=../..")
      await expect(panel.getByText("5,700pt", { exact: true })).toBeVisible()
      await expect(panel.getByLabel("ポイントを使う店舗")).toBeVisible()

      const purchases = await queryE2eDatabase<{ pointsUsed: number; processedByStaffId: string }>(
        'SELECT "pointsUsed", "processedByStaffId" FROM point_purchases WHERE "playerId" = $1 ORDER BY "purchasedAt"',
        [playerId],
      )
      expect(purchases).toEqual([
        { pointsUsed: 300, processedByStaffId: E2E_IDS.admin[0] },
        { pointsUsed: 4000, processedByStaffId: E2E_IDS.admin[0] },
      ])
      await page.getByRole("heading", { name: "ポイントを使う（代行）" }).locator("xpath=../..").screenshot({ path: test.info().outputPath(`admin-point-use-done-${label}.png`) })
      expect(errors).toEqual([])
    } finally {
      await context.close()
    }
  })
}

test("本人登録のプレイヤーには代行でポイントを使う欄を出さない", async ({ page }) => {
  test.setTimeout(180_000)
  await blockExternalBrowserRequests(page)
  await disableDevelopmentReloads(page)
  page.setDefaultNavigationTimeout(90_000)
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL(/\/admin\/dashboard/)
  await page.goto(`/admin/players/${E2E_IDS.player[2]}`)
  await expect(page.getByRole("heading", { name: "プレイヤー情報" })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole("heading", { name: "稼働セッション" })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole("heading", { name: "ポイントを使う（代行）" })).toHaveCount(0)
})
