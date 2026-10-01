import { createHash, randomInt, randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

test("管理者が要見積りの商品を店舗に追加し、店舗が見積り額で決済し、決済済みの商品も削除できる", async ({ browser }) => {
  test.setTimeout(240_000)
  const productName = `QAホテル見積り ${randomUUID().slice(0, 8)}`
  const playerId = `qa-quote-${randomUUID()}`
  const tokenId = createHash("sha256").update(randomUUID()).digest("hex")
  const code = randomInt(10_000_000, 100_000_000).toString()
  const expiresAt = new Date(Date.now() + 24 * 60 * 60_000)
  await queryE2eDatabase('INSERT INTO players (id, email, "screenName", "realNameAlpha", "passwordHash", "updatedAt") SELECT $1, $2, $3, $4, "passwordHash", NOW() FROM players WHERE id = $5', [playerId, e2eEmail(playerId), "QA quote player", "QA PLAYER", E2E_IDS.player[0]])
  await queryE2eDatabase('INSERT INTO point_ledger_entries (id, "playerId", "entryType", "pointsDelta", "balanceAfter", status, "effectiveAt", "expiresAt", "updatedAt") VALUES ($1, $2, $3, $4, $4, $5, NOW(), $6, NOW())', [randomUUID(), playerId, "grant", 10_000, "applied", expiresAt])
  await queryE2eDatabase('INSERT INTO payment_qr_tokens (id, "playerId", "activePlayerKey", "shortCode", "activeShortCode", "expiresAt") VALUES ($1, $2, $2, $3, $3, $4)', [tokenId, playerId, code, expiresAt])

  const adminContext = await browser.newContext()
  const shopContext = await browser.newContext()
  const playerContext = await browser.newContext()
  const admin = await adminContext.newPage()
  const shop = await shopContext.newPage()
  const player = await playerContext.newPage()
  const errors: string[] = []
  for (const page of [admin, shop, player]) {
    await blockExternalBrowserRequests(page)
    await disableDevelopmentReloads(page)
    page.setDefaultNavigationTimeout(90_000)
    page.on("pageerror", error => errors.push(`${page.url()}: ${error.message}`))
  }

  try {
    // 管理者: 店舗で絞り込んで「要見積り」の商品を追加する。
    await loginAsQaUser(admin, e2eEmail(E2E_IDS.admin[0]))
    await admin.waitForURL(/\/admin\/dashboard/)
    await admin.goto("/admin/store-products")
    const roomFilter = admin.getByLabel("表示する店舗")
    await expect(roomFilter.locator('option[value="qa-e2e-room"]')).toHaveCount(1, { timeout: 30_000 })
    await roomFilter.selectOption("qa-e2e-room")
    await admin.getByRole("button", { name: "＋ 商品を追加" }).click()
    const form = admin.getByRole("dialog", { name: "商品を追加" })
    await expect(form.getByRole("button", { name: "店舗を選ぶ" })).toHaveAttribute("aria-pressed", "true")
    await expect(form.getByRole("checkbox", { checked: true })).toHaveCount(1)
    await form.getByPlaceholder("例: デラックスルーム 1泊").fill(productName)
    await form.getByLabel("価格の決め方").selectOption("quote")
    await expect(form.getByText("価格（pt）")).toHaveCount(0)
    await form.getByRole("button", { name: "追加", exact: true }).click()
    await expect(admin.getByText("1店舗に商品を追加しました")).toBeVisible()
    const card = admin.locator("div").filter({ has: admin.getByRole("heading", { name: productName }) }).last()
    await expect(card.getByText("要見積り", { exact: true })).toBeVisible()
    await admin.screenshot({ path: test.info().outputPath("admin-quote-product.png"), fullPage: true })
    const [product] = await queryE2eDatabase<{ id: string; pricePoints: number }>(
      'SELECT id, "pricePoints" FROM store_products WHERE "roomId" = $1 AND name = $2',
      ["qa-e2e-room", productName],
    )
    // 要見積りは価格 0 で保存する。
    expect(product.pricePoints).toBe(0)

    // 店舗: QR会計で要見積りの商品を選び、相談して決めた金額で決済する。
    await loginAsQaUser(shop, e2eEmail(E2E_IDS.shopStaff[0]))
    await shop.waitForURL(/\/shop\/dashboard/)
    await shop.goto("/shop/checkout")
    const paymentCode = shop.locator("#payment-code")
    await expect(paymentCode).toBeEditable()
    await paymentCode.fill(code)
    await shop.getByRole("button", { name: "確認", exact: true }).click()
    await shop.getByRole("button", { name: "このプレイヤーで会計" }).click()
    await shop.getByRole("button", { name: new RegExp(`${productName}、要見積り`) }).click()
    const confirm = shop.getByRole("button", { name: /決済を確定|お見積り額を入力してください/ })
    await expect(confirm).toBeDisabled()
    await shop.locator("#quote-points").fill("20000")
    await expect(shop.getByText("ポイントが不足しています（不足 10,000pt）")).toBeVisible()
    await expect(confirm).toBeDisabled()
    await shop.locator("#quote-points").fill("3000")
    await shop.screenshot({ path: test.info().outputPath("shop-quote-confirm.png"), fullPage: true })
    await shop.getByRole("button", { name: "3,000ptで決済を確定" }).click()
    await expect(shop.getByRole("heading", { name: "決済が完了しました" })).toBeVisible({ timeout: 15_000 })
    const [purchase] = await queryE2eDatabase<{ pointsUsed: number }>(
      'SELECT "pointsUsed" FROM point_purchases WHERE "productId" = $1',
      [product.id],
    )
    expect(purchase.pointsUsed).toBe(3000)
    const [ledger] = await queryE2eDatabase<{ pointsDelta: number; balanceAfter: number }>(
      'SELECT "pointsDelta", "balanceAfter" FROM point_ledger_entries WHERE "playerId" = $1 AND "entryType" = $2',
      [playerId, "purchase"],
    )
    expect(ledger).toMatchObject({ pointsDelta: -3000, balanceAfter: 7000 })

    // プレイヤー: 「使う」画面で要見積りの商品が価格の代わりに「要見積り」と出る。
    // （「使う」を開くと受付コードが作り直されるため、決済の後に確認する）
    await loginAsQaUser(player, e2eEmail(playerId))
    await player.waitForURL(/\/player\//)
    await player.goto("/player/pay")
    const playerItem = player.locator("article").filter({ hasText: productName })
    await expect(playerItem.getByText("要見積り", { exact: true })).toBeVisible({ timeout: 30_000 })
    await expect(player.getByText("残高と利用履歴を読み込めませんでした。")).toHaveCount(0)

    // 管理者: 決済に使われた商品も削除でき、決済履歴は残る。
    await admin.reload()
    await admin.getByLabel("表示する店舗").selectOption("qa-e2e-room")
    const usedCard = admin.getByRole("heading", { name: productName }).locator("xpath=ancestor::*[.//button[normalize-space()='削除']][1]")
    await usedCard.getByRole("button", { name: "削除", exact: true }).click()
    await admin.getByRole("dialog", { name: "商品を削除しますか？" }).getByRole("button", { name: "削除する" }).click()
    await expect(admin.getByText(`${productName} を削除しました（決済履歴は残しています）`)).toBeVisible()
    await expect(admin.getByRole("heading", { name: productName })).toHaveCount(0)
    await admin.screenshot({ path: test.info().outputPath("admin-after-delete.png"), fullPage: true })
    const [deleted] = await queryE2eDatabase<{ status: string }>('SELECT status FROM store_products WHERE id = $1', [product.id])
    expect(deleted.status).toBe("deleted")
    expect(await queryE2eDatabase('SELECT id FROM point_purchases WHERE "productId" = $1', [product.id])).toHaveLength(1)
    expect(errors).toEqual([])
  } finally {
    await adminContext.close()
    await shopContext.close()
    await playerContext.close()
  }
})
