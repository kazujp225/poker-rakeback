import { randomUUID } from "node:crypto"
import { expect, test, type Browser } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

async function openAdmin(browser: Browser) {
  const admin = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await blockExternalBrowserRequests(admin)
  await disableDevelopmentReloads(admin)
  admin.setDefaultNavigationTimeout(90_000)
  await loginAsQaUser(admin, e2eEmail(E2E_IDS.admin[0]))
  await admin.waitForURL(/\/admin\/dashboard/)
  await admin.goto("/admin/point-purchases")
  return admin
}

for (const [label, viewport] of [["pc", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]] as const) {
  test(`プレイヤーが申請し、管理者が承認すると取引IDが出て公式LINEで問い合わせできる。却下するとポイントが戻る（${label}）`, async ({ browser }) => {
    test.setTimeout(300_000)
    const suffix = randomUUID().slice(0, 8)
    const playerId = `qa-self-use-${suffix}`
    const playerName = `QA self ${suffix}`
    const productName = `QA申請する宿泊 ${suffix}`
    const otherName = `QA却下される食事 ${suffix}`
    const quoteName = `QA要見積りホテル ${suffix}`
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60_000)
    await queryE2eDatabase('INSERT INTO players (id, email, "screenName", "realNameAlpha", "passwordHash", "updatedAt") SELECT $1, $2, $3, $4, "passwordHash", NOW() FROM players WHERE id = $5', [playerId, e2eEmail(playerId), playerName, "QA SELF USE", E2E_IDS.player[0]])
    await queryE2eDatabase('INSERT INTO point_ledger_entries (id, "playerId", "entryType", "pointsDelta", "balanceAfter", status, "effectiveAt", "expiresAt", "updatedAt") VALUES ($1, $2, $3, $4, $4, $5, NOW(), $6, NOW())', [randomUUID(), playerId, "grant", 10_000, "applied", expiresAt])
    for (const [id, name, price] of [[`qa-self-${suffix}`, productName, 1500], [`qa-self-other-${suffix}`, otherName, 700], [`qa-self-quote-${suffix}`, quoteName, 0]] as const) {
      await queryE2eDatabase('INSERT INTO store_products (id, "roomId", name, "pricePoints", category, status, "createdByStaffId", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())', [id, "qa-e2e-room", name, price, "lodging", "active", E2E_IDS.admin[0]])
    }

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

      // 1. 商品を選んで申請する。ポイントは預かり（残高から差し引き）、取引IDはまだ出ない
      const card = page.locator("article").filter({ hasText: productName })
      await expect(card).toHaveCount(1, { timeout: 30_000 })
      await card.getByRole("button", { name: "申請する", exact: true }).click()
      const sheet = page.getByRole("dialog", { name: "このサービスを申請する" })
      await expect(sheet.getByText("8,500pt")).toBeVisible()
      await page.screenshot({ path: test.info().outputPath(`request-confirm-${label}.png`) })
      // 交換条件・キャンセル規定（規約第6条）に同意するまで申請できない
      await expect(sheet.getByRole("button", { name: "1,500ptで申請する" })).toBeDisabled()
      await sheet.getByLabel("交換条件・キャンセル規定への同意").check()
      await sheet.getByRole("button", { name: "1,500ptで申請する" }).click()
      const sent = page.getByRole("dialog", { name: "申請しました" })
      await expect(sent.getByText("管理者の承認待ちです")).toBeVisible({ timeout: 15_000 })
      await page.screenshot({ path: test.info().outputPath(`request-sent-${label}.png`) })
      await sent.getByRole("button", { name: "閉じる" }).first().click()

      const history = page.locator("article").filter({ hasText: "承認待ち" }).filter({ hasText: productName })
      await expect(history).toHaveCount(1, { timeout: 20_000 })
      // 申請直後から取引IDを出す（2010aa8 の仕様。公式LINEへ送れるように）
      await expect(history.getByText(/取引ID \d/)).toHaveCount(1)
      const [request] = await queryE2eDatabase<{ id: string; status: string; shortCode: string }>(
        'SELECT p.id, p.status, t."shortCode" FROM point_purchases p JOIN payment_qr_tokens t ON t.id = p."paymentNonce" WHERE p."playerId" = $1 AND p."productName" = $2',
        [playerId, productName],
      )
      expect(request.status).toBe("requested")

      // 2. 管理者が承認する
      const admin = await openAdmin(browser)
      const pending = admin.getByRole("region", { name: /承認待ちの利用申請/ }).locator("div").filter({ hasText: productName }).filter({ has: admin.getByRole("button", { name: "承認する" }) }).last()
      await expect(pending).toBeVisible({ timeout: 30_000 })
      await admin.screenshot({ path: test.info().outputPath(`admin-pending-${label}.png`), fullPage: true })
      await pending.getByRole("button", { name: "承認する" }).click()
      await expect(admin.getByText(new RegExp(`「${productName}」を承認しました（取引ID ${request.shortCode}）`))).toBeVisible({ timeout: 15_000 })

      // 3. プレイヤーの画面に承認のお知らせと取引ID、公式LINEへの導線が出る
      const approved = page.getByRole("dialog", { name: "申請が承認されました" })
      await expect(approved).toBeVisible({ timeout: 40_000 })
      await expect(approved.getByRole("button", { name: "取引IDをコピー" })).toHaveText(`${request.shortCode.slice(0, 4)} ${request.shortCode.slice(4)}`)
      await expect(approved.getByRole("link", { name: "公式LINEで取引IDを送って問い合わせる" })).toHaveAttribute("href", /^https:\/\/lin\.ee\//)
      await page.screenshot({ path: test.info().outputPath(`request-approved-${label}.png`) })
      await approved.getByRole("button", { name: "閉じる" }).click()
      const done = page.locator("article").filter({ hasText: "承認済み" }).filter({ hasText: productName })
      await expect(done.getByText(`取引ID ${request.shortCode.slice(0, 4)} ${request.shortCode.slice(4)}`)).toBeVisible()
      await expect(done.getByRole("link", { name: "公式LINEで取引IDを送って問い合わせる" })).toBeVisible()
      await page.screenshot({ path: test.info().outputPath(`history-approved-${label}.png`), fullPage: true })

      // 4. 別の申請は却下すると、ポイントが戻る
      await page.locator("article").filter({ hasText: otherName }).getByRole("button", { name: "申請する", exact: true }).click()
      await page.getByRole("dialog", { name: "このサービスを申請する" }).getByLabel("交換条件・キャンセル規定への同意").check()
      await page.getByRole("dialog", { name: "このサービスを申請する" }).getByRole("button", { name: "700ptで申請する" }).click()
      await page.getByRole("dialog", { name: "申請しました" }).getByRole("button", { name: "閉じる" }).first().click()
      await admin.getByRole("button", { name: "更新" }).click()
      const otherPending = admin.getByRole("region", { name: /承認待ちの利用申請/ }).locator("div").filter({ hasText: otherName }).filter({ has: admin.getByRole("button", { name: "却下" }) }).last()
      await otherPending.getByRole("button", { name: "却下" }).click()
      const reject = admin.getByRole("dialog", { name: "申請を却下する" })
      await reject.getByLabel(/却下理由/).fill("満室のため")
      await reject.getByRole("button", { name: "ポイントを返却して却下" }).click()
      await expect(admin.getByText("700ptを返却し、申請を却下しました")).toBeVisible({ timeout: 15_000 })
      await admin.close()

      await page.reload()
      const rejected = page.locator("article").filter({ hasText: otherName }).filter({ hasText: "却下" })
      await expect(rejected.getByText("ポイントは返却されました")).toBeVisible({ timeout: 30_000 })
      await expect(page.getByText(/^8,500\s*pt$/).first()).toBeVisible()

      // 5. 要見積りの商品は申請せず、公式LINEで相談する
      await page.locator("article").filter({ hasText: quoteName }).getByRole("button", { name: "相談する", exact: true }).click()
      const consult = page.getByRole("dialog", { name: "公式LINEで相談する" })
      await expect(consult.getByRole("link", { name: "公式LINEで相談する" })).toHaveAttribute("href", /^https:\/\/lin\.ee\//)
      await expect(consult.getByRole("button", { name: /ptで申請する/ })).toHaveCount(0)
      await consult.getByRole("button", { name: "閉じる" }).click()

      const rows = await queryE2eDatabase<{ productName: string; status: string; processedByStaffId: string }>(
        'SELECT "productName", status, "processedByStaffId" FROM point_purchases WHERE "playerId" = $1 ORDER BY "purchasedAt"',
        [playerId],
      )
      expect(rows).toEqual([
        { productName, status: "completed", processedByStaffId: E2E_IDS.admin[0] },
        { productName: otherName, status: "voided", processedByStaffId: playerId },
      ])
      const consents = await queryE2eDatabase<{ context: string; termsVersion: string }>(
        'SELECT context, "termsVersion" FROM terms_consents WHERE "playerId" = $1 ORDER BY "createdAt"',
        [playerId],
      )
      expect(consents.map((row) => row.context)).toEqual(["point_request", "point_request"])
      expect(errors).toEqual([])
    } finally {
      await context.close()
    }
  })
}
