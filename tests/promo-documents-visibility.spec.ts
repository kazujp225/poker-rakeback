import { randomUUID } from "node:crypto"
import { expect, test, type Page } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

// 1x1 の PNG。テスト環境には画像の保存先（Supabase）が無いので、書類の画像はこれを返す。
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64")

async function serveDocuments(page: Page, requested: string[]) {
  await page.route("**/api/promo/document?**", async (route) => {
    requested.push(new URL(route.request().url()).search)
    await route.fulfill({ status: 200, contentType: "image/png", body: PNG })
  })
}

async function seedApplication(adminStatus: "pending" | "approved") {
  const suffix = randomUUID().slice(0, 8)
  const playerId = `qa-docs-${suffix}`
  const promoId = `qa-docs-promo-${suffix}`
  const applicationId = `qa-docs-app-${suffix}`
  const playerName = `QA書類 ${suffix}`
  const [{ countryId }] = await queryE2eDatabase<{ countryId: string }>('SELECT "countryId" FROM poker_rooms WHERE id = $1', ["qa-e2e-room"])
  await queryE2eDatabase('INSERT INTO players (id, email, "screenName", "realNameAlpha", "passwordHash", "updatedAt") SELECT $1, $2, $3, $4, "passwordHash", NOW() FROM players WHERE id = $5', [playerId, e2eEmail(playerId), playerName, "QA DOCS", E2E_IDS.player[0]])
  await queryE2eDatabase('INSERT INTO content_items (id, kind, title, placement, status, "targetAllRooms", "targetRoomIds", "createdBy", "updatedAt") VALUES ($1, $2, $3, $4, $5, false, $6, $7, NOW())', [promoId, "promo", `QA書類確認の特典 ${suffix}`, "inline", "active", ["qa-e2e-room"], E2E_IDS.admin[0]])
  const start = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
  const end = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10)
  await queryE2eDatabase('INSERT INTO promo_applications (id, "playerId", "promotionId", "countryId", "passportImageKey", "flightTicketImageKey", "visitStartDate", "visitEndDate", "adminStatus", "adminReviewedAt", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())', [applicationId, playerId, promoId, countryId, "qa/passport.png", "qa/flight.png", start, end, adminStatus, adminStatus === "approved" ? new Date() : null])
  return { playerId, applicationId, playerName }
}

for (const [label, viewport] of [["pc", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]] as const) {
  test(`管理者はプレイヤー詳細と承認の確認画面で、特典申込のパスポート・航空券を見られる（${label}）`, async ({ browser }) => {
    test.setTimeout(240_000)
    const { playerId, applicationId, playerName } = await seedApplication("pending")
    const context = await browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" })
    const page = await context.newPage()
    const requested: string[] = []
    await serveDocuments(page, requested)
    await blockExternalBrowserRequests(page)
    await disableDevelopmentReloads(page)
    page.setDefaultNavigationTimeout(90_000)
    try {
      await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
      await page.waitForURL(/\/admin\/dashboard/)

      // プレイヤー詳細の「プロモ参加履歴」に提出書類が出る
      await page.goto(`/admin/players/${playerId}`)
      const passport = page.getByRole("button", { name: `${playerName}のパスポートを拡大表示` })
      await expect(passport).toBeVisible({ timeout: 30_000 })
      await expect(page.getByRole("button", { name: `${playerName}の航空券を拡大表示` })).toBeVisible()
      await passport.scrollIntoViewIfNeeded()
      await page.screenshot({ path: test.info().outputPath(`admin-player-docs-${label}.png`) })
      await passport.click()
      await expect(page.getByRole("dialog", { name: "パスポート" }).getByRole("img", { name: "パスポート" })).toBeVisible()
      await page.screenshot({ path: test.info().outputPath(`admin-player-docs-zoom-${label}.png`) })
      await page.getByRole("dialog", { name: "パスポート" }).getByRole("button", { name: "閉じる" }).last().click()
      expect(requested).toContain(`?applicationId=${applicationId}&type=passport`)
      expect(requested).toContain(`?applicationId=${applicationId}&type=flight`)

      // ダッシュボードの承認の確認画面にも提出書類が出る
      await page.goto("/admin/dashboard")
      await page.getByText("プロモ 承認待ち").first().click()
      const list = page.getByRole("dialog", { name: /プロモ承認待ち一覧/ })
      const row = list.locator("tr").filter({ hasText: playerName })
      await row.getByRole("button", { name: "承認" }).click()
      const confirm = page.getByRole("dialog", { name: "特典申込を承認しますか？" })
      await expect(confirm.getByRole("button", { name: `${playerName}のパスポートを拡大表示` })).toBeVisible({ timeout: 15_000 })
      await expect(confirm.getByRole("button", { name: `${playerName}の航空券を拡大表示` })).toBeVisible()
      await page.screenshot({ path: test.info().outputPath(`admin-confirm-docs-${label}.png`) })
      await confirm.getByRole("button", { name: `${playerName}の航空券を拡大表示` }).click()
      const flight = page.getByRole("dialog", { name: "航空券" })
      await expect(flight.getByRole("img", { name: "航空券" })).toBeVisible()
      await page.screenshot({ path: test.info().outputPath(`admin-confirm-zoom-${label}.png`) })
      await flight.getByRole("button", { name: "閉じる" }).last().click()
      await expect(flight).toHaveCount(0)
      // 確認画面に戻り、承認まで進められる
      await confirm.getByRole("button", { name: "キャンセル" }).click()
      await expect(confirm).toHaveCount(0)
    } finally {
      await context.close()
    }
  })

  test(`店舗スタッフはプレイヤー詳細で、自店舗が対象の承認済み申込のパスポート・航空券を見られる（${label}）`, async ({ browser }) => {
    test.setTimeout(240_000)
    const { applicationId, playerName } = await seedApplication("approved")
    const context = await browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" })
    const page = await context.newPage()
    const requested: string[] = []
    await serveDocuments(page, requested)
    await blockExternalBrowserRequests(page)
    await disableDevelopmentReloads(page)
    page.setDefaultNavigationTimeout(90_000)
    try {
      await loginAsQaUser(page, e2eEmail(E2E_IDS.shopStaff[0]))
      await page.waitForURL(/\/shop\/dashboard/)
      await page.goto("/shop/players")
      const search = page.getByRole("searchbox").or(page.getByPlaceholder(/検索|名前/)).first()
      if (await search.count()) await search.fill(playerName)
      const playerRow = page.locator("tr, article, li").filter({ hasText: playerName }).first()
      await expect(playerRow).toBeVisible({ timeout: 30_000 })
      await playerRow.getByRole("button", { name: /詳細を見る/ }).click()
      const modal = page.getByRole("dialog", { name: `${playerName}・プレイヤー詳細` })
      await expect(modal.getByRole("heading", { name: "特典申込の提出書類" })).toBeVisible({ timeout: 30_000 })
      const passport = modal.getByRole("button", { name: `${playerName}のパスポートを拡大表示` })
      await expect(passport).toBeVisible({ timeout: 30_000 })
      await expect(modal.getByRole("button", { name: `${playerName}の航空券を拡大表示` })).toBeVisible()
      await page.screenshot({ path: test.info().outputPath(`shop-docs-${label}.png`) })
      await passport.click()
      const zoom = page.getByRole("dialog", { name: "パスポート" })
      await expect(zoom.getByRole("img", { name: "パスポート" })).toBeVisible()
      await page.screenshot({ path: test.info().outputPath(`shop-docs-zoom-${label}.png`) })
      // 拡大表示を閉じると、元のプレイヤー詳細に戻って操作できる
      await zoom.getByRole("button", { name: "閉じる" }).last().click()
      await expect(zoom).toHaveCount(0)
      await expect(modal.getByRole("button", { name: `${playerName}の航空券を拡大表示` })).toBeVisible()
      expect(requested).toContain(`?applicationId=${applicationId}&type=passport`)
    } finally {
      await context.close()
    }
  })
}
