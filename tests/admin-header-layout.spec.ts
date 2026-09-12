import { expect, test } from '@playwright/test'
import { blockExternalBrowserRequests, E2E_IDS, e2eEmail, loginAsQaUser } from './e2e-helpers'

test('@smoke 管理者ヘッダーは全言語で重ならず各操作を実行できる', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await blockExternalBrowserRequests(page)
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL('**/admin/dashboard')
  const header = page.locator('.admin-console-header')
  const language = header.locator('button[aria-haspopup="menu"]').filter({
    has: page.locator('[data-no-translate]').filter({ hasText: /^(JA|EN|简|繁|KO)$/ }),
  })
  const selectLocale = async (locale: string) => {
    await language.click()
    await page.getByRole('menu').locator(`[data-locale="${locale}"]`).click()
    await expect(page.locator('html')).toHaveAttribute('data-i18n-locale', locale)
    await expect(page.locator('html')).not.toHaveAttribute('data-i18n-pending')
    await expect(page.locator('body')).toBeVisible()
  }

  for (const width of [320, 359, 360, 374, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 950 })
    for (const locale of ['ja', 'en', 'zh', 'hk', 'ko']) {
      await selectLocale(locale)
      const controls = await header.locator('a, button').evaluateAll(nodes => nodes
        .filter(node => node.getBoundingClientRect().width > 0)
        .map(node => {
          const rect = node.getBoundingClientRect()
          return {
            name: node.getAttribute('aria-label') || node.textContent?.trim(),
            x: rect.x, y: rect.y, width: rect.width, height: rect.height,
            hit: node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
          }
        }))
      expect(controls).toHaveLength(width < 1024 ? 5 : 4)
      for (const [index, control] of controls.entries()) {
        expect(control.x, `${width}px ${locale}: ${control.name}`).toBeGreaterThanOrEqual(0)
        expect(control.x + control.width).toBeLessThanOrEqual(width)
        expect(control.height).toBeGreaterThanOrEqual(44)
        expect(control.hit, `${width}px ${locale}: ${control.name} is reachable`).toBe(true)
        for (const other of controls.slice(index + 1)) {
          const overlapWidth = Math.min(control.x + control.width, other.x + other.width) - Math.max(control.x, other.x)
          const overlapHeight = Math.min(control.y + control.height, other.y + other.height) - Math.max(control.y, other.y)
          expect(overlapWidth > 0.5 && overlapHeight > 0.5, `${width}px ${locale}: ${control.name} / ${other.name}`).toBe(false)
        }
      }
      // 下部タブのラベルは省略記号なしで全文表示（JA「ダッシュボード」が 320/360px で「ダッシュ…」になっていた）。
      const clippedTabs = await page.locator('.admin-console-bottom-nav-label').evaluateAll(nodes => nodes
        .filter(node => node.getBoundingClientRect().width > 0 && node.scrollWidth > node.clientWidth + 1)
        .map(node => node.textContent?.trim()))
      expect(clippedTabs, `${width}px ${locale}: truncated bottom tabs`).toEqual([])
      if (locale === 'ja') await header.screenshot({ path: testInfo.outputPath(`header-${width}.png`) })
    }
  }

  await selectLocale('ja')
  await page.setViewportSize({ width: 320, height: 950 })
  for (const mode of ['dark', 'light']) {
    await header.getByRole('button', { name: '配色を選択', exact: true }).click()
    await page.getByRole('menu').locator(`[data-theme-mode="${mode}"]`).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode)
  }
  await header.getByRole('link', { name: '管理者 管理画面トップ', exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/dashboard$/)
  await page.context().route(url => /^https?:$/.test(url.protocol) && !['127.0.0.1', 'localhost'].includes(url.hostname), route => route.abort('blockedbyclient'))
  const popupReady = page.waitForEvent('popup')
  await header.getByRole('link', { name: 'HOME ↗', exact: true }).click()
  const popup = await popupReady
  await expect(popup).toHaveURL(new URL('/', page.url()).href)
  await popup.close()
  await header.getByRole('button', { name: 'ログアウト', exact: true }).click()
  await expect(page).toHaveURL(new URL('/', page.url()).href)
  expect((await page.request.get('/api/players/list', { maxRedirects: 0 })).status()).toBe(401)
})
