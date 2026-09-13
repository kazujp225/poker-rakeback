import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from './e2e-helpers'

const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAGUlEQVQokWP4dUaUJMQwquHMaCj9Gq5JAwBquNsQJY7GpQAAAABJRU5ErkJggg=='

test('本人確認の全ページ・画像・承認確認・却下理由を画面から扱える', async ({ page }) => {
  test.setTimeout(120_000)
  const row = (id: string, status: string) => ({ id, status, passportImageKey: status === 'pending' ? `${id}/passport.png` : null, selfieImageKey: null, rejectReason: null, createdAt: '2026-09-01T00:00:00.000Z', player: { screenName: id, realNameAlpha: 'QA PLAYER', email: `${id}-${'long'.repeat(15)}@example.invalid`, dateOfBirth: null } })
  const rows = [row('QA completed', 'approved'), row('QA approve', 'pending'), row('QA reject', 'pending')]
  let approved = 0
  let rejectedReason: string | undefined
  let secondPage = 0
  await page.route('**/api/kyc/list*', async route => {
    const url = new URL(route.request().url())
    expect(url.searchParams.get('pageSize')).toBe('100')
    const later = url.searchParams.has('cursor')
    if (later) secondPage++
    await route.fulfill({ json: { records: later ? rows.slice(1) : rows.slice(0, 1), nextCursor: later ? null : 'after-first' } })
  })
  await page.route('**/api/kyc/image?*', route => route.fulfill({ json: { url: pixel } }))
  await page.route('**/api/kyc/approve', async route => {
    expect(route.request().postDataJSON()).toMatchObject({ kycId: 'QA approve' })
    approved++
    rows[1].status = 'approved'
    rows[1].passportImageKey = null
    await route.fulfill({ json: { success: true } })
  })
  await page.route('**/api/kyc/reject', async route => {
    const body = route.request().postDataJSON()
    expect(body.kycId).toBe('QA reject')
    rejectedReason = body.reason
    rows[2].status = 'rejected'
    Object.assign(rows[2], { rejectReason: body.reason, passportImageKey: null })
    await route.fulfill({ json: { success: true } })
  })
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL(/\/admin\/dashboard/)
  await page.goto('/admin/more')
  await page.getByRole('link', { name: /本人確認審査/ }).click()
  await expect(page).toHaveURL(/\/admin\/kyc-verifications$/)
  const approveRow = page.getByRole('row').filter({ hasText: 'QA approve' })
  await expect(approveRow).toBeVisible()
  expect(secondPage).toBeGreaterThan(0)
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    const violations = (await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze()).violations
    expect(violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) }))).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  }
  await approveRow.getByRole('button', { name: 'パスポート', exact: true }).click()
  const preview = page.getByRole('dialog')
  await expect(preview).toBeVisible()
  await expect.poll(() => preview.locator('img').evaluate(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)).toBe(true)
  await expect(preview.locator('img')).toHaveCSS('opacity', '1')
  await page.keyboard.press('Escape')
  await expect(preview).toHaveCount(0)
  await approveRow.getByRole('button', { name: '承認', exact: true }).click()
  const confirmation = page.getByRole('dialog', { name: '本人確認を承認しますか？' })
  await expect(confirmation).toContainText('QA approve')
  expect(approved).toBe(0)
  await confirmation.getByRole('button', { name: '承認する', exact: true }).evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click() })
  await expect(confirmation).toHaveCount(0)
  expect(approved).toBe(1)
  await expect(approveRow).toHaveCount(0)
  await page.getByRole('row').filter({ hasText: 'QA reject' }).getByRole('button', { name: '却下', exact: true }).click()
  const rejection = page.getByRole('dialog', { name: '本人確認を却下しますか？' })
  await rejection.getByLabel('却下理由（任意）').fill('QA: 再提出してください')
  await rejection.getByRole('button', { name: '却下する', exact: true }).click()
  await expect(rejection).toHaveCount(0)
  expect(rejectedReason).toBe('QA: 再提出してください')
  await page.getByRole('group', { name: '本人確認の状態で絞り込み' }).getByRole('button', { name: '却下', exact: true }).click()
  await expect(page.getByRole('row').filter({ hasText: 'QA reject' })).toContainText('QA: 再提出してください')
})

test('本人確認一覧の取得失敗を表示し再試行できる', async ({ page }) => {
  let fail = true
  await page.route('**/api/kyc/list*', route => route.fulfill(fail ? { status: 503, json: { error: 'temporary failure' } } : { json: { records: [], nextCursor: null } }))
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL(/\/admin\/dashboard/)
  await page.goto('/admin/kyc-verifications')
  await expect(page.getByRole('alert').filter({ hasText: '本人確認申請の読み込みに失敗しました。' })).toBeVisible()
  const violations = (await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze()).violations
  expect(violations.map(v => v.id)).toEqual([])
  fail = false
  await page.getByRole('button', { name: '再試行', exact: true }).click()
  await expect(page.getByText('該当する本人確認申請がありません')).toBeVisible()
  await expect(page.getByText('本人確認申請の読み込みに失敗しました。')).toHaveCount(0)
})

test('本人確認のDB審査更新・二重審査拒否・権限・本人への反映', async ({ page }) => {
  // Storage deletion is covered separately; these isolated rows deliberately have no stored image.
  await queryE2eDatabase('UPDATE kyc_verifications SET status = $1, "passportImageKey" = NULL, "selfieImageKey" = NULL WHERE id = ANY($2::text[])', ['pending', [E2E_IDS.kycVerification[1], E2E_IDS.kycVerification[2]]])
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL(/\/admin\/dashboard/)
  const approve = await page.request.post('/api/kyc/approve', { data: { kycId: E2E_IDS.kycVerification[2] } })
  expect(approve.status()).toBe(200)
  const reject = await page.request.post('/api/kyc/reject', { data: { kycId: E2E_IDS.kycVerification[1], reason: 'QA review reason' } })
  expect(reject.status()).toBe(200)
  expect((await page.request.post('/api/kyc/approve', { data: { kycId: E2E_IDS.kycVerification[1] } })).status()).toBe(409)
  const records = await queryE2eDatabase('SELECT id, status, "rejectReason", "reviewedByAdminId" FROM kyc_verifications WHERE id = ANY($1::text[])', [[E2E_IDS.kycVerification[1], E2E_IDS.kycVerification[2]]])
  expect(records.find(row => row.id === E2E_IDS.kycVerification[2])).toMatchObject({ status: 'approved', reviewedByAdminId: E2E_IDS.admin[0] })
  expect(records.find(row => row.id === E2E_IDS.kycVerification[1])).toMatchObject({ status: 'rejected', rejectReason: 'QA review reason' })
  await loginAsQaUser(page, e2eEmail(E2E_IDS.player[3]))
  await page.waitForURL(/\/player\/home/)
  expect((await (await page.request.get('/api/kyc/me')).json()).kyc.status).toBe('approved')
  await page.goto('/player/profile/registration')
  await expect(page.getByText('本人確認が完了しています。', { exact: false })).toBeVisible()
  expect((await page.request.get('/api/kyc/image?key=qa-test.png')).status()).toBe(403)
  expect((await page.request.get('/api/kyc/list')).status()).toBe(403)
  expect((await page.request.post('/api/kyc/approve', { data: { kycId: E2E_IDS.kycVerification[1] } })).status()).toBe(403)
})

test('本人確認の審査確定後に画像削除だけを再試行できる', async ({ page }) => {
  const record = { id: 'QA cleanup', status: 'pending', passportImageKey: 'qa/passport.png' as string | null, selfieImageKey: null, rejectReason: null, createdAt: '2026-09-01T00:00:00.000Z', player: { screenName: 'QA cleanup', realNameAlpha: 'QA PLAYER', email: 'cleanup@example.invalid', dateOfBirth: null } }
  let attempts = 0
  await page.route('**/api/kyc/list*', route => route.fulfill({ json: { records: [record], nextCursor: null } }))
  await page.route('**/api/kyc/approve', async route => {
    expect(route.request().postDataJSON()).toMatchObject({ kycId: record.id })
    attempts++
    record.status = 'approved'
    if (attempts === 1) {
      await route.fulfill({ status: 503, json: { error: '審査結果は保存済みですが、画像削除を再試行してください', reviewCommitted: true } })
    } else {
      record.passportImageKey = null
      await route.fulfill({ json: { success: true } })
    }
  })
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL(/\/admin\/dashboard/)
  await page.goto('/admin/kyc-verifications')
  const row = page.getByRole('row').filter({ hasText: 'QA cleanup' })
  await row.getByRole('button', { name: '承認', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '承認する', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(row).toContainText('承認済')
  await row.getByRole('button', { name: '画像削除を再試行', exact: true }).click()
  await expect(row.getByRole('button', { name: '画像削除を再試行', exact: true })).toHaveCount(0)
  await expect(row).toContainText('書類は保存されていません')
  expect(attempts).toBe(2)
})

test('@smoke 本人確認画像のタイムアウト後にボタンが復旧し再取得できる', async ({ page }, testInfo) => {
  const record = { id: 'QA image timeout', status: 'pending', passportImageKey: 'qa/timeout-passport.png', selfieImageKey: null, rejectReason: null, createdAt: '2026-09-01T00:00:00.000Z', player: { screenName: 'QA image timeout', realNameAlpha: 'QA PLAYER', email: 'timeout@example.invalid', dateOfBirth: null } }
  let attempts = 0
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await blockExternalBrowserRequests(page)
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }))
  await page.route('**/api/kyc/list*', route => route.fulfill({ json: { records: [record], nextCursor: null } }))
  await page.route('**/api/kyc/image?*', async route => {
    expect(new URL(route.request().url()).searchParams.get('key')).toBe(record.passportImageKey)
    attempts++
    if (attempts === 1) {
      await gate
      return route.fulfill({ status: 504, json: { error: '時間内に処理できませんでした' } })
    }
    return route.fulfill({ json: { url: pixel } })
  })
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL('**/admin/dashboard')
  await page.waitForLoadState('networkidle')
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/admin/kyc-verifications')
  const row = page.getByRole('row').filter({ hasText: record.player.screenName })
  const button = row.getByRole('button', { name: 'パスポート', exact: true })
  await button.click()
  try {
    await expect(row.getByRole('button', { name: '読込中...', exact: true })).toBeDisabled()
  } finally { release() }
  await expect(page.getByRole('alert').filter({ hasText: '時間内に処理できませんでした' })).toBeVisible()
  await expect(button).toBeEnabled()
  await button.click({ trial: true })
  await expect.poll(() => button.evaluate(element => {
    const r = element.getBoundingClientRect()
    return r.left >= 0 && r.right <= innerWidth && element.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  })).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('kyc-image-timeout.png') })
  await button.click()
  const preview = page.getByRole('dialog')
  await expect(preview).toBeVisible()
  await expect.poll(() => preview.locator('img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('kyc-image-recovered.png') })
  await page.keyboard.press('Escape')
  await expect(preview).toHaveCount(0)
  expect(attempts).toBe(2)
  expect(errors).toEqual([])
})
