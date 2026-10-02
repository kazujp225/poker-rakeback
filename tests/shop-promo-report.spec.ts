import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

const suffix = randomUUID().slice(0, 8)
const promoId = `qa-report-promo-${suffix}`
const promoTitle = `QA稼働レポート特典 ${suffix}`
const pointsPromoId = `qa-report-points-${suffix}`
const pointsPromoTitle = `QAポイント特典 ${suffix}`
const campaignId = `qa-report-campaign-${suffix}`
const ruleId = `qa-report-rule-${suffix}`
const otherRoomId = `qa-report-room-${suffix}`
const otherRoomName = `QA他店舗 ${suffix}`
const playerId = `qa-report-player-${suffix}`
const playerName = `QA REPORT ${suffix.toUpperCase()}`

function daysAgo(days: number, hour: number) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() - days)
  date.setUTCHours(hour, 0, 0, 0)
  return date
}

test.beforeAll(async () => {
  const [{ countryId }] = await queryE2eDatabase<{ countryId: string }>('SELECT "countryId" FROM poker_rooms WHERE id = $1', ["qa-e2e-room"])
  await queryE2eDatabase('INSERT INTO poker_rooms (id, "countryId", name, "updatedAt") VALUES ($1, $2, $3, NOW())', [otherRoomId, countryId, otherRoomName])
  await queryE2eDatabase('INSERT INTO players (id, email, "screenName", "realNameAlpha", "passwordHash", "updatedAt") SELECT $1, $2, $3, $4, "passwordHash", NOW() FROM players WHERE id = $5', [playerId, e2eEmail(playerId), "QA report player", playerName, E2E_IDS.player[0]])
  await queryE2eDatabase('INSERT INTO content_items (id, kind, title, placement, status, "targetAllRooms", "targetRoomIds", "createdBy", "updatedAt") VALUES ($1, $2, $3, $4, $5, false, $6, $7, NOW())', [promoId, "promo", promoTitle, "inline", "active", ["qa-e2e-room", otherRoomId], E2E_IDS.admin[0]])
  const visitStart = daysAgo(10, 0).toISOString().slice(0, 10)
  const visitEnd = daysAgo(-5, 0).toISOString().slice(0, 10)
  await queryE2eDatabase('INSERT INTO promo_applications (id, "playerId", "promotionId", "countryId", "passportImageKey", "flightTicketImageKey", "visitStartDate", "visitEndDate", "adminStatus", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())', [`qa-report-app-${suffix}`, playerId, promoId, countryId, "qa/passport.png", "qa/flight.png", visitStart, visitEnd, "approved"])
  await queryE2eDatabase('INSERT INTO content_items (id, kind, title, placement, status, "targetAllRooms", "targetRoomIds", "createdBy", "updatedAt") VALUES ($1, $2, $3, $4, $5, false, $6, $7, NOW())', [pointsPromoId, "promo", pointsPromoTitle, "inline", "active", ["qa-e2e-room"], E2E_IDS.admin[0]])
  await queryE2eDatabase('INSERT INTO campaigns (id, "promotionId", name, "startDate", "endDate", status) VALUES ($1, $2, $3, $4, $5, $6)', [campaignId, pointsPromoId, pointsPromoTitle, visitStart, visitEnd, "active"])
  await queryE2eDatabase('INSERT INTO point_rules (id, "campaignId", type, params, status) VALUES ($1, $2, $3, $4, $5)', [ruleId, campaignId, "per_buyin", JSON.stringify({ pointsPerBuyin: 125 }), "active"])
  await queryE2eDatabase('INSERT INTO promo_applications (id, "playerId", "promotionId", "countryId", "passportImageKey", "flightTicketImageKey", "visitStartDate", "visitEndDate", "adminStatus", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())', [`qa-report-points-app-${suffix}`, playerId, pointsPromoId, countryId, "qa/passport.png", "qa/flight.png", visitStart, visitEnd, "approved"])
  // 自店舗で3時間、他店舗で2時間の稼働
  for (const [roomId, minutes, day] of [["qa-e2e-room", 180, 3], [otherRoomId, 120, 2]] as const) {
    const startedAt = daysAgo(day, 4)
    const endedAt = new Date(startedAt.getTime() + minutes * 60_000)
    await queryE2eDatabase('INSERT INTO sessions (id, "playerId", "roomId", status, "startedAt", "endedAt", "totalPlayMinutes", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())', [`qa-report-session-${roomId}-${suffix}`, playerId, roomId, "completed", startedAt, endedAt, minutes])
    for (const [eventType, occurredAt, rateLabel] of [["start", startedAt, "1/2"], ["transfer", new Date(startedAt.getTime() + 60 * 60_000), "2/5"], ["end", endedAt, "2/5"]] as const) {
      await queryE2eDatabase('INSERT INTO session_events (id, "sessionId", "eventType", "occurredAt", "rateLabel", "performedByActorType", "performedByActorId") VALUES ($1, $2, $3, $4, $5, $6, $7)', [`qa-report-event-${roomId}-${eventType}-${suffix}`, `qa-report-session-${roomId}-${suffix}`, eventType, occurredAt, rateLabel, "admin", E2E_IDS.admin[0]])
    }
    if (roomId === "qa-e2e-room") {
      await queryE2eDatabase('INSERT INTO point_ledger_entries (id, "playerId", "entryType", "pointsDelta", "balanceAfter", "relatedSessionId", "relatedRuleId", status, "effectiveAt", "updatedAt") VALUES ($1, $2, $3, $4, $4, $5, $6, $7, $8, NOW())', [`qa-report-ledger-${suffix}`, playerId, "grant", 125, `qa-report-session-${roomId}-${suffix}`, ruleId, "applied", endedAt])
    }
  }
})

for (const [label, viewport] of [["pc", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]] as const) {
  test(`店舗スタッフが自店舗分だけの稼働レポートをスプレッドシートで見られる（${label}）`, async ({ browser }) => {
    test.setTimeout(240_000)
    const context = await browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" })
    const page = await context.newPage()
    const errors: string[] = []
    page.on("pageerror", error => errors.push(`${page.url()}: ${error.message}`))
    await blockExternalBrowserRequests(page)
    await disableDevelopmentReloads(page)
    page.setDefaultNavigationTimeout(90_000)
    try {
      await loginAsQaUser(page, e2eEmail(E2E_IDS.shopStaff[0]))
      await page.waitForURL(/\/shop\/dashboard/)
      await page.goto("/shop/more")
      await page.getByRole("link", { name: /稼働レポート/ }).click()
      await expect(page).toHaveURL(/\/shop\/reports$/)
      await expect(page.getByRole("heading", { name: "全特典 - 稼働レポート" })).toBeVisible({ timeout: 30_000 })

      // プロモ別シート（初期表示）: 自店舗の3時間の稼働だけ。他店舗の行は出ない
      const sheet = page.getByRole("region", { name: "稼働レポートのシート" })
      await expect(sheet.getByText(playerName).first()).toBeVisible()
      await expect(sheet.getByText("3.00", { exact: true }).first()).toBeVisible()
      await expect(sheet.getByText(promoTitle, { exact: true })).toBeVisible()
      await expect(sheet.getByText(pointsPromoTitle, { exact: true })).toBeVisible()
      await expect(sheet.getByText("1/2 → 2/5", { exact: true }).first()).toBeVisible()
      await expect(sheet.getByText("900 pt", { exact: true }).first()).toBeVisible()
      await expect(sheet.getByText("125 pt", { exact: true }).first()).toBeVisible()
      await expect(sheet.getByRole("row").filter({ has: page.getByText(playerName, { exact: true }) }).getByText("2.00", { exact: true })).toHaveCount(0)
      await expect(page.getByText(otherRoomName)).toHaveCount(0)
      await expect(page.locator("#report-room")).toHaveCount(0)
      await page.screenshot({ path: test.info().outputPath(`shop-report-sheet-${label}.png`) })

      // プレイヤー別シート
      await page.getByRole("button", { name: "プレイヤー別シート" }).click()
      await expect(page.getByRole("region", { name: "稼働レポートのシート" }).getByRole("button", { name: playerName })).toBeVisible()
      const playerRow = sheet.getByRole("row").filter({ has: page.getByRole("button", { name: playerName, exact: true }) })
      await expect(playerRow.getByText("1,025 pt", { exact: true })).toBeVisible()
      await page.screenshot({ path: test.info().outputPath(`shop-report-players-${label}.png`) })
      await sheet.getByRole("button", { name: playerName, exact: true }).click()
      await expect(sheet.getByText(promoTitle, { exact: true })).toBeVisible()
      await expect(sheet.getByText(pointsPromoTitle, { exact: true })).toBeVisible()
      await expect(sheet.getByText("1/2 → 2/5", { exact: true }).first()).toBeVisible()

      await page.getByRole("button", { name: "標準テーブル", exact: true }).click()
      await expect(page.locator("tbody").getByText(promoTitle, { exact: true })).toBeVisible()
      await expect(page.locator("tbody").getByText(pointsPromoTitle, { exact: true })).toBeVisible()
      await expect(page.locator("tbody").getByText("1/2 → 2/5", { exact: true }).first()).toBeVisible()

      // CSV ダウンロード
      const download = page.waitForEvent("download")
      await page.getByRole("button", { name: "CSVダウンロード" }).click()
      const file = await download
      const csv = await (await import("node:fs/promises")).readFile(await file.path(), "utf8")
      expect(csv).toContain(playerName)
      expect(csv).toContain(promoTitle)
      expect(csv).toContain(pointsPromoTitle)
      expect(csv).toContain("レート,報酬単位,特典")
      expect(csv).toContain("1/2 → 2/5,pt,")
      expect(csv).not.toContain("¥")
      expect(csv).not.toContain(otherRoomName)

      await page.getByLabel("特典", { exact: true }).selectOption(pointsPromoId)
      await expect(page.locator("tbody").getByText(pointsPromoTitle, { exact: true })).toBeVisible()
      await expect(page.locator("tbody").getByText(promoTitle, { exact: true })).toHaveCount(0)

      // 既存の特典別URLも引き続き開ける。
      await page.goto(`/shop/reports/${promoId}`)
      await expect(page.getByRole("heading", { name: new RegExp(promoTitle) })).toBeVisible()
      await expect(page.getByRole("region", { name: "稼働レポートのシート" }).getByText("3.00", { exact: true }).first()).toBeVisible()
      expect(errors).toEqual([])
    } finally {
      await context.close()
    }
  })
}

test("管理者のレポートは今までどおり全店舗分を見られる", async ({ page }) => {
  test.setTimeout(180_000)
  await blockExternalBrowserRequests(page)
  await disableDevelopmentReloads(page)
  page.setDefaultNavigationTimeout(90_000)
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL(/\/admin\/dashboard/)
  await page.goto(`/admin/content/${promoId}/report`)
  const sheet = page.getByRole("region", { name: "稼働レポートのシート" })
  await expect(sheet.getByText("3.00", { exact: true })).toBeVisible({ timeout: 30_000 })
  await expect(sheet.getByText("2.00", { exact: true })).toBeVisible()
  await expect(page.locator("#report-room")).toBeVisible()
  await expect(sheet.getByText("レート", { exact: true })).toBeVisible()
  await expect(sheet.getByText("1/2 → 2/5", { exact: true }).first()).toBeVisible()
})

test("店舗スタッフは自店舗が対象でない特典のレポートを開けない", async ({ page }) => {
  test.setTimeout(180_000)
  const otherPromoId = `qa-report-other-${suffix}`
  await queryE2eDatabase('INSERT INTO content_items (id, kind, title, placement, status, "targetAllRooms", "targetRoomIds", "createdBy", "updatedAt") VALUES ($1, $2, $3, $4, $5, false, $6, $7, NOW())', [otherPromoId, "promo", `QA他店舗だけの特典 ${suffix}`, "inline", "active", [otherRoomId], E2E_IDS.admin[0]])
  await blockExternalBrowserRequests(page)
  await disableDevelopmentReloads(page)
  page.setDefaultNavigationTimeout(90_000)
  await loginAsQaUser(page, e2eEmail(E2E_IDS.shopStaff[0]))
  await page.waitForURL(/\/shop\/dashboard/)
  await page.goto(`/shop/reports/${otherPromoId}`)
  await expect(page.getByRole("heading", { name: "レポートが見つかりません" })).toBeVisible({ timeout: 30_000 })
})
