import { createHash, randomInt, randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

test("@smoke 残高上限を超える付与を表示し、QRを維持して金額を修正できる", async ({ page }, testInfo) => {
  const playerId = `qa-balance-${randomUUID()}`
  const tokenId = createHash("sha256").update(randomUUID()).digest("hex")
  const code = randomInt(10_000_000, 100_000_000).toString()
  const maxBalance = 2_147_483_647
  const expiresAt = new Date(Date.now() + 24 * 60 * 60_000)
  await queryE2eDatabase('INSERT INTO players (id, email, "screenName", "realNameAlpha", "passwordHash", "updatedAt") SELECT $1, $2, $3, $4, "passwordHash", NOW() FROM players WHERE id = $5', [playerId, e2eEmail(playerId), "QA balance limit", "QA PLAYER", E2E_IDS.player[0]])
  await queryE2eDatabase('INSERT INTO point_ledger_entries (id, "playerId", "entryType", "pointsDelta", "balanceAfter", status, "effectiveAt", "expiresAt", "updatedAt") VALUES ($1, $2, $3, $4, $4, $5, NOW(), $6, NOW())', [randomUUID(), playerId, "grant", maxBalance - 99, "applied", expiresAt])
  await queryE2eDatabase('INSERT INTO payment_qr_tokens (id, "playerId", "activePlayerKey", "shortCode", "activeShortCode", "expiresAt") VALUES ($1, $2, $2, $3, $3, $4)', [tokenId, playerId, code, expiresAt])

  await blockExternalBrowserRequests(page)
  const errors: string[] = []
  page.on("pageerror", error => errors.push(error.message))
  await loginAsQaUser(page, e2eEmail(E2E_IDS.shopStaff[0]))
  await page.waitForURL("**/shop/dashboard", { waitUntil: "domcontentloaded", timeout: 60_000 })
  await expect(page.getByRole("heading", { name: "フロア管理" })).toBeVisible()
  await page.goto("/shop/checkout")
  const paymentCode = page.locator("#payment-code")
  // Navigation can finish before the shop authentication/password gate is ready.
  await expect(paymentCode).toBeEditable()
  await paymentCode.fill(code)
  await page.getByRole("button", { name: "確認", exact: true }).click()
  await page.getByRole("button", { name: "このプレイヤーへポイント付与" }).click()
  const dialog = page.getByRole("dialog", { name: "ポイントを手動付与" })
  await dialog.locator("#grant-points").fill("100")
  await dialog.locator("#grant-reason").fill("QA balance boundary")
  const submit = dialog.getByRole("button", { name: "残高へ付与", exact: true })
  await submit.click()
  await expect(dialog.getByRole("alert")).toHaveText("ポイント残高が上限を超えています")
  await expect(submit).toBeEnabled()
  expect(await submit.evaluate(button => {
    const bounds = button.getBoundingClientRect()
    return button.contains(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2))
  })).toBe(true)
  expect((await queryE2eDatabase('SELECT "usedAt" FROM payment_qr_tokens WHERE id = $1', [tokenId]))[0].usedAt).toBeNull()
  expect((await queryE2eDatabase('SELECT COUNT(*)::int AS count FROM point_ledger_entries WHERE "playerId" = $1', [playerId]))[0].count).toBe(1)
  await page.screenshot({ path: testInfo.outputPath("balance-limit.png") })

  await dialog.locator("#grant-points").fill("99")
  await submit.click()
  await expect(page.getByText("QA balance limitさんへ99ptを付与しました", { exact: true })).toBeVisible()
  await expect(dialog).toHaveCount(0)
  expect((await queryE2eDatabase('SELECT "balanceAfter" FROM point_ledger_entries WHERE "sourcePaymentTokenId" = $1', [tokenId]))[0].balanceAfter).toBe(maxBalance)
  expect((await queryE2eDatabase('SELECT "usedAt" FROM payment_qr_tokens WHERE id = $1', [tokenId]))[0].usedAt).not.toBeNull()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  expect(errors).toEqual([])
})
