import { randomUUID } from "node:crypto"
import { expect, test, type Page } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

// The selected calendar dates must also display correctly east of Japan.
test.use({ timezoneId: "Pacific/Kiritimati" })

async function openBilling(page: Page) {
  await blockExternalBrowserRequests(page)
  await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }))
  await loginAsQaUser(page, e2eEmail(E2E_IDS.shopStaff[0]))
  await page.waitForURL("**/shop/dashboard")
  await expect(page.getByRole("heading", { name: "フロア管理" })).toBeVisible()
  await page.goto("/shop/billing")
  await expect(page.getByRole("heading", { name: "支払金額" })).toBeVisible()
  await page.getByRole("button", { name: "カスタム", exact: true }).click()
}

async function createBillingFixture() {
  const playerId = `qa-billing-${randomUUID()}`
  const playerName = `QA bill ${randomUUID().slice(0, 8)}`
  const sessionId = randomUUID()
  await queryE2eDatabase('INSERT INTO players (id, email, "screenName", "realNameAlpha", "passwordHash", "updatedAt") SELECT $1, $2, $3, $4, "passwordHash", NOW() FROM players WHERE id = $5', [playerId, e2eEmail(playerId), playerName, "QA PLAYER", E2E_IDS.player[0]])
  await queryE2eDatabase('INSERT INTO sessions (id, "playerId", "roomId", status, "startedAt", "endedAt", "currentRateLabel", "currentRateAmountMinor", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, 100, NOW())', [sessionId, playerId, "qa-e2e-room", "completed", "2024-02-28T15:00:00Z", "2024-02-28T20:00:00Z", "QA billing leap day"])
  for (const [kind, hour] of [["start", 15], ["break", 17], ["resume", 18], ["end", 20]] as const) {
    await queryE2eDatabase('INSERT INTO session_events (id, "sessionId", "eventType", "occurredAt", "rateLabel", "rateAmountMinor", "currencyCode", "performedByActorType", "performedByActorId") VALUES ($1,$2,$3,$4,$5,100,$6,$7,$8)', [randomUUID(), sessionId, kind, `2024-02-28T${hour}:00:00Z`, "QA billing leap day", "PHP", "player", playerId])
  }
  return playerName
}

test("@smoke 請求期間の逆転・未入力と取得障害を表示し、閏日の実集計へ復旧できる", async ({ page }, testInfo) => {
  const playerName = await createBillingFixture()
  await openBilling(page)
  const dates = page.locator('input[type="date"]')
  await dates.nth(1).fill("2024-02-29")
  const invalid = page.getByRole("alert").filter({ hasText: "開始日は終了日以前にしてください" })
  await expect(invalid).toBeVisible()
  await expect(page.getByText("期間内に対象となる稼働がありません", { exact: true })).toHaveCount(0)
  await expect(page.getByRole("table")).toHaveCount(0)
  await dates.nth(0).fill("")
  await expect(page.getByRole("alert").filter({ hasText: "開始日と終了日を入力してください" })).toBeVisible()
  await dates.nth(0).fill("2024-02-29")
  await expect(page.getByText("集計範囲: 2024/02/29 〜 2024/02/29（店舗の現地時刻）", { exact: true })).toBeVisible()
  const playerRow = page.getByRole("row").filter({ hasText: playerName })
  await expect(playerRow.getByText("300 PHP", { exact: true })).toBeVisible()
  await expect(invalid).toHaveCount(0)

  let fail = true
  let blocked = 0
  await page.route("**/shop/billing", async route => {
    const r = route.request()
    const args = r.method() === "POST" && r.headers()["next-action"] ? r.postDataJSON() : null
    if (fail && Array.isArray(args) && args.length === 3) {
      blocked++
      return route.fulfill({ status: 503, contentType: "text/plain", body: "QA billing unavailable" })
    }
    await route.continue()
  })
  await dates.nth(1).fill("2024-03-01")
  const unavailable = page.getByRole("alert").filter({ hasText: "支払金額を取得できませんでした。" })
  await expect(unavailable).toBeVisible()
  expect(blocked).toBeGreaterThan(0)
  await expect(page.getByRole("table")).toHaveCount(0)
  await unavailable.scrollIntoViewIfNeeded()
  await page.screenshot({ path: testInfo.outputPath("billing-read-error.png") })
  fail = false
  await unavailable.getByRole("button", { name: "再試行", exact: true }).click()
  await expect(playerRow.getByText("300 PHP", { exact: true })).toBeVisible()
  await expect(unavailable).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
})

test("遅い請求集計が不正な期間へ切替後に金額を表示しない", async ({ page }) => {
  await createBillingFixture()
  await openBilling(page)
  let held = 0
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route("**/shop/billing", async route => {
    const r = route.request()
    const args = r.method() === "POST" && r.headers()["next-action"] ? r.postDataJSON() : null
    if (Array.isArray(args) && args[1] === "2024-02-29" && args[2] === "2024-03-01") {
      const response = await route.fetch()
      held++
      await gate
      return route.fulfill({ response })
    }
    await route.continue()
  })
  try {
    const dates = page.locator('input[type="date"]')
    await dates.nth(1).fill("2024-02-29")
    await dates.nth(0).fill("2024-02-29")
    await expect.poll(() => held).toBeGreaterThan(0)
    await dates.nth(0).fill("2024-03-02")
    await expect(page.getByRole("alert").filter({ hasText: "開始日は終了日以前にしてください" })).toBeVisible()
    const delivered = page.waitForResponse(r => {
      const args = r.request().method() === "POST" ? r.request().postDataJSON() : null
      return Array.isArray(args) && args[1] === "2024-02-29" && args[2] === "2024-03-01"
    })
    release()
    await (await delivered).finished()
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await expect(page.getByRole("table")).toHaveCount(0)
    await expect(page.getByRole("alert").filter({ hasText: "開始日は終了日以前にしてください" })).toBeVisible()
  } finally { release() }
})
