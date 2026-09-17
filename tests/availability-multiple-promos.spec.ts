import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

// 承認済みの特典を持つプレイヤーが別の特典を申し込んでも、承認済みの特典は訪問予定に残り、
// 確認中の申込は別枠で表示される（最新1件だけで判定すると承認済みが隠れていた）。
const pendingApplicationId = `${E2E_IDS.promoApplication[0]}-second-pending`
const playerId = E2E_IDS.player[1]

test.beforeEach(async () => {
  await queryE2eDatabase("DELETE FROM promo_applications WHERE id = $1", [pendingApplicationId])
  await queryE2eDatabase(
    `INSERT INTO promo_applications
       (id, "playerId", "promotionId", "countryId", "passportImageKey", "flightTicketImageKey",
        "visitStartDate", "visitEndDate", "adminStatus", "createdAt", "updatedAt")
     SELECT $1, "playerId", $2, "countryId", 'qa/passport-placeholder.png', 'qa/flight-placeholder.png',
            to_char(CURRENT_DATE + 20, 'YYYY-MM-DD'), to_char(CURRENT_DATE + 25, 'YYYY-MM-DD'),
            'pending', NOW() + interval '1 minute', NOW()
     FROM promo_applications WHERE id = $3`,
    [pendingApplicationId, E2E_IDS.contentItem[1], E2E_IDS.promoApplication[0]],
  )
})

test.afterEach(async () => {
  await queryE2eDatabase("DELETE FROM promo_applications WHERE id = $1", [pendingApplicationId])
})

test("承認済みの特典は、後から申し込んだ特典が確認中でも訪問予定に表示され続ける", async ({ page }) => {
  test.setTimeout(180_000)
  page.setDefaultNavigationTimeout(90_000)
  await blockExternalBrowserRequests(page)
  await disableDevelopmentReloads(page)

  await loginAsQaUser(page, e2eEmail(playerId))
  await page.waitForURL(/\/player\/home/)
  await page.goto("/player/availability")

  const [approvedTitle] = await queryE2eDatabase<{ title: string }>(
    "SELECT title FROM content_items WHERE id = $1",
    [E2E_IDS.contentItem[0]],
  )
  const approvedCard = page.locator("[data-approved-application]")
  await expect(approvedCard).toHaveCount(1)
  await expect(approvedCard.getByRole("heading", { name: approvedTitle.title, exact: true })).toBeVisible()
  await expect(approvedCard.getByText("適用中", { exact: true })).toBeVisible()

  const pending = page.locator("[data-pending-application]")
  await expect(pending).toHaveCount(1)
  await expect(pending).toContainText("特典申込は管理者確認中です。")

  // 変更フォームは確認中の申込だけに出る
  await expect(page.locator(`#promo-visit-start-${pendingApplicationId}`)).toBeVisible()
  await expect(page.locator(`#promo-visit-start-${E2E_IDS.promoApplication[0]}`)).toHaveCount(0)
})
