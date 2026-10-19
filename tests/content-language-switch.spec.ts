import { expect, test, type Page } from '@playwright/test'
import { CONTENT_TRANSLATION_OVERRIDES } from '../src/lib/content-translation-overrides'
import { blockExternalBrowserRequests, disableDevelopmentReloads } from './e2e-helpers'

const languageOrder = ['ja', 'en', 'zh', 'hk', 'ko', 'ja'] as const
const widths = [320, 375, 768, 1440]
const scenarios = [
  { name: 'Newport', sourcePrefix: 'Poker Banana 経由で\n50-100 / 100-200', amount: '24,000' },
  { name: 'PrimePoker', sourcePrefix: 'フィリピン🇵🇭マニラ\nPrime Poker Club Manila', amount: '150' },
] as const

async function selectLanguage(page: Page, locale: string) {
  const button = page.getByRole('banner').locator('button[aria-haspopup="menu"]').filter({
    has: page.locator('[data-no-translate]').filter({ hasText: /^(JA|EN|简|繁|KO)$/ }),
  })
  await button.click()
  await page.getByRole('menu').locator(`[data-locale="${locale}"]`).click()
  await expect(page.locator('html')).toHaveAttribute('data-i18n-locale', locale)
  await expect(page.locator('html')).not.toHaveAttribute('data-i18n-pending')
}

for (const scenario of scenarios) {
  test(`@smoke ${scenario.name}公開本文は5言語を往復しても金額・段落と狭幅表示を保つ`, async ({ page }, testInfo) => {
    test.setTimeout(120_000)
    const translation = CONTENT_TRANSLATION_OVERRIDES.find(item => item.ja.startsWith(scenario.sourcePrefix))
    if (!translation) throw new Error(`Missing published body fixture: ${scenario.name}`)
    await blockExternalBrowserRequests(page)
    await disableDevelopmentReloads(page)
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }))
    await page.addInitScript(() => localStorage.setItem('locale', 'ja'))

    const id = `qa-content-language-${scenario.name.toLowerCase()}`
    const fixture = {
      id, kind: 'promo', title: scenario.name, summary: null, body: translation.ja,
      status: 'active', imageKey: null, displayStart: '2026-01-01', displayEnd: '2027-12-31',
      targetAllRooms: true, targetRoomIds: [], targetRooms: [], rooms: '全店舗',
    }
    let fixtureResponses = 0
    // Exercise the real page and translation bridge; only its content API data is isolated.
    await page.route('**/api/content/published', route => {
      fixtureResponses++
      return route.fulfill({ json: [fixture] })
    })
    await page.route(`**/api/content/${id}`, route => {
      fixtureResponses++
      return route.fulfill({ json: fixture })
    })
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(`/promotions/${id}`)
    // 本文は PromoRichText が見出し・段落・箇条書きに分けて描画する（1つの <p> ではない）。
    const body = page.locator('article > section').first().locator('[data-i18n-content]')
    await expect(body).toBeVisible()
    expect(fixtureResponses).toBeGreaterThan(0)
    const jaText = await body.textContent()

    for (const locale of languageOrder) {
      await selectLanguage(page, locale)
      expect(translation[locale]).toContain(scenario.amount)
      if (locale === 'ja') await expect.poll(() => body.textContent()).toBe(jaText)
      else await expect.poll(() => body.textContent()).not.toMatch(/[ぁ-んァ-ヶ]/)
      const expected = await body.textContent()
      expect(expected).toContain(scenario.amount)

      for (const width of widths) {
        await page.setViewportSize({ width, height: 950 })
        const metrics = await body.evaluate(element => {
          const box = element.getBoundingClientRect()
          const range = document.createRange()
          const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
          const outsideGlyphs: Array<{ glyph: string; left: number; right: number }> = []
          let hangingWhitespace = 0
          let node: Node | null
          while ((node = walker.nextNode())) {
            let offset = 0
            for (const glyph of node.textContent ?? '') {
              range.setStart(node, offset)
              offset += glyph.length
              range.setEnd(node, offset)
              for (const rect of range.getClientRects()) {
                if (rect.width === 0 || (rect.left >= box.left - 1 && rect.right <= box.right + 1)) continue
                // Invisible trailing spaces may hang beyond the line box.
                // Measure every rendered non-whitespace character, including split long words.
                if (/\s/u.test(glyph)) hangingWhitespace++
                else outsideGlyphs.push({ glyph, left: rect.left - box.left, right: rect.right - box.left })
              }
            }
          }
          return {
            horizontalFit: outsideGlyphs.length === 0,
            clipped: element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1,
            pageFits: document.documentElement.scrollWidth <= innerWidth + 1,
            outsideGlyphs,
            hangingWhitespace,
          }
        })
        if (metrics.hangingWhitespace > 0 || metrics.outsideGlyphs.length > 0) {
          await testInfo.attach(`${scenario.name}-${locale}-${width}-glyph-metrics`, { body: JSON.stringify(metrics), contentType: 'application/json' })
        }
        expect(metrics, `${scenario.name} ${locale} ${width}px`).toMatchObject({ horizontalFit: true, clipped: false, pageFits: true, outsideGlyphs: [] })
        expect(await body.textContent()).toBe(expected)
        if (width === 320) await body.screenshot({ path: testInfo.outputPath(`${scenario.name}-${locale}-${width}.png`) })
      }
    }
    expect(errors).toEqual([])
  })
}
