import { expect, test, type Page } from '@playwright/test'
import { blockExternalBrowserRequests, disableDevelopmentReloads, E2E_IDS, e2eEmail, loginAsQaUser } from './e2e-helpers'

// The isolated server uses Next's development chunk names, without a production hash.
const englishDictionary = /\/_next\/static\/chunks\/[^/?]*translations_ui_en_json[^/?]*\.js(?:\?.*)?$/
const languageButton = (page: Page) => page.locator('button[aria-haspopup="menu"]').filter({
  has: page.locator('[data-no-translate]').filter({ hasText: /^(JA|EN|简|繁|KO)$/ }),
})
const selectLanguage = async (page: Page, locale: string) => {
  await languageButton(page).click()
  await page.getByRole('menu').locator(`[data-locale="${locale}"]`).click()
}
const expectTranslated = async (page: Page, locale: string) => {
  await expect(page.locator('html')).toHaveAttribute('data-i18n-locale', locale)
  await expect(page.locator('html')).not.toHaveAttribute('data-i18n-pending')
  await expect(page.locator('body')).toBeVisible()
}

for (const role of ['admin', 'shop', 'player', 'public'] as const) {
  test(`${role === 'admin' ? '@smoke ' : ''}${role}: 翻訳の通信待機中も画面を操作でき、言語を戻せる`, async ({ page }, testInfo) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await blockExternalBrowserRequests(page)
    if (role === 'public') {
      await disableDevelopmentReloads(page)
      await page.goto('/login')
    } else {
      const id = role === 'admin' ? E2E_IDS.admin[0] : role === 'shop' ? E2E_IDS.shopStaff[0] : E2E_IDS.player[0]
      await loginAsQaUser(page, e2eEmail(id))
      await page.waitForURL(role === 'player' ? '**/player/home' : `**/${role}/dashboard`)
    }
    await expectTranslated(page, 'ja')
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    let held = 0
    await page.route(englishDictionary, async route => {
      held++
      await gate
      await route.continue()
    })
    try {
      await selectLanguage(page, 'en')
      await expect.poll(() => held).toBe(1)
      await expect(page.locator('html')).toHaveAttribute('data-i18n-pending', 'en')
      for (const width of [320, 1440]) {
        await page.setViewportSize({ width, height: 950 })
        await expect(page.locator('body')).toBeVisible()
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await page.getByRole('button', { name: 'Select color theme', exact: true }).click()
        await page.getByRole('menu').locator('[data-theme-mode="dark"]').click()
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
        await page.screenshot({ path: testInfo.outputPath(`pending-${width}.png`) })
      }
      await selectLanguage(page, 'ja')
      await expectTranslated(page, 'ja')
      const response = page.waitForResponse(englishDictionary)
      release()
      await (await response).finished()
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      await expectTranslated(page, 'ja')
      await expect(languageButton(page)).toContainText('JA')
      // The late dictionary remains usable on a subsequent intentional selection.
      await selectLanguage(page, 'en')
      await expectTranslated(page, 'en')
      await selectLanguage(page, 'ja')
      await expectTranslated(page, 'ja')
      expect(errors).toEqual([])
    } finally {
      release()
    }
  })
}

test('辞書の通信失敗後も画面が表示され、日本語へ戻せる', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await blockExternalBrowserRequests(page)
  await disableDevelopmentReloads(page)
  await page.goto('/login')
  await expectTranslated(page, 'ja')
  let failed = 0
  await page.route(englishDictionary, async route => {
    failed++
    await route.abort('failed')
  })
  await selectLanguage(page, 'en')
  await expect.poll(() => failed).toBe(1)
  await expectTranslated(page, 'en')
  await expect(page.locator('#login-email')).toBeEnabled()
  await selectLanguage(page, 'ja')
  await expectTranslated(page, 'ja')
  await page.locator('#login-email').fill('language-recovery@example.invalid')
  await expect(page.locator('#login-email')).toHaveValue('language-recovery@example.invalid')
  expect(errors).toEqual([])
})

test('保存済み言語の初回表示はJS待機中のフォールバックと翻訳復旧を維持する', async ({ page }) => {
  await blockExternalBrowserRequests(page)
  await disableDevelopmentReloads(page)
  await page.addInitScript(() => localStorage.setItem('locale', 'en'))
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route('**/_next/static/**/*.js*', async route => {
    await gate
    await route.continue()
  })
  try {
    await page.goto('/login', { waitUntil: 'commit' })
    await expect(page.locator('html')).toHaveAttribute('data-i18n-pending', 'en')
    await expect(page.locator('body')).toBeAttached()
    await expect(page.locator('body')).toBeHidden()
    // The existing first-paint fallback reveals the page after eight seconds.
    await expect(page.locator('body')).toBeVisible({ timeout: 12_000 })
    await expect(page.locator('#login-email')).toBeDisabled()
  } finally {
    release()
  }
  await expectTranslated(page, 'en')
  await expect(page.locator('#login-email')).toBeEnabled()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/log ?in/i)
  await selectLanguage(page, 'ja')
  await expectTranslated(page, 'ja')
})

// 本番で公開ページの約1%に React #418 (hydration mismatch) が出ていた。
// 原因は描画前スクリプトを <head> に置いていたこと。<head> は Next.js が chunk の
// <script async> を差し込み、読み込み後に取り除く領域で、その出し入れが hydration の
// 走査中に挟まると React が位置を見失い、文書全体をクライアント再描画する。
// 描画前スクリプトは body の先頭に置き、<head> には自前の要素を残さない。
test.describe('公開ページの初回表示', () => {
  test.use({ timezoneId: 'Asia/Tokyo' })

  test('端末と時差があってもhydrationエラーを出さず、headに自前の要素を残さない', async ({ page }) => {
    test.setTimeout(180_000)
    const errors: string[] = []
    // WebKit は遷移で中断した fetch(/api/auth/session や dev 専用の
    // /__nextjs_original-stack-frames) を "due to access control checks" の
    // pageerror として報告する。これは開発サーバー＋WebKit 固有の取得中断で、
    // hydration の失敗ではないので除外する（React #418 は別文言なので検出は保持）。
    page.on('pageerror', error => {
      if (/due to access control checks/.test(error.message)) return
      errors.push(error.message)
    })
    await blockExternalBrowserRequests(page)
    await disableDevelopmentReloads(page)

    // 本番発生率は約1%(828ロード中3件)なので総当たりでは検出できない。
    // 価値があるのは下の head/body の構造アサーションなので、遷移は3周に留める。
    for (let round = 0; round < 3; round += 1) {
      for (const path of ['/news', '/events', '/benefits']) {
        // Wait for the parsed document, then prove that React's translation effect has run.
        // Async development chunks can finish after DOMContentLoaded; SSR visibility alone is insufficient.
        await page.goto(path, { waitUntil: 'domcontentloaded' })
        await expectTranslated(page, 'ja')
        // 進行中の通信を残したまま次へ遷移すると WebKit が中断を例外として記録するため、静穏を待つ
        await page.waitForLoadState('networkidle').catch(() => {})
      }
    }

    // React が位置で走査する自前の要素を <head> に残さない
    const headOwnNodes = await page.evaluate(() =>
      Array.from(document.head.children)
        .filter(element =>
          (element.tagName === 'STYLE' && (element.textContent ?? '').includes('i18n-pending'))
          || (element.tagName === 'SCRIPT' && element.getAttribute('src') === null),
        )
        .map(element => element.tagName.toLowerCase()),
    )
    expect(headOwnNodes).toEqual([])

    // 描画前スクリプトは body の先頭（最初の本文より前）に置く
    const leadingBodyTags = await page.evaluate(() =>
      Array.from(document.body.children)
        .slice(0, 4)
        .map(element => element.tagName.toLowerCase()),
    )
    expect(leadingBodyTags).toContain('style')
    expect(leadingBodyTags).toContain('script')

    expect(errors).toEqual([])
  })
})
