import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser } from "./e2e-helpers"

test("@smoke お気に入りの取得・解除障害から再試行でき、非公開特典はリンクしない", async ({ page }) => {
  await blockExternalBrowserRequests(page)
  const errors: string[] = []
  page.on("pageerror", error => errors.push(error.message))
  let getFailed = true
  let deleteFailed = true
  let removed = false
  await page.route("**/api/player/favorite-promotions", async route => {
    if (route.request().method() === "DELETE") {
      if (deleteFailed) return route.fulfill({ status: 500, json: { error: "お気に入り解除に失敗しました" } })
      removed = true
      return route.fulfill({ json: { favorited: false } })
    }
    if (getFailed) return route.fulfill({ status: 500, json: { error: "お気に入りを取得できませんでした" } })
    return route.fulfill({ json: { favorites: removed ? [] : [{ promotionId: "hidden", title: "現在公開されていない特典", summary: null, status: "archived", venue: "非公開" }] } })
  })
  await loginAsQaUser(page, e2eEmail(E2E_IDS.player[0]))
  await page.waitForURL(/\/player\/home/)
  // ホームの通信が進行中のまま遷移すると WebKit が中断した fetch を pageerror として記録するため、静穏を待つ
  await page.waitForLoadState("networkidle").catch(() => {})
  await page.goto("/player/profile")
  const section = page.locator("section").filter({ has: page.getByRole("heading", { name: "お気に入りの特典" }) })
  await expect(section.getByRole("alert")).toHaveText("お気に入りを取得できませんでした。")
  await expect(section.getByText("お気に入りの特典はまだありません")).toHaveCount(0)
  getFailed = false
  await section.getByRole("button", { name: "再試行" }).click()
  await expect(section.getByText("現在非公開", { exact: true })).toBeVisible()
  await expect(section.locator('a[href="/promotions/hidden"]')).toHaveCount(0)
  await section.getByRole("button", { name: "解除", exact: true }).click()
  await expect(page.getByRole("region", { name: "通知", exact: true }).getByRole("alert")).toHaveText("お気に入り解除に失敗しました。もう一度お試しください。")
  await expect(section.getByText("現在公開されていない特典")).toBeVisible()
  deleteFailed = false
  await section.getByRole("button", { name: "解除", exact: true }).click()
  await expect(section.getByText("お気に入りの特典はまだありません")).toBeVisible()
  expect(errors).toEqual([])
})
