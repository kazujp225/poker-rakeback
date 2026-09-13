import { randomUUID } from "node:crypto"
import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

test("@smoke 国アーカイブで新規稼働を拒否し、進行中の終了と履歴絞り込みを維持する", async ({ page, browser }, testInfo) => {
  const key = `qa-archive-${randomUUID()}`
  const playerId = `${key}-player`
  const roomId = `${key}-room`
  const tableId = `${key}-table`
  const rateId = `${key}-rate`
  const promotionId = `${key}-promo`
  const applicationId = `${key}-app`
  const countryId = `${key}-country`
  const visitStart = new Date(Date.now() - 86400_000).toISOString().slice(0, 10)
  const visitEnd = new Date(Date.now() + 86400_000).toISOString().slice(0, 10)
  const network = await blockExternalBrowserRequests(page)
  const pageErrors: string[] = []
  page.on("pageerror", error => pageErrors.push(error.message))
  // Successful empty font CSS avoids an unrelated WebKit blocked-font error.
  await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ status: 200, contentType: "text/css", body: "" }))
  try {
    await queryE2eDatabase('INSERT INTO players (id,email,"screenName","realNameAlpha","passwordHash","registrationStage","updatedAt") SELECT $1,$2,$3,$4,"passwordHash",$5,NOW() FROM players WHERE id=$6', [playerId, e2eEmail(playerId), "QA scope", "QA PLAYER", "tier3", E2E_IDS.player[0]])
    await queryE2eDatabase('INSERT INTO countries (id,code,name,timezone,"currencyCode") VALUES ($1,$2,$3,$4,$5)', [countryId, "QR", "QA アーカイブ国", "Asia/Tokyo", "JPY"])
    await queryE2eDatabase('INSERT INTO poker_rooms (id,"countryId",name,"updatedAt") VALUES ($1,$2,$3,NOW())', [roomId, countryId, "QA アーカイブ国の店舗"])
    await queryE2eDatabase('INSERT INTO rate_options (id,"roomId",label,"amountMinor","currencyCode") VALUES ($1,$2,$3,$4,$5)', [rateId, roomId, "1/2", 200, "JPY"])
    await queryE2eDatabase('INSERT INTO poker_tables (id,"roomId",name,"seatCount","rateOptionId") VALUES ($1,$2,$3,$4,$5)', [tableId, roomId, "QA Table", 9, rateId])
    await queryE2eDatabase('INSERT INTO content_items (id,title,status,"targetAllRooms","updatedAt") VALUES ($1,$2,$3,true,NOW())', [promotionId, "QA 全店舗承認", "active"])
    await queryE2eDatabase('INSERT INTO promo_applications (id,"playerId","promotionId","countryId","passportImageKey","flightTicketImageKey","visitStartDate","visitEndDate","adminStatus","updatedAt") VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,NOW())', [applicationId, playerId, promotionId, countryId, "fixture-only", visitStart, visitEnd, "approved"])
    await loginAsQaUser(page, e2eEmail(playerId))
    await page.waitForURL("**/player/home")
    await page.getByRole("link", { name: "稼働を開始する", exact: true }).click()
    await expect(page.getByLabel("適用する特典")).toHaveValue(applicationId)
    await page.getByLabel("訪問国").selectOption(countryId)
    await page.getByLabel("ポーカールーム").selectOption(roomId)
    await page.getByLabel("テーブル", { exact: false }).selectOption(tableId)
    await page.getByRole("button", { name: /^席1( |$)/ }).click()
    await page.getByRole("button", { name: "稼働を開始する", exact: true }).click()
    const dialog = page.getByRole("dialog", { name: "稼働開始の確認" })
    const start = dialog.getByRole("button", { name: "この時刻で稼働開始", exact: true })
    await expect(dialog).toBeVisible()
    for (const theme of ["light", "dark"]) {
      await page.evaluate(value => document.documentElement.setAttribute("data-theme", value), theme)
      const accessibility = await new AxeBuilder({ page }).include('[role="dialog"]').withRules(["color-contrast"]).analyze()
      expect(accessibility.violations, `${theme} confirmation contrast`).toEqual([])
      await page.setViewportSize({ width: 320, height: 568 })
      await start.click({ trial: true })
      await page.screenshot({ path: testInfo.outputPath(`archive-confirm-${theme}-320x568.png`), scale: "css" })
    }
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"))
    // The country can be archived after the player has opened the confirmation.
    await queryE2eDatabase("UPDATE countries SET status='archived' WHERE id=$1", [countryId])
    await start.click()
    await expect(dialog.getByRole("alert")).toContainText("この国は現在利用できません")
    expect(await queryE2eDatabase('SELECT id FROM sessions WHERE "playerId"=$1', [playerId])).toEqual([])
    expect(await queryE2eDatabase('SELECT id FROM session_events WHERE "performedByActorId"=$1', [playerId])).toEqual([])
    for (const [width, height] of [[320,568], [375,667], [768,950], [1440,950], [844,390]]) {
      await page.setViewportSize({ width, height })
      for (const control of [start, dialog.getByRole("button", { name: "キャンセル", exact: true })]) {
        await control.click({ trial: true })
        await expect.poll(() => control.evaluate(button => {
          const b = button.getBoundingClientRect()
          return b.left >= 0 && b.right <= innerWidth + 1 && b.top >= 0 && b.bottom <= innerHeight + 1 && button.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
        })).toBe(true)
      }
      expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
      await page.screenshot({ path: testInfo.outputPath(`archive-error-${width}x${height}.png`), scale: "css" })
    }
    await queryE2eDatabase("UPDATE countries SET status='active' WHERE id=$1", [countryId])
    await start.click()
    await expect(page).toHaveURL(/\/player\/session\/active$/)
    await expect(page.getByRole("button", { name: "休憩にする", exact: true })).toBeVisible()
    const sessions = await queryE2eDatabase<{ id: string; roomId: string; status: string }>('SELECT id,"roomId",status FROM sessions WHERE "playerId"=$1', [playerId])
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({ roomId, status: "active" })
    expect(await queryE2eDatabase('SELECT "eventType" FROM session_events WHERE "sessionId"=$1', [sessions[0].id])).toEqual([{ eventType: "start" }])
    await queryE2eDatabase("UPDATE countries SET status='archived' WHERE id=$1", [countryId])
    await page.getByRole("button", { name: "稼働を終了する", exact: true }).click()
    const endDialog = page.getByRole("dialog", { name: "稼働を終了しますか？", exact: true })
    await endDialog.getByRole("button", { name: "終了する", exact: true }).click()
    await expect(endDialog).toHaveCount(0)
    await expect.poll(async () => (await queryE2eDatabase<{ status: string }>('SELECT status FROM sessions WHERE id=$1', [sessions[0].id]))[0]?.status).toBe("completed")
    const adminContext = await browser.newContext({ viewport: { width: 375, height: 667 } })
    try {
      const adminPage = await adminContext.newPage()
      const adminNetwork = await blockExternalBrowserRequests(adminPage)
      adminPage.on("pageerror", error => pageErrors.push(error.message))
      await adminPage.route("https://fonts.googleapis.com/**", route => route.fulfill({ status: 200, contentType: "text/css", body: "" }))
      await loginAsQaUser(adminPage, e2eEmail(E2E_IDS.admin[0]))
      await adminPage.waitForURL("**/admin/dashboard")
      await adminPage.getByRole("link", { name: "その他", exact: true }).click()
      await adminPage.getByRole("link", { name: /プロモ・広告コンテンツ/ }).click()
      await expect(adminPage).toHaveURL(/\/admin\/content$/)
      // 初回のページコンパイルと一覧取得を待ってから操作する。
      const reportLink = adminPage.locator(`a[href="/admin/content/${promotionId}/report"]`)
      await expect(reportLink).toBeVisible()
      await reportLink.click()
      const roomSelect = adminPage.getByLabel("店舗（外地）選択")
      await roomSelect.selectOption({ label: "QA アーカイブ国の店舗" })
      await expect(roomSelect).toHaveValue("QA アーカイブ国の店舗")
      await expect(adminPage.getByText("QA PLAYER", { exact: true }).first()).toBeVisible()
      for (const width of [320, 375, 1440]) {
        await adminPage.setViewportSize({ width, height: 950 })
        await roomSelect.click({ trial: true })
        expect(await adminPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
        await adminPage.screenshot({ path: testInfo.outputPath(`archived-report-${width}.png`), scale: "css" })
      }
      expect(adminNetwork.supabaseHosts).toEqual([])
      expect(adminNetwork.unexpectedHosts).toEqual([])
    } finally {
      await adminContext.close()
    }
    expect(network.supabaseHosts).toEqual([])
    expect(network.unexpectedHosts).toEqual([])
    expect(pageErrors).toEqual([])
  } finally {
    await queryE2eDatabase('DELETE FROM session_events WHERE "sessionId" IN (SELECT id FROM sessions WHERE "playerId"=$1)', [playerId])
    await queryE2eDatabase('DELETE FROM sessions WHERE "playerId"=$1', [playerId])
    await queryE2eDatabase('DELETE FROM promo_applications WHERE id=$1', [applicationId])
    await queryE2eDatabase('DELETE FROM content_items WHERE id=$1', [promotionId])
    await queryE2eDatabase('DELETE FROM poker_tables WHERE id=$1', [tableId])
    await queryE2eDatabase('DELETE FROM rate_options WHERE id=$1', [rateId])
    await queryE2eDatabase('DELETE FROM poker_rooms WHERE id=$1', [roomId])
    await queryE2eDatabase('DELETE FROM countries WHERE id=$1', [countryId])
    await queryE2eDatabase('DELETE FROM players WHERE id=$1', [playerId])
  }
})
