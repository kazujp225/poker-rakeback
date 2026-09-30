import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { E2E_IDS, e2eEmail, loginAsQaUser } from './e2e-helpers'

test('ニュースを作成・編集・公開確認・公開終了できる', async ({ page }, testInfo) => {
  test.setTimeout(180_000)
  const title = `QA release article ${testInfo.project.name}`
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL(/\/admin\/dashboard/, { waitUntil: 'commit' })
  await page.goto('/admin/content', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '+ 新規作成', exact: true }).click()
  const createDialog = page.getByRole('dialog', { name: 'コンテンツを新規作成' })
  await createDialog.getByLabel('表示枠（掲載する位置）', { exact: false }).selectOption({ label: '最新ニュース' })
  await createDialog.getByLabel('タイトル', { exact: false }).fill(title)
  await createDialog.getByLabel('本文（詳細ページ用）').fill('公開・更新・削除を確認するQA記事です。')
  await createDialog.getByRole('button', { name: '登録する', exact: true }).click()
  await expect(createDialog).toHaveCount(0)
  const row = page.getByRole('row').filter({ hasText: title })
  await expect(row).toHaveCount(1)
  await row.getByRole('button', { name: '編集', exact: true }).click()
  const editDialog = page.getByRole('dialog', { name: 'コンテンツを編集' })
  await editDialog.getByLabel('本文（詳細ページ用）').fill('更新されたQA記事の本文です。')
  await editDialog.getByRole('button', { name: '保存する', exact: true }).click()
  await expect(editDialog).toHaveCount(0)
  await page.goto('/news', { waitUntil: 'domcontentloaded' })
  await page.getByRole('link').filter({ hasText: title }).click()
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
  await expect(page.getByText('更新されたQA記事の本文です。', { exact: true })).toBeVisible()
  const articleUrl = page.url()
  await page.goto('/admin/content', { waitUntil: 'domcontentloaded' })
  await row.getByRole('button', { name: '公開終了', exact: true }).click()
  await page.getByRole('dialog', { name: 'コンテンツの公開を終了しますか？' }).getByRole('button', { name: '公開を終了する', exact: true }).click()
  await expect(row.getByRole('button', { name: '公開終了', exact: true })).toBeDisabled()
  await expect(row.getByText('終了', { exact: true })).toBeVisible()
  expect((await page.request.get(articleUrl)).status()).toBe(404)
})

for (const width of [320, 1440]) {
  test(`プレイヤーの一覧リンクが実在する画面へ遷移する (${width}px)`, async ({ page }) => {
    test.setTimeout(180_000)
    await page.setViewportSize({ width, height: 950 })
    await loginAsQaUser(page, e2eEmail(E2E_IDS.player[1]))
    await page.waitForURL(/\/player\/home/, { waitUntil: 'commit' })
    await expect(page.getByRole('link', { name: 'すべて見る', exact: true })).toHaveCount(2)
    for (const [label, target, index] of [['ニュース一覧へ', '/news', 0], ['提携店舗特典一覧へ', '/benefits', 0], ['すべて見る', '/benefits', 0], ['すべて見る', '/player/session', 1]] as const) {
      await page.goto('/player/home', { waitUntil: 'domcontentloaded' })
      const link = page.getByRole('link', { name: label, exact: true }).nth(index)
      await expect(link).toHaveAttribute('href', target)
      await link.click()
      await expect(page).toHaveURL(new RegExp(`${target}$`))
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByText('This page could not be found.')).toHaveCount(0)
    }
  })
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`コンテンツ作成フォームはラベル操作とキーボードで利用できる (${colorScheme})`, async ({ page }, testInfo) => {
    test.setTimeout(120_000)
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ width: 375, height: 950 })
    await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
    await page.waitForURL(/\/admin\/dashboard/, { waitUntil: 'commit' })
    await page.goto('/admin/content')
    const trigger = page.getByRole('button', { name: '+ 新規作成', exact: true })
    // Safari does not focus buttons on pointer click; exercise keyboard return
    // from a keyboard-opened dialog, with a real focused invoking control.
    await trigger.focus()
    await trigger.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'コンテンツを新規作成' })
    await expect(dialog).toBeVisible()
    const controls = dialog.locator('input:not([type=hidden]),select,textarea')
    for (const control of await controls.all()) {
      if (await control.isVisible()) await expect(control).toHaveAccessibleName(/\S/)
    }
    const violations = (await new AxeBuilder({ page }).include('[role=dialog]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations
    await testInfo.attach('modal-accessibility.json', { body: JSON.stringify(violations, null, 2), contentType: 'application/json' })
    expect(violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) }))).toEqual([])
    const label = dialog.locator('label[for]').first()
    const inputId = await label.getAttribute('for')
    await label.click()
    expect(await page.evaluate(() => document.activeElement?.id)).toBe(inputId)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })
}

for (const role of ['admin', 'shop', 'player'] as const) {
  test(`${role}: ログアウトすると保護画面を開けない`, async ({ page }) => {
    const id = role === 'admin' ? E2E_IDS.admin[0] : role === 'shop' ? E2E_IDS.shopStaff[0] : E2E_IDS.player[1]
    await loginAsQaUser(page, e2eEmail(id))
    await page.waitForURL(new RegExp(`/${role}/(?:dashboard|home)`), { waitUntil: 'commit' })
    const landing = new URL(page.url()).pathname
    const authenticatedResponse = await page.request.get(landing)
    expect(authenticatedResponse.status()).toBe(200)
    expect(authenticatedResponse.headers()['set-cookie'] ?? '').not.toContain('authjs.session-token')
    await page.getByRole('button', { name: 'ログアウト', exact: true }).click()
    await expect(page).toHaveURL(new URL('/', page.url()).href)
    const response = await page.request.get(landing, { maxRedirects: 0 })
    expect(response.status()).toBe(302)
    expect(new URL(response.headers().location, page.url()).pathname).toBe('/login')
    const privateResponse = await page.request.get('/api/players/list', { maxRedirects: 0 })
    expect(privateResponse.status()).toBe(401)
  })
}

for (const mode of ['light', 'dark'] as const) {
  test(`トップページはJS待機中も保存済みの配色で表示され、描画エラーなく操作できる (${mode})`, async ({ page }) => {
    const pageErrors: string[] = []
    page.on('pageerror', error => pageErrors.push(error.message))
    await page.addInitScript(savedMode => localStorage.setItem('theme', savedMode), mode)
    let releaseScripts!: () => void
    const scriptsReady = new Promise<void>(resolve => { releaseScripts = resolve })
    await page.route('**/_next/static/**/*.js*', async route => {
      await scriptsReady
      await route.continue()
    })
    try {
      await page.goto('/', { waitUntil: 'commit' })
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    } finally {
      releaseScripts()
    }
    await expect(page.getByRole('button', { name: '配色を選択', includeHidden: true }).first().locator('[data-theme-icon]')).not.toHaveAttribute('data-theme-icon', 'system')
    const faq = page.getByRole('button', { name: 'ニュースや大会情報は登録せずに閲覧できますか？' })
    await faq.click()
    await expect(faq).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode)
    expect(pageErrors).toEqual([])
  })
}
