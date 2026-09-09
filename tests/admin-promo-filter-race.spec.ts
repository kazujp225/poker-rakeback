import { expect, test } from '@playwright/test'
import { E2E_IDS, e2eEmail, loginAsQaUser } from './e2e-helpers'

test('遅い承認待ちレスポンスが切替後の全件一覧を上書きしない', async ({ page }) => {
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL(/\/admin\/dashboard/, { waitUntil: 'commit' })
  let pendingStarted = 0
  let releasePending!: () => void
  const pendingGate = new Promise<void>(resolve => { releasePending = resolve })
  const record = (name: string, status: string) => ({
    id: name, playerId: name, player: { screenName: name, realNameAlpha: name },
    promotionTitle: 'QA filter race', promotionVenue: 'QA room', countryId: 'c-ph',
    visitStartDate: '2026-09-01', visitEndDate: '2026-09-30', createdAt: '2026-09-01',
    adminStatus: status,
  })
  await page.route('**/api/promo/list*', async route => {
    const pending = new URL(route.request().url()).searchParams.get('status') === 'pending'
    if (pending) { pendingStarted++; await pendingGate }
    await route.fulfill({ json: { records: [record(pending ? 'LATE PENDING ROW' : 'NEW ALL ROW', pending ? 'pending' : 'approved')], total: 1, hasMore: false } })
  })
  try {
    await page.goto('/admin/promo-applications', { waitUntil: 'domcontentloaded' })
    await expect.poll(() => pendingStarted).toBeGreaterThan(0)
    await page.getByRole('button', { name: '全件', exact: true }).click()
    await expect(page.getByText('NEW ALL ROW', { exact: true }).first()).toBeVisible()
    const pendingResponse = page.waitForResponse(response => new URL(response.url()).searchParams.get('status') === 'pending')
    releasePending()
    await (await pendingResponse).finished()
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await expect(page.getByRole('button', { name: '全件', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByText('NEW ALL ROW', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('LATE PENDING ROW', { exact: true })).toHaveCount(0)
  } finally { releasePending() }
})
