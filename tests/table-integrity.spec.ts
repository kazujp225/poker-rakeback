import { randomUUID } from "node:crypto"
import { expect, test, type Response } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

for (const role of ["admin", "shop"] as const) {
  test(`@smoke ${role}: 使用中の席を保護し、終了後はテーブルを削除できる`, async ({ page }) => {
    const network = await blockExternalBrowserRequests(page)
    const errors: string[] = []
    page.on("pageerror", error => errors.push(error.message))
    const name = `QA席 ${randomUUID().slice(0, 8)}`
    const playerId = `qa-seat-player-${randomUUID()}`
    const sessionId = `qa-seat-session-${randomUUID()}`
    const actorId = role === "admin" ? E2E_IDS.admin[0] : E2E_IDS.shopStaff[0]
    // 役割ごとに別のレート名を金額つきで登録し、最後に消す。店舗を切り替えた直後でレートの読み込みが
    // 終わっていなくても確定できるよう、実際の使い方と同じ「25/50」の形の名前にする。
    const smallBlind = 100_000 + Math.floor(Math.random() * 800_000)
    const rateLabel = `${smallBlind}/${smallBlind * 2}`
    await queryE2eDatabase('INSERT INTO rate_options (id,"roomId",label,"amountMinor","currencyCode") VALUES ($1,$2,$3,$4,$5)', [`qa-seat-rate-${randomUUID()}`, "qa-e2e-room", rateLabel, 200, "PHP"])
    const otherTab = await page.context().newPage()
    await blockExternalBrowserRequests(otherTab)
    await disableDevelopmentReloads(otherTab)
    otherTab.on("pageerror", error => errors.push(error.message))
    await otherTab.goto("/login")
    await otherTab.waitForLoadState("networkidle")
    await page.bringToFront()
    const sessionResponses: Response[] = []
    const collectSession = (response: Response) => {
      if (new URL(response.url()).pathname === "/api/auth/session" && response.status() === 200) {
        sessionResponses.push(response)
      }
    }
    otherTab.on("response", collectSession)
    try {
      await loginAsQaUser(page, e2eEmail(actorId))
      await page.waitForURL(new RegExp(`/${role}/dashboard`))
      await page.waitForLoadState("networkidle")
      // Keep early automatic responses, but start the bounded synchronization
      // check after login and cold route compilation have completed.
      await expect.poll(async () => {
        const sessions = await Promise.all(sessionResponses.map(response => response.json()))
        return sessions.some(session => session?.user?.id === actorId)
      }).toBe(true)
    } finally {
      otherTab.off("response", collectSession)
    }
    await otherTab.waitForLoadState("networkidle")
    await otherTab.close()
    await page.goto(`/${role}/tables`)
    if (role === "admin") await page.locator("main select").first().selectOption("qa-e2e-room")
    await page.getByRole("button", { name: "＋ テーブル追加" }).click()
    const create = page.getByRole("dialog", { name: "テーブル追加" })
    await create.getByPlaceholder("例: Table 4").fill(name)
    await create.locator('input[type="number"]').fill("3")
    await create.getByPlaceholder("例: 1/2 NL").fill(rateLabel)
    await create.getByRole("button", { name: "レートを確定", exact: true }).click()
    await create.getByRole("button", { name: "追加", exact: true }).click()
    await expect(create).toHaveCount(0)
    const row = page.getByRole("row").filter({ hasText: name })
    await expect(row).toBeVisible()
    const [table] = await queryE2eDatabase<{ id: string }>('SELECT id FROM poker_tables WHERE "roomId" = $1 AND name = $2', ["qa-e2e-room", name])
    expect(table).toBeTruthy()
    await queryE2eDatabase('INSERT INTO players (id, email, "passwordHash", "realNameAlpha", "screenName", "updatedAt") VALUES ($1, $2, $3, $4, $5, NOW())', [playerId, `${playerId}@example.invalid`, "not-a-login-hash", "QA PLAYER", name])
    await queryE2eDatabase('INSERT INTO sessions (id, "playerId", "roomId", "currentTableId", "currentSeatNo", status, "startedAt", "updatedAt") VALUES ($1, $2, $3, $4, 3, $5, NOW(), NOW())', [sessionId, playerId, "qa-e2e-room", table.id, "on_break"])

    await row.getByRole("button", { name: "編集", exact: true }).click()
    const edit = page.getByRole("dialog", { name: "テーブル編集" })
    await edit.locator('input[type="number"]').fill("2")
    await edit.getByRole("button", { name: "保存", exact: true }).click()
    await expect(page.getByText("使用中の席があるため席数を減らせません。先に席を移動するかセッションを終了してください。", { exact: true })).toBeVisible()
    await expect(edit).toBeVisible()
    await expect(edit.getByRole("alert")).toBeVisible()
    const save = edit.getByRole("button", { name: "保存", exact: true })
    expect(await save.evaluate(button => {
      const bounds = button.getBoundingClientRect()
      return button.contains(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2))
    })).toBe(true)
    const overlapsSave = await page.getByRole("region", { name: "通知", exact: true }).evaluate((region, bounds) => {
      const notice = region.getBoundingClientRect()
      return notice.left < bounds.right && notice.right > bounds.left && notice.top < bounds.bottom && notice.bottom > bounds.top
    }, await save.evaluate(button => button.getBoundingClientRect().toJSON()))
    expect(overlapsSave).toBe(false)
    const [unchanged] = await queryE2eDatabase<{ seatCount: number }>('SELECT "seatCount" FROM poker_tables WHERE id = $1', [table.id])
    expect(unchanged.seatCount).toBe(3)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    await page.screenshot({ path: test.info().outputPath("occupied-seat-error.png"), fullPage: true })
    await edit.locator('input[type="number"]').fill("4")
    await edit.getByRole("button", { name: "保存", exact: true }).click()
    await expect(edit).toHaveCount(0)
    await expect(row.getByRole("cell").nth(2)).toHaveText("4")

    await row.getByRole("button", { name: "無効化", exact: true }).click()
    const archive = page.getByRole("dialog", { name: "テーブルをアーカイブしますか？" })
    await archive.getByRole("button", { name: "アーカイブ", exact: true }).click()
    await expect(page.getByText("稼働中・休憩中のセッションがあるためアーカイブできません。先にセッションを終了してください。", { exact: true })).toBeVisible()
    await expect(archive).toBeVisible()
    // テスト専用セッションを終了状態にして、同じ確認画面から再試行する。
    await queryE2eDatabase('UPDATE sessions SET status = $2, "endedAt" = NOW(), "updatedAt" = NOW() WHERE id = $1', [sessionId, "completed"])
    await archive.getByRole("button", { name: "アーカイブ", exact: true }).click()
    await expect(archive).toHaveCount(0)
    await row.getByRole("button", { name: "削除", exact: true }).click()
    await page.getByRole("dialog", { name: "テーブルを完全に削除しますか？" }).getByRole("button", { name: "完全に削除", exact: true }).click()
    await expect(row).toHaveCount(0)
    expect(await queryE2eDatabase('SELECT id FROM poker_tables WHERE id = $1', [table.id])).toEqual([])
    await queryE2eDatabase('DELETE FROM rate_options WHERE "roomId" = $1 AND label = $2', ["qa-e2e-room", rateLabel])
    expect(errors).toEqual([])
    expect(network.unexpectedHosts).toEqual([])
  })
}
