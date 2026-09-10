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
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/login/i)
  await selectLanguage(page, 'ja')
  await expectTranslated(page, 'ja')
})
