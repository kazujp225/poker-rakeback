import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

test("管理者が全店舗に作った商品は1つにまとまり、まとめて編集・削除でき、プレイヤーにも1つで見える", async ({ browser }) => {
  test.setTimeout(240_000)
  const productName = `QA全店舗商品 ${randomUUID().slice(0, 8)}`
  const [{ count: roomCount }] = await queryE2eDatabase<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM poker_rooms WHERE status = 'active'",
  )

  const adminContext = await browser.newContext()
  const playerContext = await browser.newContext()
  const admin = await adminContext.newPage()
  const player = await playerContext.newPage()
  const errors: string[] = []
  for (const page of [admin, player]) {
    await blockExternalBrowserRequests(page)
    await disableDevelopmentReloads(page)
    page.setDefaultNavigationTimeout(90_000)
    page.on("pageerror", error => errors.push(`${page.url()}: ${error.message}`))
  }

  try {
    // 全店舗に追加すると、店舗ごとに並ばず1つの商品として出る。
    await loginAsQaUser(admin, e2eEmail(E2E_IDS.admin[0]))
    await admin.waitForURL(/\/admin\/dashboard/)
    await admin.goto("/admin/store-products")
    await admin.getByRole("button", { name: "＋ 商品を追加" }).click()
    const form = admin.getByRole("dialog", { name: "商品を追加" })
    await expect(form.getByRole("button", { name: /全店舗/ })).toHaveAttribute("aria-pressed", "true")
    await form.getByPlaceholder("例: デラックスルーム 1泊").fill(productName)
    await form.locator('input[type="number"]').first().fill("1100")
    await form.getByRole("button", { name: "追加", exact: true }).click()
    await expect(admin.getByText(`${roomCount}店舗に商品を追加しました`)).toBeVisible()
    await expect(admin.getByRole("heading", { name: productName })).toHaveCount(1)
    const card = admin.getByRole("heading", { name: productName }).locator("xpath=ancestor::*[.//button[normalize-space()='編集']][1]")
    await expect(card.getByText(`全店舗（${roomCount}店舗）`)).toBeVisible()
    await admin.screenshot({ path: test.info().outputPath("admin-grouped.png"), fullPage: true })

    // まとめて編集すると、全店舗の商品が同じ内容になる。
    await card.getByRole("button", { name: "編集", exact: true }).click()
    const edit = admin.getByRole("dialog", { name: "商品を編集" })
    await edit.locator('input[type="number"]').first().fill("1200")
    await edit.getByRole("button", { name: "保存", exact: true }).click()
    await expect(admin.getByText("商品を更新しました")).toBeVisible()
    const prices = await queryE2eDatabase<{ pricePoints: number }>(
      'SELECT "pricePoints" FROM store_products WHERE name = $1 AND status <> $2',
      [productName, "deleted"],
    )
    expect(prices).toHaveLength(roomCount)
    expect(new Set(prices.map(row => row.pricePoints))).toEqual(new Set([1200]))

    // プレイヤーの「使う」画面でも1つにまとまり、利用できる店舗が出る。
    await loginAsQaUser(player, e2eEmail(E2E_IDS.player[2]))
    await player.waitForURL(/\/player\//)
    await player.goto("/player/pay")
    const item = player.locator("article").filter({ hasText: productName })
    await expect(item).toHaveCount(1, { timeout: 30_000 })
    await expect(item.getByText(/利用できる店舗：/)).toBeVisible()
    await player.screenshot({ path: test.info().outputPath("player-grouped.png"), fullPage: true })

    // まとめて削除すると、全店舗から消える。
    await card.getByRole("button", { name: "削除", exact: true }).click()
    await admin.getByRole("dialog", { name: "商品を削除しますか？" }).getByRole("button", { name: "削除する" }).click()
    await expect(admin.getByText(`${productName} を削除しました`)).toBeVisible()
    await expect(admin.getByRole("heading", { name: productName })).toHaveCount(0)
    expect(await queryE2eDatabase('SELECT id FROM store_products WHERE name = $1', [productName])).toHaveLength(0)
    expect(errors).toEqual([])
  } finally {
    await adminContext.close()
    await playerContext.close()
  }
})
