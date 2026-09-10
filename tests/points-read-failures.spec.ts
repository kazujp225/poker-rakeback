import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

for (const failedRead of ["summary", "history"] as const) {
  test(`@smoke ポイントの${failedRead}取得失敗を0残高と区別し再試行できる`, async ({ page }, testInfo) => {
    const playerId = `qa-points-read-${randomUUID()}`
    const note = `QA points recovery ${randomUUID()}`
    await queryE2eDatabase('INSERT INTO players (id,email,"screenName","realNameAlpha","passwordHash","registrationStage","updatedAt") SELECT $1,$2,$3,$4,"passwordHash",$5,NOW() FROM players WHERE id=$6', [playerId,e2eEmail(playerId),"QA points read","QA PLAYER","tier3",E2E_IDS.player[0]])
    await queryE2eDatabase('INSERT INTO point_ledger_entries (id,"playerId","entryType","pointsDelta","balanceAfter",status,"effectiveAt","expiresAt",note,"updatedAt") VALUES ($1,$2,\'grant\',5000,5000,\'applied\',NOW(),NOW()+INTERVAL \'1 day\',$3,NOW())', [randomUUID(),playerId,note])
    await blockExternalBrowserRequests(page)
    await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }))
    await loginAsQaUser(page, e2eEmail(playerId))
    await page.waitForURL("**/player/home")
    await expect(page.getByRole("link", { name: /保有ポイント/ }).locator("p").nth(1)).toHaveText("5,000")
    const errors: string[] = []
    page.on("pageerror", error => errors.push(error.message))
    let fail = true
    let hold = false
    let blocked = 0
    let held = 0
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    await page.route("**/player/points", async route => {
      const request = route.request()
      if (request.method() === "POST" && request.headers()["next-action"]) {
        const args = request.postDataJSON()
        // History has an explicit page size. Summary takes the player ID only;
        // the shared active-session read uses that shape too and handles failure independently.
        const matches = Array.isArray(args) && args[0] === playerId &&
          (failedRead === "history" ? args.length === 2 && args[1]?.limit === 30 : args.length === 1)
        if (matches && fail) {
          blocked++
          return route.fulfill({ status: 503, contentType: "text/plain", body: "QA points unavailable" })
        }
        if (matches && hold) { held++; await gate }
      }
      await route.continue()
    })
    try {
      await page.locator('nav a[href="/player/points"]:visible').click()
      await expect(page).toHaveURL(/\/player\/points$/)
      const error = page.getByRole("alert").filter({ hasText: "ポイント情報を取得できませんでした。" })
      const amounts = page.locator("p.tabular-nums").filter({ hasText: /^[\d,]+\s*pt$/ })
      await expect(error).toBeVisible()
      expect(blocked).toBeGreaterThan(0)
      await expect(amounts).toHaveCount(0)
      await expect(page.getByText("ポイント履歴はまだありません", { exact: true })).toHaveCount(0)
      const retry = error.getByRole("button", { name: "再試行", exact: true })
      for (const width of [320,375,768,1440]) {
        await page.setViewportSize({ width, height: 950 })
        await retry.click({ trial: true })
        expect(await retry.evaluate(button => {
          const r = button.getBoundingClientRect()
          return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        })).toBe(true)
        expect(await error.evaluate(element => {
          const r = element.getBoundingClientRect()
          return r.left >= 0 && r.right <= innerWidth && element.scrollWidth <= element.clientWidth+1
        })).toBe(true)
        if (width === 320 || width === 1440) await page.screenshot({ path: testInfo.outputPath(`${failedRead}-error-${width}.png`) })
      }
      // A second failed request must leave the retry action available.
      const firstFailures = blocked
      await retry.click()
      await expect.poll(() => blocked).toBeGreaterThan(firstFailures)
      await expect(error).toBeVisible()
      fail = false
      hold = true
      await page.setViewportSize({ width: 320, height: 950 })
      await retry.click()
      await expect.poll(() => held).toBeGreaterThan(0)
      await expect(page.getByRole("status", { name: "ポイント情報を取得中", exact: true })).toBeVisible()
      await expect(error).toHaveCount(0)
      await expect(amounts).toHaveCount(0)
      await expect(page.getByText("ポイント履歴はまだありません", { exact: true })).toHaveCount(0)
      release()
      await expect(amounts).toHaveCount(3)
      await expect(amounts.first()).toHaveText("5,000pt")
      await expect(page.getByText(note, { exact: true })).toBeVisible()
      await expect(error).toHaveCount(0)
      expect(errors).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1)).toBe(true)
    } finally { release() }
  })
}

test("実残高が0で履歴がないプレイヤーには正常な空状態を表示する", async ({ page }) => {
  const playerId = `qa-points-empty-${randomUUID()}`
  await queryE2eDatabase('INSERT INTO players (id,email,"screenName","realNameAlpha","passwordHash","registrationStage","updatedAt") SELECT $1,$2,$3,$4,"passwordHash",$5,NOW() FROM players WHERE id=$6', [playerId,e2eEmail(playerId),"QA points empty","QA PLAYER","tier3",E2E_IDS.player[0]])
  await blockExternalBrowserRequests(page)
  await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }))
  await loginAsQaUser(page, e2eEmail(playerId))
  await page.waitForURL("**/player/home")
  await expect(page.getByRole("link", { name: /保有ポイント/ }).locator("p").nth(1)).toHaveText("0")
  const errors: string[] = []
  page.on("pageerror", error => errors.push(error.message))
  await page.locator('nav a[href="/player/points"]:visible').click()
  const amounts = page.locator("p.tabular-nums").filter({ hasText: /^[\d,]+\s*pt$/ })
  await expect(amounts).toHaveText(["0pt", "0pt", "0pt"])
  await expect(page.getByText("ポイント履歴はまだありません", { exact: true })).toBeVisible()
  await expect(page.getByRole("alert").filter({ hasText: "ポイント情報を取得できませんでした。" })).toHaveCount(0)
  expect(errors).toEqual([])
})
