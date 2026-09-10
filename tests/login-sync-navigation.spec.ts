import { expect, test, type Response } from '@playwright/test'
import { blockExternalBrowserRequests, E2E_IDS, e2eEmail, loginAsQaUser } from './e2e-helpers'

test('@smoke ログイン遷移前に旧画面の同期を中断し、新しい画面で取得し直す', async ({ page }) => {
  const errors: string[] = []
  const syncErrors: string[] = []
  let aborted = 0
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.text() === 'QA_SYNC_ABORT') aborted++
    if (message.type() === 'error' && message.text().startsWith('[mock-store]')) syncErrors.push(message.text())
  })
  await blockExternalBrowserRequests(page)
  await page.addInitScript(() => {
    const originalFetch = window.fetch
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (location.pathname === '/login' && url.startsWith('/api/player/bootstrap')) {
        init?.signal?.addEventListener('abort', () => console.log('QA_SYNC_ABORT'), { once: true })
      }
      return originalFetch(input, init)
    }
  })
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  let held = 0
  await page.route('**/api/player/bootstrap*', async route => {
    if (new URL(route.request().frame().url()).pathname === '/login') {
      held++
      await gate
    }
    await route.continue()
  })
  let authenticatedResponses = 0
  await page.route('**/api/auth/session', async route => {
    const response = await route.fetch()
    const session = await response.json()
    if (session?.user?.id === E2E_IDS.player[0]) {
      authenticatedResponses++
      // signIn refreshes the provider first; handleLogin then verifies the session.
      // Hold that verification until both old-document reads are in flight.
      if (authenticatedResponses === 2) await expect.poll(() => held).toBe(2)
    }
    await route.fulfill({ response })
  })
  const profiles: Response[] = []
  page.on('response', response => {
    if (response.url().endsWith('/api/player/bootstrap?section=profile') && response.status() === 200) profiles.push(response)
  })
  try {
    await loginAsQaUser(page, e2eEmail(E2E_IDS.player[0]))
    await page.waitForURL('**/player/home')
    await expect.poll(() => aborted).toBe(2)
    expect(held).toBe(2)
    expect(authenticatedResponses).toBeGreaterThanOrEqual(2)
    // Login and cold route compilation may exceed the generic action timeout.
    // Capture from the start, but bound this wait only after the navigation.
    await expect.poll(() => profiles.length).toBeGreaterThan(0)
    expect((await profiles[0].json()).id).toBe(E2E_IDS.player[0])
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(syncErrors).toEqual([])
    expect(errors).toEqual([])
  } finally {
    release()
  }
})
