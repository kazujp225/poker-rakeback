import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from './e2e-helpers'

for (const role of ['admin', 'shop', 'player'] as const) {
  test(`@smoke ${role}: 通知中も下部メニューが隠れず操作できる`, async ({ page }, testInfo) => {
    await blockExternalBrowserRequests(page)
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }))
    let userId = role === 'admin' ? E2E_IDS.admin[0] : E2E_IDS.shopStaff[0]
    if (role === 'player') {
      userId = `qa-toast-${randomUUID()}`
      const sessionId = randomUUID()
      const startedAt = new Date(Date.now() - 60 * 60_000).toISOString()
      await queryE2eDatabase('INSERT INTO players (id,email,"screenName","realNameAlpha","passwordHash","registrationStage","updatedAt") SELECT $1,$2,$3,$4,"passwordHash",$5,NOW() FROM players WHERE id=$6',[userId,e2eEmail(userId),'QA toast player','QA PLAYER','tier3',E2E_IDS.player[0]])
      await queryE2eDatabase('INSERT INTO sessions (id,"playerId","roomId",status,"startedAt","updatedAt") VALUES ($1,$2,$3,$4,$5,NOW())',[sessionId,userId,'qa-e2e-room','on_break',startedAt])
      for (const [event, time] of [['start', startedAt], ['break', new Date(Date.now() - 30 * 60_000).toISOString()]]) {
        await queryE2eDatabase('INSERT INTO session_events (id,"sessionId","eventType","occurredAt","performedByActorType","performedByActorId") VALUES ($1,$2,$3,$4,$5,$6)',[randomUUID(),sessionId,event,time,'player',userId])
      }
    }
    await loginAsQaUser(page, e2eEmail(userId))
    await page.waitForURL(role === 'player' ? '**/player/home' : `**/${role}/dashboard`)
    await page.waitForLoadState('networkidle')
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    if (role === 'player') await expect(page.getByRole('link', { name: /休憩中.*稼働画面を開く/ })).toBeVisible()
    const notices = page.getByRole('region', { name: '通知', exact: true })
    const assertPlacement = async () => {
      await expect(notices).toBeVisible()
      await expect.poll(() => notices.evaluate(element => {
        const toast = element.getBoundingClientRect()
        const bars = [...document.querySelectorAll('nav, [data-app-bottom-bar]')].map(bar => bar.getBoundingClientRect()).filter(rect => rect.width > 0 && rect.height > 0 && rect.bottom >= innerHeight - 1 && rect.top >= innerHeight / 2)
        const top = bars.length ? Math.min(...bars.map(rect => rect.top)) : innerHeight
        return toast.bottom <= top - 8 && toast.left >= 0 && toast.right <= innerWidth
      })).toBe(true)
    }
    for (const width of [1440, 768, 375, 320]) {
      await page.setViewportSize({ width, height: 812 })
      // 既定の4秒で自動的に閉じると、この後のリサイズ検証の途中で通知領域ごと
      // アンマウントされてしまう。テスト中は消えない通知を出す。
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('toast', { detail: { text: '時間内に処理できませんでした', tone: 'danger', durationMs: 600_000 } })))
      await assertPlacement()
      await page.screenshot({ path: testInfo.outputPath(`toast-${role}-${width}.png`) })
    }
    // Keep the same notification mounted while the viewport and bar height change.
    await page.setViewportSize({ width: 1440, height: 812 })
    await assertPlacement()
    await page.setViewportSize({ width: 320, height: 812 })
    await assertPlacement()
    if (role === 'player') {
      const bar = page.locator('[data-app-bottom-bar]')
      const before = (await bar.boundingBox())!.height
      await page.evaluate(() => { document.documentElement.style.fontSize = '20px' })
      await expect.poll(async () => (await bar.boundingBox())!.height).toBeGreaterThan(before)
      await assertPlacement()
      await page.evaluate(() => { document.documentElement.style.removeProperty('font-size') })
      await assertPlacement()
    }
    const target = role === 'player' ? '/player/points' : `/${role}/more`
    const link = page.locator(`nav a[href="${target}"]:visible`).last()
    await expect(page.getByRole('region', { name: '通知', exact: true })).toBeVisible()
    await expect.poll(() => link.evaluate(element => {
      const rect = element.getBoundingClientRect()
      return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
    })).toBe(true)
    await link.click()
    await expect(page).toHaveURL(new RegExp(`${target}$`))
    expect(errors).toEqual([])
  })
}

test('@smoke shop: 通知の後に表示された下部メニューにも位置を合わせる', async ({ page }, testInfo) => {
  await page.clock.install()
  await blockExternalBrowserRequests(page)
  await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }))
  let held = 0
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route('**/shop/dashboard', async route => {
    if (route.request().method() === 'POST' && route.request().headers()['next-action']) {
      held++
      await gate
    }
    await route.continue()
  })
  try {
    await loginAsQaUser(page, e2eEmail(E2E_IDS.shopStaff[0]))
    await page.waitForURL('**/shop/dashboard')
    await expect.poll(() => held).toBeGreaterThan(0)
    await expect(page.locator('[data-app-bottom-bar]')).toHaveCount(0)
    // Freeze expiry only after login; the notification must survive the delayed frame.
    await page.clock.pauseAt(new Date(Date.now() + 1000))
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('toast', { detail: { text: '遅れて表示されるメニューの確認', tone: 'danger' } })))
    const notices = page.getByRole('region', { name: '通知', exact: true })
    await expect(notices).toBeVisible()
    release()
    await expect(page.locator('[data-app-bottom-bar]')).toBeVisible()
    await expect.poll(() => notices.evaluate(element => {
      const bar = document.querySelector('[data-app-bottom-bar]')!.getBoundingClientRect()
      return element.getBoundingClientRect().bottom <= bar.top - 8
    })).toBe(true)
    await page.screenshot({ path: testInfo.outputPath('toast-late-navigation.png') })
    const link = page.locator('nav a[href="/shop/more"]:visible')
    await link.click()
    await expect(page).toHaveURL(/\/shop\/more$/)
    await expect(notices).toBeVisible()
    await page.clock.runFor(4000)
    await expect(notices).toHaveCount(0)
    expect(errors).toEqual([])
  } finally { release() }
})
