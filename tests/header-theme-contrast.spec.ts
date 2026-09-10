import { expect, test } from '@playwright/test'
import { blockExternalBrowserRequests, E2E_IDS, e2eEmail, loginAsQaUser } from './e2e-helpers'

type ContrastState = { done: boolean; samples: number; controls: Array<{ name: string; minimum: number; threshold: number }> }

for (const role of ['admin', 'shop', 'player'] as const) {
  test(`@smoke ${role}: 配色切替中もヘッダーと配色メニューを読み取れる`, async ({ page }, testInfo) => {
    await blockExternalBrowserRequests(page)
    await page.emulateMedia({ colorScheme: 'light' })
    await page.setViewportSize({ width: 320, height: 950 })
    await loginAsQaUser(page, e2eEmail(role === 'admin' ? E2E_IDS.admin[0] : role === 'shop' ? E2E_IDS.shopStaff[0] : E2E_IDS.player[0]))
    await page.waitForURL(role === 'player' ? '**/player/home' : `**/${role}/dashboard`)
    const theme = page.getByRole('button', { name: '配色を選択', exact: true })
    await expect(theme).toBeVisible()
    for (const open of [false, true]) {
      if (open) await theme.click()
      for (const colorScheme of ['dark', 'light'] as const) {
        await theme.evaluate(button => {
          const nodes = [...button.closest('header')!.querySelectorAll('button')].filter(node => node.getBoundingClientRect().width > 0)
          const state: ContrastState = { done: false, samples: 0, controls: nodes.map(node => ({
            name: node.getAttribute('aria-label') || node.textContent!.trim(),
            minimum: 100,
            threshold: node === button ? 3 : 4.5,
          })) }
          Object.assign(window, { headerContrast: state })
          const rgba = (value: string) => {
            const channels = value.match(/[\d.]+/g)!.map(Number)
            if (value.startsWith('color(srgb ')) return channels.map((channel, index) => index < 3 ? channel * 255 : channel)
            if (/^rgba?\(/.test(value)) return channels
            throw new Error(`Unsupported computed color: ${value}`)
          }
          const luminance = (rgb: number[]) => rgb.slice(0, 3).map(value => {
            const channel = value / 255
            return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4
          }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0)
          const contrast = (node: Element) => {
            const ancestors: Element[] = []
            for (let element: Element | null = node; element; element = element.parentElement) ancestors.unshift(element)
            let background = [255, 255, 255]
            for (const element of ancestors) {
              const layer = rgba(getComputedStyle(element).backgroundColor)
              const alpha = layer[3] ?? 1
              background = background.map((value, index) => layer[index] * alpha + value * (1 - alpha))
            }
            const a = luminance(rgba(getComputedStyle(node).color)), b = luminance(background)
            return (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
          }
          matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
            const start = performance.now()
            const frame = () => {
              nodes.forEach((node, index) => { state.controls[index].minimum = Math.min(state.controls[index].minimum, contrast(node)) })
              state.samples++
              if (performance.now() - start < 240) requestAnimationFrame(frame)
              else state.done = true
            }
            requestAnimationFrame(frame)
          }, { once: true })
        })
        await page.emulateMedia({ colorScheme })
        await expect.poll(() => page.evaluate(() => (window as unknown as { headerContrast: ContrastState }).headerContrast.done)).toBe(true)
        const result = await page.evaluate(() => (window as unknown as { headerContrast: ContrastState }).headerContrast)
        expect(result.samples).toBeGreaterThan(1)
        expect(result.controls).toHaveLength(open ? 6 : 3)
        await testInfo.attach(`contrast-${open}-${colorScheme}`, { body: JSON.stringify(result), contentType: 'application/json' })
        for (const control of result.controls) expect(control.minimum, `${control.name}: ${colorScheme}`).toBeGreaterThanOrEqual(control.threshold)
      }
      if (open) await theme.click()
    }
    await theme.click()
    await page.getByRole('menu').locator('[data-theme-mode="dark"]').click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await page.getByRole('banner').getByRole('button', { name: 'ログアウト', exact: true }).click()
    await expect(page).toHaveURL(new URL('/', page.url()).href)
    expect((await page.request.get('/api/players/list', { maxRedirects: 0 })).status()).toBe(401)
  })
}
