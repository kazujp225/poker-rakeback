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

for (const role of ['admin', 'shop', 'player'] as const) {
test(`${role === 'admin' ? '@smoke ' : ''}${role}: 言語メニューの全項目が画面内で選択できる`, async ({ page }, testInfo) => {
  await blockExternalBrowserRequests(page)
  await loginAsQaUser(page, e2eEmail(role === 'shop' ? E2E_IDS.shopStaff[0] : role === 'admin' ? E2E_IDS.admin[0] : E2E_IDS.player[0]))
  await page.waitForURL(role === 'player' ? '**/player/home' : `**/${role}/dashboard`)
  const language = page.locator('button[aria-haspopup="menu"]').filter({
    has: page.locator('[data-no-translate]').filter({ hasText: /^(JA|EN|简|繁|KO)$/ }),
  })
  const menu = page.getByRole('menu')
  const withinViewport = async () => {
    const box = await menu.boundingBox()
    const width = page.viewportSize()!.width
    return Boolean(box && box.x >= 8 && box.x + box.width <= width - 8)
  }
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 812 })
    for (const [locale, code] of [['en', 'EN'], ['zh', '简'], ['hk', '繁'], ['ko', 'KO'], ['ja', 'JA']]) {
      await language.click()
      await expect.poll(withinViewport).toBe(true)
      const choice = menu.locator(`[data-locale="${locale}"]`)
      await choice.click()
      await expect(menu).toHaveCount(0)
      await expect(language).toContainText(code)
    }
    await language.click()
    await expect(menu.getByRole('menuitemradio')).toHaveCount(5)
    await page.screenshot({ path: testInfo.outputPath(`language-menu-${width}.png`) })
    await language.click()
  }
  await language.click()
  await page.setViewportSize({ width: 320, height: 740 })
  await expect.poll(withinViewport).toBe(true)
  await menu.locator('[data-locale="ja"]').click()
  await expect(menu).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
})
}

test('@smoke テーマ切替中も言語ボタンと選択肢の文字を読み取れる', async ({ page }, testInfo) => {
  await blockExternalBrowserRequests(page)
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }))
  await page.emulateMedia({ colorScheme: 'light' })
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL('**/admin/dashboard')
  const language = page.getByRole('button', { name: '言語切替', exact: true })
  await expect(language).toBeVisible()
  for (const open of [false, true]) {
    if (open) await language.click()
    for (const colorScheme of ['dark', 'light'] as const) {
      await language.evaluate(button => {
        const state = { done: false, minimum: 100, samples: 0 }
        Object.assign(window, { languageContrast: state })
        const nodes = [button, ...button.parentElement!.querySelectorAll('[role="menuitemradio"]')]
        const rgba = (value: string) => value.match(/[\d.]+/g)!.map(Number)
        const luminance = (rgb: number[]) => rgb.slice(0, 3).map(value => {
          const channel = value / 255
          return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4
        }).reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0)
        const contrast = (node: Element) => {
          const ancestors: Element[] = []
          for (let element: Element | null = node; element; element = element.parentElement) ancestors.unshift(element)
          let background = [255, 255, 255]
          for (const element of ancestors) {
            const layer = rgba(getComputedStyle(element).backgroundColor)
            const alpha = layer[3] ?? 1
            background = background.map((value, i) => layer[i] * alpha + value * (1 - alpha))
          }
          const foreground = rgba(getComputedStyle(node).color)
          const a = luminance(foreground), b = luminance(background)
          return (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
        }
        matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
          const start = performance.now()
          const frame = () => {
            state.minimum = Math.min(state.minimum, ...nodes.map(contrast))
            state.samples++
            if (performance.now() - start < 240) requestAnimationFrame(frame)
            else state.done = true
          }
          requestAnimationFrame(frame)
        }, { once: true })
      })
      await page.emulateMedia({ colorScheme })
      await expect.poll(() => page.evaluate(() => (window as unknown as { languageContrast: { done: boolean } }).languageContrast.done)).toBe(true)
      const result = await page.evaluate(() => (window as unknown as { languageContrast: { minimum: number; samples: number } }).languageContrast)
      expect(result.samples).toBeGreaterThan(1)
      expect(result.minimum).toBeGreaterThanOrEqual(4.5)
      await page.screenshot({ path: testInfo.outputPath(`language-${open ? 'open' : 'closed'}-${colorScheme}.png`) })
    }
  }
  await page.getByRole('menuitemradio', { name: /English/ }).click()
  await expect(page.getByRole('button', { name: 'Change Language', exact: true })).toContainText('EN')
})
