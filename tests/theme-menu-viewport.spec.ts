import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser } from "./e2e-helpers"

for (const role of ["shop", "admin", "player"] as const) {
test(`${role === "shop" ? "@smoke " : ""}${role}: 小さい画面でも配色メニューの文字と全選択肢が画面内に収まる`, async ({page},testInfo) => {
  await blockExternalBrowserRequests(page)
  await page.route("https://fonts.googleapis.com/**",route=>route.fulfill({contentType:"text/css",body:""}))
  await loginAsQaUser(page,e2eEmail(role === "shop" ? E2E_IDS.shopStaff[0] : role === "admin" ? E2E_IDS.admin[0] : E2E_IDS.player[0]))
  await page.waitForURL(role === "player" ? "**/player/home" : `**/${role}/dashboard`)
  await expect(page.getByRole("button",{name:"配色を選択",exact:true})).toBeVisible()
  for(const width of [320,375,768,1440]) {
    await page.setViewportSize({width,height:812})
    await page.getByRole("button",{name:"配色を選択",exact:true}).click()
    const menu=page.getByRole("menu")
    await expect(menu).toBeVisible()
    const bounds=await menu.boundingBox()
    expect(bounds!.x).toBeGreaterThanOrEqual(8)
    expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(width-8)
    for(const mode of ["system","light","dark"]) await expect(menu.locator(`[data-theme-mode="${mode}"]`)).toBeVisible()
    await page.screenshot({path:testInfo.outputPath(`theme-menu-${width}.png`)})
    await menu.locator('[data-theme-mode="dark"]').click()
    await expect(page.locator("html")).toHaveAttribute("data-theme","dark")
    await expect(menu).toHaveCount(0)
    await page.getByRole("button",{name:"配色を選択",exact:true}).click()
    await menu.locator('[data-theme-mode="light"]').click()
    await expect(page.locator("html")).toHaveAttribute("data-theme","light")
  }
  // Opening the menu before resizing must also keep it within the viewport.
  await page.getByRole("button",{name:"配色を選択",exact:true}).click()
  await page.setViewportSize({width:320,height:740})
  await expect.poll(async()=>{
    const box=await page.getByRole("menu").boundingBox()
    return Boolean(box && box.x>=8 && box.x+box.width<=312)
  }).toBe(true)
  await page.getByRole("menu").locator('[data-theme-mode="system"]').click()
  await expect(page.locator("html")).not.toHaveAttribute("data-theme")
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
})

}
