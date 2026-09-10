import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

for (const failedRead of ["history", "active", "both"] as const) {
  test(`@smoke セッションの${failedRead}取得障害を空表示と区別し、再試行で復旧できる`, async ({ page }, testInfo) => {
    const playerId = `qa-session-read-${randomUUID()}`
    const tableId = randomUUID()
    const historyLabel = `履歴確認-${randomUUID()}`
    await queryE2eDatabase('INSERT INTO players (id, email, "screenName", "realNameAlpha", "passwordHash", "updatedAt") SELECT $1, $2, $3, $4, "passwordHash", NOW() FROM players WHERE id = $5', [playerId, e2eEmail(playerId), "QA session read", "QA PLAYER", E2E_IDS.player[0]])
    await queryE2eDatabase('INSERT INTO poker_tables (id, "roomId", name, "seatCount", "rateOptionId") SELECT $1, "roomId", $2, 1, "rateOptionId" FROM poker_tables WHERE id = $3', [tableId, playerId, "qa-e2e-table-a"])
    await queryE2eDatabase('INSERT INTO sessions (id, "playerId", "roomId", status, "startedAt", "endedAt", "totalPlayMinutes", "totalBreakMinutes", "currentRateLabel", "updatedAt") SELECT $1, $2, "roomId", $3, NOW() - INTERVAL \'2 hours\', NOW() - INTERVAL \'1 hour\', 60, 0, $4, NOW() FROM poker_tables WHERE id = $5', [randomUUID(), playerId, "completed", historyLabel, tableId])
    await queryE2eDatabase('INSERT INTO sessions (id, "playerId", "roomId", status, "startedAt", "currentTableId", "currentSeatNo", "currentRateLabel", "currentRateAmountMinor", "currentCurrencyCode", "updatedAt") SELECT $1, $2, "roomId", $3, NOW() - INTERVAL \'10 minutes\', id, 1, $4, 200, $5, NOW() FROM poker_tables WHERE id = $6', [randomUUID(), playerId, "on_break", "QA active session", "PHP", tableId])

    await blockExternalBrowserRequests(page)
    // Keep the offline font stylesheet successful: WebKit otherwise reports
    // an unrelated CSS load rejection when Next dev refreshes route styles.
    await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }))
    await loginAsQaUser(page, e2eEmail(playerId))
    await page.waitForURL("**/player/home")
    const sessionLink = page.locator('nav a[href="/player/session"]:visible')
    await expect(sessionLink).toBeVisible()
    // Scope errors to the session journey after login. Use the application's
    // navigation so the test does not abort the login page's pending requests.
    const pageErrors: string[] = []
    page.on("pageerror", error => pageErrors.push(error.message))
    let fail = true
    let blocked = 0
    await page.route("**/player/session", async route => {
      const request = route.request()
      if (request.method() === "POST" && request.headers()["next-action"]) {
        const args = request.postDataJSON()
        // The history read takes (playerId, 20); current-session reads take playerId.
        const matches = Array.isArray(args) && args[0] === playerId &&
          ((failedRead !== "active" && args.length === 2 && args[1] === 20) ||
            (failedRead !== "history" && args.length === 1))
        if (fail && matches) {
          blocked++
          return route.fulfill({ status: 503, contentType: "text/plain", body: "QA unavailable" })
        }
      }
      await route.continue()
    })
    await sessionLink.click()
    await expect(page).toHaveURL(/\/player\/session$/)
    const message = failedRead === "history" ? "稼働履歴を取得できませんでした。" : "現在の稼働状況を取得できませんでした。"
    const error = page.getByRole("alert").filter({ hasText: message })
    await expect(error).toBeVisible()
    expect(blocked).toBeGreaterThan(0)
    await expect(page.getByText("まだ稼働履歴がありません", { exact: true })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "新しい稼働を開始", exact: true })).toBeDisabled()
    await expect(page.locator('a[href="/player/session/start"]')).toHaveCount(0)
    if (failedRead === "history") {
      await expect(page.getByText("QA active session", { exact: false })).toBeVisible()
      await expect(page.getByRole("link", { name: "稼働画面へ" })).toBeVisible()
    } else {
      if (failedRead === "active") await expect(page.getByText(historyLabel, { exact: true })).toBeVisible()
      else await expect(page.getByRole("alert").filter({ hasText: "稼働履歴を取得できませんでした。" })).toBeVisible()
      await expect(page.getByText("承認済みの店舗を選んでセッションを開始してください。", { exact: true })).toHaveCount(0)
    }
    await page.screenshot({ path: testInfo.outputPath(`${failedRead}-read-error.png`) })
    fail = false
    await error.getByRole("button", { name: "再試行", exact: true }).click()
    await expect(error).toHaveCount(0)
    await expect(page.getByRole("alert").filter({ hasText: "稼働履歴を取得できませんでした。" })).toHaveCount(0)
    await expect(page.getByText(historyLabel, { exact: true })).toBeVisible()
    await expect(page.getByText("QA active session", { exact: false })).toBeVisible()
    await expect(page.getByRole("button", { name: "新しい稼働を開始", exact: true })).toBeDisabled()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    expect(pageErrors).toEqual([])
  })
}

test("セッションがないプレイヤーには空履歴を表示し、新規開始へ進める", async ({ page }) => {
  const playerId = `qa-session-empty-${randomUUID()}`
  await queryE2eDatabase('INSERT INTO players (id, email, "screenName", "realNameAlpha", "passwordHash", "updatedAt") SELECT $1, $2, $3, $4, "passwordHash", NOW() FROM players WHERE id = $5', [playerId, e2eEmail(playerId), "QA empty sessions", "QA PLAYER", E2E_IDS.player[0]])
  await blockExternalBrowserRequests(page)
  await loginAsQaUser(page, e2eEmail(playerId))
  await page.waitForURL("**/player/home")
  await page.goto("/player/session")
  await expect(page.getByText("まだ稼働履歴がありません", { exact: true })).toBeVisible()
  await expect(page.getByText("承認済みの店舗を選んでセッションを開始してください。", { exact: true })).toBeVisible()
  await page.getByRole("link", { name: "新しい稼働を開始", exact: true }).click()
  await expect(page).toHaveURL(/\/player\/session\/start$/)
})
