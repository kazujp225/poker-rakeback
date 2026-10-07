import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

function jstDate(offsetDays: number) {
  const date = new Date(Date.now() + 9 * 60 * 60_000 + offsetDays * 24 * 60 * 60_000)
  return date.toISOString().slice(0, 10)
}

test("注目ニュースにチェックしていない記事は、マイページでもトップでも注目ニュースに出さない", async ({ browser }) => {
  test.setTimeout(240_000)
  const suffix = randomUUID().slice(0, 8)
  const pinnedTitle = `QA注目にチェックした記事 ${suffix}`
  const latestTitle = `QA注目にチェックしていない新しい記事 ${suffix}`
  const insert = 'INSERT INTO content_items (id, kind, title, summary, placement, status, "targetAllRooms", "sortOrder", "displayStart", "createdBy", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8, $9, NOW())'
  // チェックしていない記事の方が新しく、並び順も先頭（以前はこれがマイページの注目ニュースに出ていた）
  await queryE2eDatabase(insert, [`qa-latest-${suffix}`, "news", latestTitle, "未チェックの記事", "latest_news", "active", -1000, jstDate(-1), E2E_IDS.admin[0]])
  await queryE2eDatabase(insert, [`qa-pinned-${suffix}`, "news", pinnedTitle, "注目ニュースにチェックした記事", "featured_news", "active", 0, jstDate(-2), E2E_IDS.admin[0]])

  for (const [label, viewport] of [["pc", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]] as const) {
    const context = await browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" })
    const page = await context.newPage()
    await blockExternalBrowserRequests(page)
    await disableDevelopmentReloads(page)
    page.setDefaultNavigationTimeout(90_000)
    try {
      await loginAsQaUser(page, e2eEmail(E2E_IDS.player[2]))
      await page.waitForURL(/\/player\//)
      await page.goto("/player/home")
      const panel = page.locator("div").filter({ has: page.getByText("注目ニュース", { exact: true }) }).filter({ has: page.locator("h3") }).last()
      await expect(panel.locator("h3").first()).toHaveText(pinnedTitle, { timeout: 30_000 })
      await expect(panel.locator("h3").filter({ hasText: latestTitle })).toHaveCount(0)
      await expect(panel.locator("a").first()).toHaveAttribute("href", `/news/qa-pinned-${suffix}`)
      await panel.scrollIntoViewIfNeeded()
      await page.screenshot({ path: test.info().outputPath(`home-featured-${label}.png`) })

      await page.goto("/")
      await expect(page.getByText(pinnedTitle).first()).toBeVisible({ timeout: 30_000 })
    } finally {
      await context.close()
    }
  }
})
