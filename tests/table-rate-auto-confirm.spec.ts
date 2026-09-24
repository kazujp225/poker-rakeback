import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

const name = `QA自動確定 ${randomUUID().slice(0, 8)}`
const rateLabel = `QA auto ${randomUUID().slice(0, 6)}`

test.afterEach(async () => {
  const tables = await queryE2eDatabase<{ id: string; rateOptionId: string | null }>(
    'SELECT id, "rateOptionId" FROM poker_tables WHERE "roomId" = $1 AND name = $2',
    ["qa-e2e-room", name],
  )
  for (const table of tables) {
    await queryE2eDatabase("DELETE FROM poker_tables WHERE id = $1", [table.id])
  }
  await queryE2eDatabase('DELETE FROM rate_options WHERE "roomId" = $1 AND label = $2', ["qa-e2e-room", rateLabel])
})

test("店舗: レートを確定せずに追加しても入力中のレートでテーブルが作られ、席数は空欄から入力し直せる", async ({ page }) => {
  test.setTimeout(180_000)
  page.setDefaultNavigationTimeout(90_000)
  await blockExternalBrowserRequests(page)
  await disableDevelopmentReloads(page)

  // 小窓では登録済みのレートだけを使える。先に金額つきで登録しておく。
  await queryE2eDatabase('INSERT INTO rate_options (id,"roomId",label,"amountMinor","currencyCode") VALUES ($1,$2,$3,$4,$5)', [`qa-auto-rate-${randomUUID()}`, "qa-e2e-room", rateLabel, 200, "PHP"])

  await loginAsQaUser(page, e2eEmail(E2E_IDS.shopStaff[0]))
  await page.waitForURL(/\/shop\/dashboard/)
  await page.goto("/shop/tables")
  await page.getByRole("button", { name: "＋ テーブル追加" }).click()
  const create = page.getByRole("dialog", { name: "テーブル追加" })
  await create.getByPlaceholder("例: Table 4").fill(name)

  // 席数を空にしても 0 に戻らず、続けて入力しても先頭に 0 が付かない
  const seats = create.locator('input[type="number"]').first()
  await seats.fill("")
  await expect(seats).toHaveValue("")
  await seats.pressSequentially("4")
  await expect(seats).toHaveValue("4")

  // 「レートを確定」を押さずに送信する
  await create.getByPlaceholder("例: 1/2 NL").fill(rateLabel)
  await create.getByRole("button", { name: "追加", exact: true }).click()
  await expect(create).toHaveCount(0)

  await expect.poll(async () => {
    const rows = await queryE2eDatabase<{ seatCount: number; label: string | null }>(
      `SELECT t."seatCount", r.label
         FROM poker_tables t LEFT JOIN rate_options r ON r.id = t."rateOptionId"
        WHERE t."roomId" = $1 AND t.name = $2`,
      ["qa-e2e-room", name],
    )
    return rows[0] ?? null
  }).toEqual({ seatCount: 4, label: rateLabel })
})
