import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUserAndWait, queryE2eDatabase } from "./e2e-helpers"

// 訪問期間が終わった承認済み申込がある会員は、同じ特典に再申込できる（ENTRY と申込フォームが出る）。
// 送信後の保存（前回を ended にして新しい申込を作る）は upload-persistence.postgres.test.ts で実DB確認する。
test("@smoke 訪問期間が終わった特典に、同じ会員が再エントリーできる", async ({ page }) => {
  const key = `qa-reentry-${randomUUID()}`
  const playerId = `${key}-player`
  const promotionId = `${key}-promo`
  const applicationId = `${key}-app`
  const day = (offset: number) => new Date(Date.now() + offset * 86400_000).toISOString().slice(0, 10)
  const [{ id: countryId }] = await queryE2eDatabase<{ id: string }>("SELECT id FROM countries WHERE code='PH'")
  const pageErrors: string[] = []
  page.on("pageerror", error => pageErrors.push(error.message))
  await blockExternalBrowserRequests(page)
  await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ status: 200, contentType: "text/css", body: "" }))
  try {
    await queryE2eDatabase('INSERT INTO players (id,email,"screenName","realNameAlpha","passwordHash","registrationStage","updatedAt") SELECT $1,$2,$3,$4,"passwordHash",$5,NOW() FROM players WHERE id=$6', [playerId, e2eEmail(playerId), "QA reentry", "QA PLAYER", "tier2_approved", E2E_IDS.player[0]])
    await queryE2eDatabase('INSERT INTO content_items (id,title,kind,status,"targetAllRooms","updatedAt") VALUES ($1,$2,$3,$4,true,NOW())', [promotionId, "QA 再エントリー特典", "promo", "active"])
    await queryE2eDatabase('INSERT INTO promo_applications (id,"playerId","promotionId","countryId","passportImageKey","flightTicketImageKey","visitStartDate","visitEndDate","adminStatus","updatedAt") VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,NOW())', [applicationId, playerId, promotionId, countryId, "fixture-only", day(-10), day(-1), "approved"])

    await loginAsQaUserAndWait(page, e2eEmail(playerId), "**/player/home")
    await page.goto(`/promotions/${promotionId}`)
    await expect(page.getByText("期間終了", { exact: true })).toBeVisible()
    const entry = page.getByRole("link", { name: "ENTRY / 特典に申し込む" }).first()
    await expect(entry).toBeVisible()
    await entry.click()
    await expect(page).toHaveURL(new RegExp(`/player/promotions/${promotionId}/apply$`))
    await expect(page.locator("#promo-entry-name")).toBeVisible()
    await expect(page.getByRole("button", { name: "同意して申し込む" })).toBeVisible()
    await expect(page.getByText("管理者承認済み", { exact: true })).toHaveCount(0)
    expect(pageErrors).toEqual([])
  } finally {
    await queryE2eDatabase('DELETE FROM promo_applications WHERE "playerId"=$1', [playerId])
    await queryE2eDatabase("DELETE FROM content_items WHERE id=$1", [promotionId])
    await queryE2eDatabase("DELETE FROM players WHERE id=$1", [playerId])
  }
})
