import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { hashPassword } from "../src/lib/auth/native-bcrypt"
import { E2E_QA_PASSWORD } from "../scripts/e2e-test-environment"
import { E2E_IDS, blockExternalBrowserRequests, disableDevelopmentReloads, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

for (const role of ["admin", "shop", "player"] as const) {
  test(`@smoke ${role}: 認証情報変更後のCookie再送を拒否し、再ログインできる`, async ({ page, browser, baseURL }) => {
    const id = `qa-credentials-${randomUUID()}`
    const email = e2eEmail(id)
    const password = `Updated-${randomUUID()}`
    if (role === "admin") {
      await queryE2eDatabase('INSERT INTO admins (id, email, name, "passwordHash") SELECT $1, $2, $3, "passwordHash" FROM admins WHERE id = $4', [id, email, "QA credentials admin", E2E_IDS.admin[0]])
    } else if (role === "shop") {
      await queryE2eDatabase('INSERT INTO shop_staffs (id, email, name, "passwordHash", "roomId", "mustChangePassword") SELECT $1, $2, $3, "passwordHash", "roomId", true FROM shop_staffs WHERE id = $4', [id, email, "QA credentials staff", E2E_IDS.shopStaff[0]])
    } else {
      await queryE2eDatabase('INSERT INTO players (id, email, "screenName", "realNameAlpha", "passwordHash", "updatedAt") SELECT $1, $2, $3, $4, "passwordHash", NOW() FROM players WHERE id = $5', [id, email, "QA credentials player", "QA PLAYER", E2E_IDS.player[0]])
    }
    await blockExternalBrowserRequests(page)
    const errors: string[] = []
    page.on("pageerror", error => errors.push(error.message))
    await loginAsQaUser(page, email)
    const landing = role === "player" ? "/player/home" : `/${role}/dashboard`
    await page.waitForURL(`**${landing}`, { waitUntil: "domcontentloaded", timeout: 60_000 })
    await page.waitForLoadState("networkidle")
    expect(await (await page.request.get("/api/auth/session")).json()).toMatchObject({ user: { id } })
    const oldState = await page.context().storageState()

    if (role === "shop") {
      await expect(page.getByRole("heading", { name: "初回パスワード変更" })).toBeVisible()
      await page.getByLabel("現在のパスワード（初期パスワード）", { exact: true }).fill(E2E_QA_PASSWORD)
      await page.getByLabel("新しいパスワード", { exact: true }).fill(password)
      await page.getByLabel("新しいパスワード（確認）", { exact: true }).fill(password)
      await page.getByRole("button", { name: "パスワードを変更する", exact: true }).click()
      await expect(page).toHaveURL(/\/login$/)
    } else {
      // 管理者・プレイヤーはDBへ保存された新しい認証情報を使い、既存Cookieの失効を検証する。
      const passwordHash = await hashPassword(password, 12)
      if (role === "admin") await queryE2eDatabase('UPDATE admins SET "passwordHash" = $1 WHERE id = $2', [passwordHash, id])
      else await queryE2eDatabase('UPDATE players SET "passwordHash" = $1, "updatedAt" = NOW() WHERE id = $2', [passwordHash, id])
    }

    const privateApi = role === "admin" ? "/api/players/list" : role === "shop" ? "/api/sessions/shop-list" : "/api/player/favorite-promotions"
    // Cookie削除だけに依存しないことを、変更前のCookieを別ブラウザcontextから再送して確認する。
    const replay = await browser.newContext({ baseURL, storageState: oldState })
    try {
      for (let retry = 0; retry < 2; retry++) expect((await replay.request.get(privateApi)).status()).toBe(401)
      expect(await (await replay.request.get("/api/auth/session")).json()).toBeNull()
      const oldPage = await replay.newPage()
      await blockExternalBrowserRequests(oldPage)
      await disableDevelopmentReloads(oldPage)
      await oldPage.goto(landing)
      await expect(oldPage).toHaveURL(/\/login(?:\?|$)/)
    } finally { await replay.close() }

    await page.goto("/login")
    await page.getByLabel("メールアドレス", { exact: true }).fill(email)
    await page.getByLabel("パスワード", { exact: true }).fill(password)
    await page.getByRole("button", { name: "ログイン", exact: true }).click()
    await page.waitForURL(`**${landing}`, { waitUntil: "domcontentloaded", timeout: 60_000 })
    await page.waitForLoadState("networkidle")
    expect((await page.request.get(privateApi)).status()).toBe(200)
    const session = await (await page.request.get("/api/auth/session")).json()
    expect(session.user.id).toBe(id)
    expect(JSON.stringify(session)).not.toContain("credentialVersion")
    expect(JSON.stringify(session)).not.toContain("passwordHash")
    if (role === "shop") await expect(page.getByRole("heading", { name: "初回パスワード変更" })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    expect(errors).toEqual([])
  })
}
