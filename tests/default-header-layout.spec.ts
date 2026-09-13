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
        // 省略記号（…）で逃げずにブランド行・下部タブのラベルが全文読めること。
        const clipped = await page.evaluate(() => [...document.querySelectorAll('header a:first-child div, [data-app-bottom-bar] nav a span')]
          .filter(node => node.getBoundingClientRect().width > 0 && node.scrollWidth > node.clientWidth + 1)
          .map(node => node.textContent?.trim()))
        expect(clipped, `${role} ${width}px ${locale}: truncated labels`).toEqual([])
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

for (const role of ['admin', 'shop', 'player'] as const) {
  test(`@smoke ${role}ログアウトは保留中の旧画面応答に取り残されない`, async ({ page }, testInfo) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await blockExternalBrowserRequests(page)
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }))
    const id = role === 'admin' ? E2E_IDS.admin[0] : role === 'shop' ? E2E_IDS.shopStaff[0] : E2E_IDS.player[0]
    await loginAsQaUser(page, e2eEmail(id))
    const landing = role === 'player' ? '/player/home' : `/${role}/dashboard`
    await page.waitForURL(`**${landing}`)
    // networkidle can fire before the authenticated frame mounts and starts its effects.
    // Wait for the real logout control before draining requests and leaving the landing page.
    await expect(page.getByRole('banner').getByRole('button', { name: 'ログアウト', exact: true })).toBeVisible()
    await page.waitForLoadState('networkidle')
    const previousPath = role === 'admin' ? '/admin/admins' : role === 'shop' ? '/shop/sessions' : '/player/profile'
    await page.goto(previousPath)
    await page.waitForLoadState('networkidle')
    await page.evaluate(target => {
      const next = (window as unknown as { next?: { router?: { push(url: string): void } } }).next
      if (!next?.router) throw new Error('Next.js diagnostic router unavailable')
      next.router.push(target)
    }, landing)
    await page.waitForURL(`**${landing}`)
    await page.waitForLoadState('networkidle')
    let releaseOldResponse!: () => void
    const oldResponseReady = new Promise<void>(resolve => { releaseOldResponse = resolve })
    let held = 0
    let ready = false
    let settled!: () => void
    const oldResponseSettled = new Promise<void>(resolve => { settled = resolve })
    let outcome = "pending"
    let routeError: unknown
    await page.route(url => url.pathname === landing && url.searchParams.has('_rsc'), async route => {
      if (held > 0 || route.request().method() !== 'GET') return route.fallback()
      held++
      try {
        const response = await route.fetch()
        expect(response.status()).toBe(200)
        expect(response.headers()['content-type']).toContain('text/x-component')
        await response.body()
        ready = true
        await oldResponseReady
        await route.fulfill({ response })
        outcome = 'fulfilled'
      } catch (error) {
        const failure = route.request().failure()?.errorText ?? ''
        if (/ERR_ABORTED|cancelled|canceled|NS_BINDING_ABORTED/i.test(failure)) outcome = 'navigation-canceled'
        else routeError = error
      } finally {
        settled()
      }
    })
    try {
      // Inject a pending refresh through the installed Next.js diagnostic router.
      // This controls response ordering; authentication and page responses stay real.
      await page.evaluate(() => {
        const next = (window as unknown as { next?: { router?: { refresh(): void } } }).next
        if (!next?.router) throw new Error('Next.js diagnostic router unavailable')
        next.router.refresh()
      })
      await expect.poll(() => ready).toBe(true)
      expect(held).toBe(1)
      const rootResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/' && response.status() === 200)
      await page.getByRole('button', { name: 'ログアウト', exact: true }).click({ noWaitAfter: true })
      await rootResponse
      releaseOldResponse()
      await oldResponseSettled
      expect(routeError).toBeUndefined()
      expect(['fulfilled', 'navigation-canceled']).toContain(outcome)
      await expect(page).toHaveURL(new URL('/', page.url()).href)
      expect((await page.request.get('/api/players/list', { maxRedirects: 0 })).status()).toBe(401)
      const protectedPage = await page.request.get(landing, { maxRedirects: 0 })
      expect(protectedPage.status()).toBe(302)
      expect(new URL(protectedPage.headers().location, page.url()).pathname).toBe('/login')
      await page.goBack()
      await expect.poll(() => new URL(page.url()).pathname).toMatch(new RegExp(`^(?:${previousPath}|/login)$`))
      await expect(page.getByRole('button', { name: 'ログアウト', exact: true })).toHaveCount(0)
      await expect(page.getByRole('link', { name: 'ログインへ', exact: true }).or(page.getByRole('button', { name: 'ログイン', exact: true }))).toBeVisible()
      expect(errors).toEqual([])
      await testInfo.attach('logout-order.json', { body: JSON.stringify({ held, ready, outcome }), contentType: 'application/json' })
    } finally {
      releaseOldResponse()
    }
  })
}
