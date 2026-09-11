import { expect, test } from '@playwright/test'
import { blockExternalBrowserRequests, E2E_IDS, e2eEmail, loginAsQaUser } from './e2e-helpers'

for (const role of ['shop', 'player'] as const) {
  test(`@smoke ${role}ヘッダーは狭い画面と各言語で操作が重ならない`, async ({ page }, testInfo) => {
    test.setTimeout(150_000)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await blockExternalBrowserRequests(page)
    // Keep external font loading deterministic without turning its blocked CSS into a page error.
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }))
    await loginAsQaUser(page, e2eEmail(role === 'shop' ? E2E_IDS.shopStaff[0] : E2E_IDS.player[0]))
    await page.waitForURL(role === 'shop' ? '**/shop/dashboard' : '**/player/home')
    const header = page.getByRole('banner')
    const language = header.locator('button[aria-haspopup="menu"]').filter({
      has: page.locator('[data-no-translate]').filter({ hasText: /^(JA|EN|简|繁|KO)$/ }),
    })
    const selectLocale = async (locale: string) => {
      await language.click()
      await page.getByRole('menu').locator(`[data-locale="${locale}"]`).click()
      await expect(page.locator('html')).toHaveAttribute('data-i18n-locale', locale)
      await expect(page.locator('html')).not.toHaveAttribute('data-i18n-pending')
    }
    for (const width of [320, 359, 375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 568 })
      for (const locale of ['ja', 'en', 'zh', 'hk', 'ko']) {
        await selectLocale(locale)
        const brand = header.getByRole('link').first()
        expect(await brand.evaluate(node => node.scrollWidth <= node.clientWidth + 1), `${role} ${width}px ${locale}: brand text spills into controls`).toBe(true)
        const controls = await header.locator('a, button').evaluateAll(nodes => nodes
          .filter(node => node.getBoundingClientRect().width > 0)
          .map(node => {
            const r = node.getBoundingClientRect()
            return { name: node.getAttribute('aria-label') || node.textContent?.trim(), x: r.x, y: r.y, width: r.width, height: r.height,
              hit: node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }
          }))
        expect(controls.length).toBeGreaterThanOrEqual(4)
        for (const [index, control] of controls.entries()) {
          expect(control.x, `${role} ${width}px ${locale}: ${control.name}`).toBeGreaterThanOrEqual(0)
          expect(control.x + control.width).toBeLessThanOrEqual(width)
          expect(control.width).toBeGreaterThanOrEqual(24)
          expect(control.y).toBeGreaterThanOrEqual(0)
          expect(control.y + control.height).toBeLessThanOrEqual(568)
          expect(control.height).toBeGreaterThanOrEqual(24)
          expect(control.hit, `${role} ${width}px ${locale}: ${control.name} obscured`).toBe(true)
          for (const other of controls.slice(index + 1)) {
            const overlapX = Math.min(control.x + control.width, other.x + other.width) - Math.max(control.x, other.x)
            const overlapY = Math.min(control.y + control.height, other.y + other.height) - Math.max(control.y, other.y)
            expect(overlapX > 0.5 && overlapY > 0.5, `${role} ${width}px ${locale}: ${control.name} / ${other.name}`).toBe(false)
          }
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
        if (locale === 'ja' || (locale === 'en' && width === 320)) await header.screenshot({ path: testInfo.outputPath(`${role}-${locale}-${width}.png`) })
      }
    }
    await selectLocale('ja')
    await page.setViewportSize({ width: 320, height: 568 })
    for (const mode of ['dark', 'light']) {
      await header.getByRole('button', { name: '配色を選択', exact: true }).click()
      await page.getByRole('menu').locator(`[data-theme-mode="${mode}"]`).click()
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode)
    }
    await page.waitForLoadState('networkidle')
    await page.goto(role === 'shop' ? '/shop/sessions' : '/player/profile')
    await page.waitForLoadState('networkidle')
    await header.getByRole('link').first().click()
    await expect(page).toHaveURL(role === 'shop' ? /\/shop\/dashboard$/ : /\/player\/home$/)
    await page.waitForLoadState('networkidle')
    await header.getByRole('button', { name: 'ログアウト', exact: true }).click()
    await expect(page).toHaveURL(new URL('/', page.url()).href)
    expect((await page.request.get('/api/players/list', { maxRedirects: 0 })).status()).toBe(401)
    expect(errors).toEqual([])
  })
}
