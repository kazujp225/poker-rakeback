import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

for (const [label, viewport] of [["pc", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]] as const) {
  test(`プレイヤーが商品を選んでポイントを使うと利用IDが出て、公式LINEへ送れる（${label}）`, async ({ browser }) => {
    test.setTimeout(240_000)
    const suffix = randomUUID().slice(0, 8)
    const playerId = `qa-self-use-${suffix}`
    const productName = `QA自分で使う宿泊 ${suffix}`
    const quoteName = `QA要見積りホテル ${suffix}`
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60_000)
    await queryE2eDatabase('INSERT INTO players (id, email, "screenName", "realNameAlpha", "passwordHash", "updatedAt") SELECT $1, $2, $3, $4, "passwordHash", NOW() FROM players WHERE id = $5', [playerId, e2eEmail(playerId), `QA self ${suffix}`, "QA SELF USE", E2E_IDS.player[0]])
    await queryE2eDatabase('INSERT INTO point_ledger_entries (id, "playerId", "entryType", "pointsDelta", "balanceAfter", status, "effectiveAt", "expiresAt", "updatedAt") VALUES ($1, $2, $3, $4, $4, $5, NOW(), $6, NOW())', [randomUUID(), playerId, "grant", 10_000, "applied", expiresAt])
    await queryE2eDatabase('INSERT INTO store_products (id, "roomId", name, "pricePoints", category, status, "createdByStaffId", "updatedAt") VALUES ($1, $2, $3, 1500, $4, $5, $6, NOW())', [`qa-self-${suffix}`, "qa-e2e-room", productName, "lodging", "active", E2E_IDS.admin[0]])
    await queryE2eDatabase('INSERT INTO store_products (id, "roomId", name, "pricePoints", category, status, "createdByStaffId", "updatedAt") VALUES ($1, $2, $3, 0, $4, $5, $6, NOW())', [`qa-self-quote-${suffix}`, "qa-e2e-room", quoteName, "lodging", "active", E2E_IDS.admin[0]])

    const context = await browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" })
    const page = await context.newPage()
    const errors: string[] = []
    page.on("pageerror", error => errors.push(`${page.url()}: ${error.message}`))
    await blockExternalBrowserRequests(page)
    await disableDevelopmentReloads(page)
    page.setDefaultNavigationTimeout(90_000)

    try {
      await loginAsQaUser(page, e2eEmail(playerId))
      await page.waitForURL(/\/player\//)
      await page.goto("/player/pay")

      // 商品を選んで「使う」→ 確認 → ポイントを使う
      const card = page.locator("article").filter({ hasText: productName })
      await expect(card).toHaveCount(1, { timeout: 30_000 })
      await card.getByRole("button", { name: "使う", exact: true }).click()
      const sheet = page.getByRole("dialog", { name: "このサービスを使う" })
      await expect(sheet.getByText("使った後のポイント")).toBeVisible()
      await expect(sheet.getByText("8,500pt")).toBeVisible()
      await page.screenshot({ path: test.info().outputPath(`self-use-confirm-${label}.png`) })
      await sheet.getByRole("button", { name: "1,500ptを使う" }).click()

      // 利用IDが出て、公式LINEへの導線がある
      const done = page.getByRole("dialog", { name: "ポイントを使いました" })
      const useIdButton = done.getByRole("button", { name: "利用IDをコピー" })
      await expect(useIdButton).toHaveText(/^\d{4} \d{4}$/, { timeout: 15_000 })
      const useId = (await useIdButton.textContent())!.replace(/\s/g, "")
      await expect(done.getByRole("link", { name: "公式LINEを開いて利用IDを送る" })).toHaveAttribute("href", /^https:\/\/lin\.ee\//)
      await expect(done.getByText("8,500pt")).toBeVisible()
      await page.screenshot({ path: test.info().outputPath(`self-use-done-${label}.png`) })

      const purchases = await queryE2eDatabase<{ pointsUsed: number; processedByStaffId: string; shortCode: string }>(
        'SELECT p."pointsUsed", p."processedByStaffId", t."shortCode" FROM point_purchases p JOIN payment_qr_tokens t ON t.id = p."paymentNonce" WHERE p."playerId" = $1',
        [playerId],
      )
      expect(purchases).toEqual([{ pointsUsed: 1500, processedByStaffId: playerId, shortCode: useId }])

      // 閉じると残高と履歴（利用ID付き）に反映されている
      await done.getByRole("button", { name: "閉じる" }).click()
      await expect(page.getByText(`利用ID ${useId.slice(0, 4)} ${useId.slice(4)}`)).toBeVisible({ timeout: 20_000 })
      await expect(page.getByText(/^8,500\s*pt$/).first()).toBeVisible()

      // 要見積りの商品はポイントを使わず、公式LINEで相談する
      const quoteCard = page.locator("article").filter({ hasText: quoteName })
      await quoteCard.getByRole("button", { name: "相談する", exact: true }).click()
      const consult = page.getByRole("dialog", { name: "公式LINEで相談する" })
      await expect(consult.getByRole("link", { name: "公式LINEで相談する" })).toHaveAttribute("href", /^https:\/\/lin\.ee\//)
      await expect(consult.getByRole("button", { name: /ptを使う/ })).toHaveCount(0)
      await page.screenshot({ path: test.info().outputPath(`self-use-quote-${label}.png`) })
      await consult.getByRole("button", { name: "閉じる" }).click()
      expect(errors).toEqual([])

      if (label === "pc") {
        // 管理者は公式LINEで届いた利用IDで決済を探せる
        const admin = await browser.newPage()
        await blockExternalBrowserRequests(admin)
        await disableDevelopmentReloads(admin)
        admin.setDefaultNavigationTimeout(90_000)
        await loginAsQaUser(admin, e2eEmail(E2E_IDS.admin[0]))
        await admin.waitForURL(/\/admin\/dashboard/)
        await admin.goto("/admin/point-purchases")
        await admin.getByLabel("利用IDやプレイヤー名で検索").fill(useId)
        const row = admin.locator("tr").filter({ hasText: useId })
        await expect(row).toHaveCount(1, { timeout: 30_000 })
        await expect(row.getByText(productName)).toBeVisible()
        await admin.screenshot({ path: test.info().outputPath("admin-use-id-search.png") })
        await admin.close()
      }
    } finally {
      await context.close()
    }
  })
}
