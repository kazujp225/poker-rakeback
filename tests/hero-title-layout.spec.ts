import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { E2E_IDS, e2eEmail, loginAsQaUser, blockExternalBrowserRequests, queryE2eDatabase } from './e2e-helpers'

test('@smoke プレイヤーのヒーロータイトルが画面幅で切れず操作ボタンにも隠れない', async ({ page }, testInfo) => {
  const playerId = `qa-hero-${randomUUID()}`
  await queryE2eDatabase('INSERT INTO players (id,email,"screenName","realNameAlpha","passwordHash","registrationStage","updatedAt") SELECT $1,$2,$3,$4,"passwordHash",$5,NOW() FROM players WHERE id=$6', [playerId,e2eEmail(playerId),'QA hero','QA PLAYER','tier3',E2E_IDS.player[0]])
  await blockExternalBrowserRequests(page)
  await loginAsQaUser(page, e2eEmail(playerId))
  await page.waitForURL('**/player/home')
  const hero = page.getByRole('img', { name: 'POKER BANANA リゾート', exact: true })
  await hero.evaluate((image: HTMLImageElement) => image.decode())
  for (const [width, height] of [[320,950],[320,568],[375,667],[390,844],[639,950],[639,200],[640,950],[768,1024],[844,390],[1023,950],[1024,950],[1440,950],[2560,1440]]) {
    await page.setViewportSize({ width, height })
    const metrics = await hero.evaluate(image => {
      const rect = image.getBoundingClientRect()
      const style = getComputedStyle(image)
      // Protected lettering region measured from the 2171x724 source image:
      // PLAYER PORTAL, POKER BANANA and its tagline. Update if the asset changes.
      const scale = Math.max(rect.width / 2171, rect.height / 724)
      const [x, y] = style.objectPosition.split(' ').map(parseFloat)
      const offsetX = (rect.width - 2171 * scale) * x / 100
      const offsetY = (rect.height - 724 * scale) * y / 100
      const title = { left: rect.left + offsetX + 85 * scale, right: rect.left + offsetX + 740 * scale, top: rect.top + offsetY + 130 * scale, bottom: rect.top + offsetY + 470 * scale }
      const actions = image.parentElement!.nextElementSibling!.getBoundingClientRect()
      return { contained: title.left >= rect.left && title.right <= rect.right && title.top >= rect.top && title.bottom <= rect.bottom, uncovered: title.bottom <= actions.top, overflow: document.documentElement.scrollWidth > innerWidth + 1, title, actionsTop: actions.top }
    })
    expect(metrics, `${width}x${height}`).toMatchObject({ contained: true, uncovered: true, overflow: false })
    // Record CSS pixels so wide viewports on high-DPI devices do not produce oversized artifacts.
    if ([320,844,1440,2560].includes(width)) await page.screenshot({ scale: 'css', path: testInfo.outputPath(`hero-${width}x${height}.png`) })
  }
  const heroActions = page.locator('div:has(> img[alt="POKER BANANA リゾート"]) + div')
  await page.setViewportSize({ width: 320, height: 568 })
  await heroActions.getByRole('link', { name: '予定を確認する', exact: true }).click()
  await expect(page).toHaveURL(/\/player\/availability$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/player\/home$/)
  await heroActions.getByRole('link', { name: '稼働を開始する', exact: true }).click()
  await expect(page).toHaveURL(/\/player\/session\/start$/)
})
