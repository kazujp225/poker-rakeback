import { expect, test, type Locator, type Page, type Request } from '@playwright/test'
import { blockExternalBrowserRequests, E2E_IDS, e2eEmail, loginAsQaUser } from './e2e-helpers'

const locales = ['ja', 'en', 'zh', 'hk', 'ko'] as const
const widths = [320, 375, 768, 1440]

async function selectLocale(page: Page, locale: string) {
  await page.getByRole('banner').locator('button[aria-haspopup="menu"]').filter({
    has: page.locator('[data-no-translate]'),
  }).click()
  await page.locator(`[data-locale="${locale}"]`).click()
  await expect(page.locator('html')).toHaveAttribute('data-i18n-locale', locale)
  await expect(page.locator('html')).not.toHaveAttribute('data-i18n-pending')
}

async function textMetrics(locator: Locator) {
  return locator.evaluate(element => {
    const range = document.createRange()
    range.selectNodeContents(element)
    const rects = [...range.getClientRects()].filter(rect => rect.width > 0)
    const box = element.getBoundingClientRect()
    return {
      width: box.width,
      lines: new Set(rects.map(rect => Math.round(rect.top))).size,
      fits: rects.every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1),
      clipped: element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1,
    }
  })
}

test('@smoke 会員特典の画像・長いタイトル・残日数は5言語の狭幅でも読める', async ({ page }, testInfo) => {
  test.setTimeout(150_000)
  await blockExternalBrowserRequests(page)
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }))
  const end = new Date()
  end.setDate(end.getDate() + 214)
  const displayEnd = end.toISOString().slice(0, 10)
  const titles = ['QA member benefit with a long title Alpha', 'QA member benefit with a long title Beta']
  const venue = 'QA International Poker Room in Manila'
  // Supply deterministic content through the page's real API boundary; no production data is changed.
  await page.route('**/api/content/published', route => route.fulfill({ json: titles.map((title, index) => ({
    id: `qa-layout-promo-${index}`, kind: 'promo', title, status: 'active',
    imageKey: index === 0 ? '/promo/newport-resort.jpeg' : null,
    displayStart: '2026-01-01', displayEnd, targetAllRooms: false, rooms: venue,
  })) }))
  await page.route(/\/api\/promo\/me(?:\?.*)?$/, route => route.fulfill({ json: new URL(route.request().url()).searchParams.has('promotionId') ? { application: null } : { applications: titles.map((title, index) => ({
    id: `qa-layout-application-${index}`, promotionId: `qa-layout-promo-${index}`,
    promotionTitle: title, promotionVenue: venue,
    promotionImageUrl: index === 0 ? '/promo/newport-resort.jpeg' : null,
    visitStartDate: '2020-01-01', visitEndDate: displayEnd, adminStatus: 'approved', mission: null,
  })) } }))
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await loginAsQaUser(page, e2eEmail(E2E_IDS.player[0]))
  await page.waitForURL('**/player/home')

  for (const path of ['/player/home', '/player/profile']) {
    // Login already opened home; reloading would abort its in-flight fixture requests.
    if (path !== '/player/home') {
      await page.goto(path, { waitUntil: 'load', timeout: 60_000 })
    }
    // Card rendering starts only after the authenticated player frame mounts.
    await expect(page.getByRole('banner')).toBeVisible()
    const cards = path.endsWith('/home')
      ? page.locator('li > a[href^="/promotions/qa-layout-promo-"]')
      : page.locator('section[aria-labelledby="active-promotions-title"] a')
    await expect(cards).toHaveCount(2)
    for (const locale of locales) {
      await selectLocale(page, locale)
      for (const width of widths) {
        await page.setViewportSize({ width, height: 950 })
        for (const card of await cards.all()) {
          const title = card.locator('h3, h4')
          const label = `${path} ${locale} ${width}px ${await title.textContent()}`
          const titleMetrics = await textMetrics(title)
          expect(titleMetrics, label).toMatchObject({ fits: true, clipped: false })
          expect(titleMetrics.width, label).toBeGreaterThanOrEqual(100)
          const venueText = card.locator('p').filter({ hasText: venue })
          expect(await textMetrics(venueText), label).toMatchObject({ fits: true, clipped: false })
          const dates = card.locator('p').filter({ hasText: /\d{4}\.\d{2}\.\d{2}/ })
          const dateMetrics = await textMetrics(dates)
          expect(dateMetrics, label).toMatchObject({ fits: true, clipped: false })
          expect(dateMetrics.lines, label).toBeLessThanOrEqual(3)
          if (path.endsWith('/home')) {
            // This fails when the thumbnail and countdown squeeze the central text to one character.
            expect(dateMetrics.width, label).toBeGreaterThanOrEqual(100)
            const countdown = card.locator('p.tabular-nums').last()
            expect(await textMetrics(countdown), label).toMatchObject({ fits: true, clipped: false })
            const [contentBox, countdownBox] = await Promise.all([title.locator('..').boundingBox(), countdown.boundingBox()])
            expect(countdownBox!.y, label).toBeGreaterThanOrEqual(contentBox!.y + contentBox!.height - 1)
          } else {
            const metrics = card.locator('.grid.border-t > div')
            await expect(metrics).toHaveCount(3)
            for (const metric of await metrics.all()) {
              expect((await metric.boundingBox())!.width, label).toBeGreaterThanOrEqual(40)
              for (const text of await metric.locator('p').all()) {
                const measured = await textMetrics(text)
                expect(measured, label).toMatchObject({ fits: true, clipped: false })
                expect(measured.lines, label).toBeLessThanOrEqual(3)
                if (width === 320) expect(measured.lines, label).toBeLessThanOrEqual(1)
              }
            }
          }
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
        if (width === 320) await cards.first().screenshot({ path: testInfo.outputPath(`${path.split('/').pop()}-${locale}-${width}.png`) })
      }
    }
    // Exercise both a present item and a missing item through the actual detail component.
    const exists = path.endsWith('/home')
    if (exists) await page.route('**/api/content/qa-layout-promo-0', route => route.fulfill({ json: {
      id: 'qa-layout-promo-0', kind: 'promo', title: titles[0], status: 'active',
      displayStart: '2026-01-01', displayEnd, targetAllRooms: false, rooms: venue,
    } }))
    await page.setViewportSize({ width: 320, height: 950 })
    const target = exists ? cards.first() : cards.last()
    await target.scrollIntoViewIfNeeded()
    // Capture this detail navigation's requests; an earlier document idle state can already be set.
    const detailResponses = exists ? [
      page.waitForResponse(response => {
        const url = new URL(response.url())
        return response.status() === 200 && url.pathname === '/api/promo/me' && url.searchParams.get('promotionId') === 'qa-layout-promo-0'
      }),
      page.waitForResponse(response => response.status() === 200 && new URL(response.url()).pathname === '/api/players/play-time-summary'),
    ].map(async pending => {
      const response = await pending
      expect(await response.finished()).toBeNull()
    }) : []
    await Promise.all([...detailResponses, target.click()])
    await expect(page).toHaveURL(new RegExp(`/promotions/qa-layout-promo-${exists ? 0 : 1}$`))
    await expect(page.getByRole('heading', { level: 1, name: exists ? titles[0] : /NOT\s*FOUND\./ })).toBeVisible()
  }
  expect(errors).toEqual([])
})

test('@smoke 特典の取得失敗は不存在と区別し再試行で復旧できる', async ({ page }) => {
  test.setTimeout(120_000)
  await blockExternalBrowserRequests(page)
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }))
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  // Track every session request in this test's page, including overlapping requests.
  const pendingSessions = new Set<Request>()
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/auth/session') pendingSessions.add(request)
  })
  page.on('requestfinished', request => { pendingSessions.delete(request) })
  page.on('requestfailed', request => { pendingSessions.delete(request) })
  for (const failure of [503, 403, 'network'] as const) {
    const id = `qa-layout-retry-${failure}`
    const title = `QA recovered promotion ${failure}`
    let recovered = false
    await page.route(`**/api/content/${id}`, route => {
      if (recovered) return route.fulfill({ json: {
        id, kind: 'promo', title, status: 'active', targetAllRooms: true,
        displayStart: '2026-01-01', displayEnd: '2099-12-31',
      } })
      return failure === 'network' ? route.abort('failed') : route.fulfill({ status: failure, json: { error: 'Unavailable' } })
    })
    // Register before the new document starts its real session request.
    const sessionResponse = page.waitForResponse(response => response.status() === 200 && new URL(response.url()).pathname === '/api/auth/session')
      .then(async response => { expect(await response.finished()).toBeNull() })
    await Promise.all([sessionResponse, page.goto(`/promotions/${id}`, { waitUntil: 'domcontentloaded', timeout: 60_000 })])
    const alert = page.getByRole('alert').filter({ hasText: '読み込みに失敗しました' })
    await expect(alert).toBeVisible()
    await expect(page.getByText('404 — NOT FOUND', { exact: true })).toHaveCount(0)
    recovered = true
    await alert.getByRole('button', { name: '再試行', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await expect(alert).toHaveCount(0)
    await expect.poll(() => pendingSessions.size).toBe(0)
    await page.unroute(`**/api/content/${id}`)
  }
  expect(errors).toEqual([])
})

test('@smoke 会計ステップのラベルが5言語・4幅で全文読める', async ({ page }, testInfo) => {
  await blockExternalBrowserRequests(page)
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }))
  await loginAsQaUser(page, e2eEmail(E2E_IDS.shopStaff[0]))
  await page.waitForURL('**/shop/dashboard')
  await page.goto('/shop/checkout')
  const labels = page.locator('main ol li > span')
  await expect(labels).toHaveCount(5)
  for (const locale of locales) {
    await selectLocale(page, locale)
    for (const width of widths) {
      await page.setViewportSize({ width, height: 950 })
      for (const label of await labels.all()) {
        expect(await textMetrics(label), `${locale} ${width}px ${await label.textContent()}`).toMatchObject({ fits: true, clipped: false })
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
      if (width === 320) await labels.first().locator('../..').screenshot({ path: testInfo.outputPath(`checkout-${locale}-${width}.png`) })
    }
  }
})
