import { randomUUID } from "node:crypto"
import { expect, test, type Page } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

const VIEWPORTS = [["pc", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]] as const

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(1)
}

for (const [label, viewport] of VIEWPORTS) {
  test(`利用規約の全17条をフッターから開ける（${label}）`, async ({ browser }) => {
    test.setTimeout(120_000)
    const context = await browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" })
    const page = await context.newPage()
    await blockExternalBrowserRequests(page)
    await disableDevelopmentReloads(page)
    page.setDefaultNavigationTimeout(90_000)
    try {
      await page.goto("/")
      await page.locator("footer").getByRole("link", { name: "会員限定特典・Banana Point利用規約" }).click()
      await expect(page).toHaveURL(/\/terms\/banana-point$/)
      await expect(page.getByRole("heading", { level: 1, name: "Poker Banana 会員限定特典・Banana Point利用規約" })).toBeVisible({ timeout: 30_000 })
      await expect(page.getByRole("heading", { level: 2 })).toHaveCount(17)
      await expect(page.getByRole("heading", { level: 2, name: /^第17条/ })).toBeAttached()
      await expect(page.getByText("ゲーム参加の手配を目的としてカジノ会員情報や登録情報を第三者へ提供すること")).toBeVisible()
      await page.getByRole("navigation", { name: "条文の目次" }).getByRole("link", { name: /^第4条/ }).click()
      await expect(page).toHaveURL(/#article-4$/)
      await noHorizontalOverflow(page)
      await page.screenshot({ path: test.info().outputPath(`terms-${label}.png`) })
    } finally {
      await context.close()
    }
  })

  test(`会員登録では重要事項6項目すべてに同意しないと登録できず、同意を記録する（${label}）`, async ({ browser }) => {
    test.setTimeout(180_000)
    const context = await browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" })
    const page = await context.newPage()
    await blockExternalBrowserRequests(page)
    await disableDevelopmentReloads(page)
    page.setDefaultNavigationTimeout(90_000)
    const email = `terms-${label}-${randomUUID().slice(0, 8)}@example.invalid`
    try {
      const sessionReady = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/session" && response.status() === 200, { timeout: 60_000 })
      await page.goto("/signup", { waitUntil: "domcontentloaded" })
      await sessionReady
      await page.locator("#signup-screenName").fill(`terms_${label}`)
      await page.locator("#signup-email").fill(email)
      await page.locator("#signup-password").fill("password123")
      await page.locator("#signup-passwordConfirmation").fill("password123")
      await expect(page.getByText("同意状況 0/6")).toBeVisible()
      await expect(page.getByRole("link", { name: /全文を読む/ })).toHaveAttribute("href", "/terms/banana-point")

      // 5項目だけでは登録できない
      for (let index = 1; index <= 5; index += 1) await page.getByLabel(`重要事項${index}`).check()
      await expect(page.getByText("同意状況 5/6")).toBeVisible()
      await page.getByRole("button", { name: "同意してアカウントを作成" }).click()
      await expect(page.getByText("重要事項をすべて確認し、チェックしてください")).toBeVisible()
      await expect(page).toHaveURL(/\/signup/)
      await page.getByText("会員限定特典の重要事項").scrollIntoViewIfNeeded()
      await noHorizontalOverflow(page)
      await page.screenshot({ path: test.info().outputPath(`signup-consent-${label}.png`), fullPage: true })

      await page.getByLabel("重要事項6").check()
      await expect(page.getByText("同意状況 6/6")).toBeVisible()
      await page.getByRole("button", { name: "同意してアカウントを作成" }).click()
      await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 })

      const rows = await queryE2eDatabase<{ context: string; termsVersion: string; items: number }>(
        'SELECT c.context, c."termsVersion", jsonb_array_length(c."agreedItems") AS items FROM terms_consents c JOIN players p ON p.id = c."playerId" WHERE p.email = $1',
        [email],
      )
      expect(rows).toEqual([{ context: "signup", termsVersion: "2026-10-08", items: 6 }])

      if (label === "pc") {
        // 管理者はプレイヤー詳細で同意履歴を確認できる
        const [{ id }] = await queryE2eDatabase<{ id: string }>("SELECT id FROM players WHERE email = $1", [email])
        const admin = await browser.newPage({ viewport })
        await blockExternalBrowserRequests(admin)
        await disableDevelopmentReloads(admin)
        admin.setDefaultNavigationTimeout(90_000)
        await loginAsQaUser(admin, e2eEmail(E2E_IDS.admin[0]))
        await admin.waitForURL(/\/admin\/dashboard/)
        await admin.goto(`/admin/players/${id}`)
        await expect(admin.getByRole("heading", { name: "利用規約への同意履歴" })).toBeVisible({ timeout: 30_000 })
        const row = admin.locator("tr").filter({ hasText: "会員登録（重要事項）" })
        await expect(row).toContainText("2026-10-08")
        await expect(row).toContainText("6項目に同意")
        await row.getByText("6項目に同意").click()
        await expect(row.getByText(/個人含む、他社エージェント等を通じて、別のポーカーゲーム/)).toBeVisible()
        await row.scrollIntoViewIfNeeded()
        await admin.screenshot({ path: test.info().outputPath("admin-consent-history.png") })
        await admin.close()
      }
    } finally {
      await context.close()
    }
  })
}

for (const [label, viewport] of VIEWPORTS) {
  test(`特典の申し込みは、重要事項に未同意なら6項目、同意済みなら1項目で同意を求める（${label}）`, async ({ browser }) => {
    test.setTimeout(180_000)
    const suffix = randomUUID().slice(0, 8)
    const playerId = `qa-terms-${suffix}`
    const promoId = `qa-terms-promo-${suffix}`
    await queryE2eDatabase('INSERT INTO players (id, email, "screenName", "realNameAlpha", "passwordHash", "updatedAt") SELECT $1, $2, $3, $4, "passwordHash", NOW() FROM players WHERE id = $5', [playerId, e2eEmail(playerId), `QA terms ${suffix}`, "QA TERMS", E2E_IDS.player[0]])
    await queryE2eDatabase('INSERT INTO content_items (id, kind, title, summary, placement, status, "targetAllRooms", "createdBy", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, true, $7, NOW())', [promoId, "promo", `QA規約同意の特典 ${suffix}`, "1時間ごとに100ポイント", "inline", "active", E2E_IDS.admin[0]])

    const context = await browser.newContext({ viewport, isMobile: label === "mobile", hasTouch: label === "mobile" })
    const page = await context.newPage()
    await blockExternalBrowserRequests(page)
    await disableDevelopmentReloads(page)
    page.setDefaultNavigationTimeout(90_000)
    // 画像の保存先（Supabase）が無い環境なので、送信内容だけを受け取って確認する
    const submitted: string[] = []
    let failNextSubmission = false
    await page.route("**/api/promo/submit", async (route) => {
      const body = route.request().postDataBuffer()?.toString("utf8") ?? ""
      const match = body.match(/name="consents"\r\n\r\n([^\r]*)/)
      submitted.push(match?.[1] ?? "")
      if (failNextSubmission) {
        failNextSubmission = false
        await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "アップロードに失敗しました。再度お試しください" }) })
        return
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, id: "qa" }) })
    })
    try {
      await loginAsQaUser(page, e2eEmail(playerId))
      await page.waitForURL(/\/player\/|\/onboarding/)

      // 1回目（重要事項に未同意）: 6項目
      await page.goto(`/player/promotions/${promoId}/apply`)
      await expect(page.locator("#promo-entry-name")).toBeVisible({ timeout: 30_000 })
      await expect(page.getByText("同意状況 0/6")).toBeVisible()
      await expect(page.getByText("この特典の提供条件")).toBeVisible()
      await page.locator("#promo-entry-name").fill("QA TERMS")
      await page.getByRole("button", { name: "同意して申し込む" }).click()
      await expect(page.getByText("重要事項をすべて確認し、チェックしてください").first()).toBeVisible()
      expect(submitted).toEqual([])
      await page.getByText("会員限定特典の重要事項").scrollIntoViewIfNeeded()
      await noHorizontalOverflow(page)
      await page.screenshot({ path: test.info().outputPath(`apply-first-${label}.png`), fullPage: true })

      // 2回目以降（重要事項に同意済み）: 規約・特典条件への同意1項目
      await queryE2eDatabase('INSERT INTO terms_consents (id, "playerId", "termsVersion", context, "agreedItems") VALUES ($1, $2, $3, $4, $5)', [randomUUID(), playerId, "2026-10-08", "signup", JSON.stringify([])])
      await page.reload()
      await expect(page.locator("#promo-entry-name")).toBeVisible({ timeout: 30_000 })
      await expect(page.getByText("同意状況 0/6")).toHaveCount(0)
      const single = page.getByLabel("規約への同意", { exact: true })
      await expect(single).toBeVisible()
      await expect(page.getByText("「Poker Banana 会員限定特典・Banana Point利用規約」および本特典の提供条件を確認し、同意します。")).toBeVisible()
      await page.locator("#promo-entry-name").fill("QA TERMS")
      // 書類の入力チェックより前に同意を求める
      await page.getByRole("button", { name: "同意して申し込む" }).click()
      await expect(page.getByText("利用規約と本特典の提供条件を確認し、チェックしてください").first()).toBeVisible()
      await single.check()
      await single.scrollIntoViewIfNeeded()
      await page.screenshot({ path: test.info().outputPath(`apply-repeat-${label}.png`), fullPage: true })
      expect(submitted).toEqual([])

      // 書類を入れて申し込むと、同意（1項目）が一緒に送られる
      const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)
      await page.locator("#promo-entry-start").fill(day(3))
      await page.locator("#promo-entry-end").fill(day(6))
      const png = { name: "doc.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex") }
      await page.locator("#promo-entry-passport").setInputFiles(png)
      await page.locator("#promo-entry-flight").setInputFiles(png)
      const submit = page.getByRole("button", { name: "同意して申し込む" })
      const error = page.locator("form").getByRole("alert")

      // 日付の min 制約に触れても送信が無反応にならず、理由を画面内に残す。
      await page.locator("#promo-entry-start").fill(day(-1))
      await submit.click()
      await expect(error).toContainText("訪問予定日は今日以降")
      await expect(error).toBeInViewport()
      await page.locator("#promo-entry-start").fill(day(3))
      await page.locator("#promo-entry-end").fill(day(2))
      await submit.click()
      await expect(error).toContainText("終了日は開始日より後")
      await page.locator("#promo-entry-end").fill(day(6))

      await page.locator("#promo-entry-name").fill("QA　TERMS")
      await submit.click()
      await expect(error).toContainText("大文字の英字と半角スペースのみ")
      // 従来の4秒で消える通知では、原因を見落として繰り返し押すことになる。
      await page.waitForTimeout(4500)
      await expect(error).toBeVisible()
      await page.locator("#promo-entry-name").fill("QA TERMS")
      await page.locator("#promo-entry-flight").setInputFiles([])
      await submit.click()
      await expect(error).toContainText("航空券画像")
      expect(submitted).toEqual([])
      await page.locator("#promo-entry-flight").setInputFiles(png)

      // サーバーエラーも消えずに表示され、同じ入力のまま再送できる。
      failNextSubmission = true
      await submit.click()
      await expect(error).toContainText("アップロードに失敗しました")
      await expect(submit).toBeEnabled()
      await submit.click()
      await expect.poll(() => submitted.length, { timeout: 15_000 }).toBe(2)
      expect(JSON.parse(submitted[0])).toEqual(["promo_terms"])
      expect(JSON.parse(submitted[1])).toEqual(["promo_terms"])
      await expect(page.getByRole("heading", { name: "申し込みが完了しました" })).toBeVisible()
    } finally {
      await context.close()
    }
  })
}
