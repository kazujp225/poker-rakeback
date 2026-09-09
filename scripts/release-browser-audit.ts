/** Read-only page audit. Credentials come from environment; evidence stays outside Git. */
import { chromium, webkit, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

async function main() {
  const baseURL = process.env.RELEASE_BASE_URL
  if (!baseURL || !/^https?:\/\//.test(baseURL)) throw new Error('Set RELEASE_BASE_URL explicitly')
  const output = process.env.RELEASE_OUTPUT || '/tmp/poker-release-browser-audit'
  const widths = (process.env.RELEASE_WIDTHS || '320,375,768,1440').split(',').map(Number)
  if (widths.some(width => !Number.isInteger(width) || width < 200 || width > 4000)) throw new Error('Invalid RELEASE_WIDTHS')
  const colorScheme = process.env.RELEASE_COLOR_SCHEME || 'light'
  if (colorScheme !== 'light' && colorScheme !== 'dark') throw new Error('Invalid RELEASE_COLOR_SCHEME')
  const routes: Record<string, string[]> = {
    public: ['/', '/login', '/signup', '/forgot-password', '/news', '/events', '/benefits', '/estimate', '/features', '/terms', '/privacy'],
    admin: ['/admin/dashboard', '/admin/promo-applications', '/admin/point-approvals', '/admin/kyc-verifications', '/admin/content', '/admin/players', '/admin/promotions', '/admin/session-corrections', '/admin/active-sessions', '/admin/rooms', '/admin/tables', '/admin/shop-staffs', '/admin/admins', '/admin/movements', '/admin/point-purchases', '/admin/exchange-rates', '/admin/store-products', '/admin/tournaments', '/admin/more'],
    shop: ['/shop/dashboard', '/shop/promo-approvals', '/shop/point-approvals', '/shop/players', '/shop/sessions', '/shop/tables', '/shop/billing', '/shop/products', '/shop/checkout', '/shop/more'],
    player: ['/player/home', '/player/points', '/player/profile', '/player/profile/registration', '/player/profile/change-password', '/player/availability', '/player/session', '/player/session/start', '/player/pay', '/player/exchange', '/player/tickets'],
  }
  const results: object[] = []
  if (process.env.RELEASE_EXTRA_ROUTES) {
    const extra: Record<string, string[]> = JSON.parse(await readFile(process.env.RELEASE_EXTRA_ROUTES, 'utf8'))
    for (const [role, paths] of Object.entries(extra)) {
      if (!routes[role] || !Array.isArray(paths) || paths.some(route => typeof route !== 'string' || !route.startsWith('/') || route.startsWith('//'))) throw new Error('Invalid extra routes')
      routes[role].push(...paths)
    }
  }
  routes.admin.push('/admin/campaigns')
  const routeFilter = process.env.RELEASE_ROUTE_FILTER ? new RegExp(process.env.RELEASE_ROUTE_FILTER) : undefined
  let findings = 0
  await mkdir(output, { recursive: true })
  const browser = await (process.env.RELEASE_BROWSER === 'webkit' ? webkit : chromium).launch()
  async function inspect(page: Page, role: string, route: string, width: number) {
    const errors: string[] = []
    const network: string[] = []
    const onError = (error: Error) => errors.push(error.message)
    const onResponse = (response: import('@playwright/test').Response) => {
      if (response.status() >= 400 && new URL(response.url()).origin === new URL(baseURL!).origin) network.push(`${response.status()} ${new URL(response.url()).pathname}`)
    }
    page.on('pageerror', onError)
    page.on('response', onResponse)
    const item: Record<string, unknown> = { role, route, width, colorScheme }
    try {
      await page.setViewportSize({ width, height: 950 })
      const response = await page.goto(route, { waitUntil: 'domcontentloaded', timeout: 60000 })
      const redirects: Record<string, string> = {
        '/admin/exchange-menus': '/admin/store-products',
        '/admin/point-exchanges': '/admin/point-purchases',
        '/player/exchange': '/player/pay',
        '/player/tickets': '/player/pay',
      }
      if (redirects[route]) await expect(page).toHaveURL(new URL(redirects[route], baseURL!).href, { timeout: 30000 })
      await expect(page.locator('body')).toBeVisible({ timeout: 30000 })
      await expect(page.locator('body')).not.toBeEmpty()
      // Wait for the destination UI, not an App Router streaming/redirect shell.
      const ready = route === '/player/session/active'
        ? page.getByText('アクティブなセッションがありません。', { exact: true }).or(page.getByRole('button', { name: '稼働を終了する', exact: true }))
        : page.getByRole('heading').first()
      await expect(ready).toBeVisible({ timeout: 30000 })
      await expect(page.getByText(/^(読み込み中|読込中|更新中|Loading)[.…。]*$/)).toHaveCount(0, { timeout: 30000 })
      // Inspect the settled visual state, including rows under the pointer.
      await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' })
      item.status = response?.status()
      item.actualPath = new URL(page.url()).pathname
      if (role !== 'public' && item.actualPath === '/login') errors.push('Protected page redirected to login')
      await expect(page).toHaveTitle(/\S/, { timeout: 30000 })
      await page.evaluate(() => document.fonts.ready)
      const layout = await page.evaluate(() => {
        return {
          viewport: innerWidth, pageWidth: document.documentElement.scrollWidth, pageHeight: document.documentElement.scrollHeight, mainLandmarks: document.querySelectorAll("main").length,
          headings: Array.from(document.querySelectorAll('h1')).map(el => el.textContent),
          overflowingControls: Array.from(document.querySelectorAll('button,a,input,select,textarea')).filter(el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }).filter(el => {
            const r = el.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1
          }).map(el => ({ text: (el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0,80), html: el.outerHTML.slice(0,300) })),
        }
      })
      item.layout = layout
      if (layout.pageWidth > layout.viewport + 1) errors.push('Horizontal page overflow')
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      item.accessibility = axe.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map(n => ({ target: n.target, html: n.html, summary: n.failureSummary })) }))
      const filename = `${role}-${route.replace(/[^a-z0-9]/gi, '_')}-${width}.png`
      await page.screenshot({ path: path.join(output, filename), fullPage: true })
      item.screenshot = filename
      if (axe.violations.length || errors.length || network.length) findings++
    } catch (error) { errors.push(String(error)); findings++ }
    finally {
      if (!item.screenshot) {
        const filename = `${role}-${route.replace(/[^a-z0-9]/gi, '_')}-${width}-error.png`
        try { await page.screenshot({ path: path.join(output, filename) }); item.screenshot = filename } catch { /* The page may have crashed. */ }
      }
      item.errors = errors; item.network = network
      page.off('pageerror', onError); page.off('response', onResponse)
      results.push(item)
      await writeFile(path.join(output, 'results.json'), JSON.stringify({ baseURL, timestamp: new Date().toISOString(), results }, null, 2))
      console.log(JSON.stringify({ role, route, width, errors, network, axe: (item.accessibility as unknown[])?.length }))
    }
  }
  try {
    for (const role of (process.env.RELEASE_ROLES || 'public,admin,shop,player').split(',')) {
      if (!routes[role]) throw new Error(`Unknown role: ${role}`)
      const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 950 }, reducedMotion: 'reduce', colorScheme, ignoreHTTPSErrors: process.env.RELEASE_ALLOW_SELF_SIGNED === 'true' })
      const page = await context.newPage()
      try {
        if (role !== 'public') {
          const email = process.env[`RELEASE_${role.toUpperCase()}_EMAIL`]
          const password = process.env[`RELEASE_${role.toUpperCase()}_PASSWORD`]
          if (!email || !password) throw new Error(`Missing ${role} credentials`)
          await page.goto('/login', { waitUntil: 'domcontentloaded', timeout: 60000 })
          await page.getByLabel(/メールアドレス|email/i).fill(email)
          await page.getByLabel(/パスワード|password/i).fill(password)
          await page.getByRole('button', { name: /^(ログイン|log in)$/i }).click()
          await page.waitForURL(new RegExp(`/${role}/(?:dashboard|home)`), { waitUntil: 'domcontentloaded', timeout: 30000 })
        }
        for (const route of [...new Set(routes[role])].filter(route => !routeFilter || routeFilter.test(route))) {
          for (const width of widths) await inspect(page, role, route, width)
        }
      } catch (error) {
        findings++
        results.push({ role, loginError: String(error), text: (await page.locator('body').innerText()).slice(0, 2000) })
        await page.screenshot({ path: path.join(output, `${role}-login-error.png`) })
        await writeFile(path.join(output, 'results.json'), JSON.stringify({ baseURL, results }, null, 2))
        console.log(`${role}: login/setup failed`)
      } finally { await context.close() }
    }
  } finally { await browser.close() }
  console.log(`Audit complete: ${results.length} observations, ${findings} with findings. ${output}`)
  process.exitCode = findings ? 1 : 0

}
main().catch(error => { console.error(error); process.exitCode = 1 })
