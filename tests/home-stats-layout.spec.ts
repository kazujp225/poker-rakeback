import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from './e2e-helpers'

for (const balance of [5_000, 2_147_483_647]) {
  test(`@smoke ホームの残高${balance}と予定・稼働回数が狭い画面でも読める`, async ({ page }, testInfo) => {
    const playerId = `qa-home-stats-${randomUUID()}`
    await queryE2eDatabase('INSERT INTO players (id,email,"screenName","realNameAlpha","passwordHash","registrationStage","updatedAt") SELECT $1,$2,$3,$4,"passwordHash",$5,NOW() FROM players WHERE id=$6', [playerId,e2eEmail(playerId),'QA home stats','QA PLAYER','tier3',E2E_IDS.player[0]])
    await queryE2eDatabase('INSERT INTO point_ledger_entries (id,"playerId","entryType","pointsDelta","balanceAfter",status,"effectiveAt","expiresAt","updatedAt") VALUES ($1,$2,$3,$4,$4,$5,NOW(),NOW()+INTERVAL \'1 day\',NOW())', [randomUUID(),playerId,'grant',balance,'applied'])
    const nextDate = `${new Date().getUTCFullYear() + 1}-12-31`
    await queryE2eDatabase('INSERT INTO player_availabilities (id,"playerId","countryId","startDate","endDate","timeSlots","updatedAt") SELECT $1,$2,"countryId",$3,$3,ARRAY[\'morning\'],NOW() FROM poker_rooms WHERE id=$4', [randomUUID(),playerId,nextDate,'qa-e2e-room'])
    await queryE2eDatabase('INSERT INTO sessions (id,"playerId","roomId",status,"startedAt","endedAt","totalPlayMinutes","totalBreakMinutes","updatedAt") SELECT $1 || n::text,$1,$2,\'completed\',date_trunc(\'month\',NOW() AT TIME ZONE \'UTC\'),date_trunc(\'month\',NOW() AT TIME ZONE \'UTC\')+INTERVAL \'1 minute\',1,0,NOW() FROM generate_series(1,12) AS n', [playerId,'qa-e2e-room'])
    await blockExternalBrowserRequests(page)
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }))
    const errors: string[] = []
    await loginAsQaUser(page, e2eEmail(playerId))
    await page.waitForURL('**/player/home')
    await expect(page.locator('a[href="/player/points"] p').nth(1)).toHaveText(balance.toLocaleString('en-US'))
    page.on('pageerror', error => errors.push(error.message))

    for (const locale of ['ja','en']) {
      await page.evaluate(value => localStorage.setItem('locale',value),locale)
      await page.reload()
      await expect(page.locator('html')).toHaveAttribute('lang',locale)
      const points = page.getByRole('link',{name: locale === 'ja' ? /保有ポイント/ : /^Points /})
      const schedule = page.getByRole('link',{name: locale === 'ja' ? /次回予定/ : /^Next Schedule /})
      const sessions = page.getByRole('link',{name: locale === 'ja' ? /今月の稼働/ : /^This Month /})
      await expect(points.locator('p').nth(1)).toHaveText(balance.toLocaleString('en-US'))
      await expect(schedule.locator('p').nth(1)).toContainText('12.31')
      await expect(sessions.locator('p').nth(1)).toContainText('12')
      for (const width of [320,375,639,640,768,1024,1440]) {
        await page.setViewportSize({width,height:950})
        for (const card of [points,schedule,sessions]) {
          // The numeric text itself must occupy one line, remain inside its card,
          // and be fully visible, even if adjacent labels or units wrap.
          const value = card.locator('p').nth(1)
          const metrics = await value.evaluate(element => {
            const range = document.createRange()
            range.selectNodeContents(element.firstChild!)
            const rects = [...range.getClientRects()].filter(rect => rect.width > 0)
            const card = element.closest('a')!.getBoundingClientRect()
            const style = getComputedStyle(element)
            return {
              lines: new Set(rects.map(rect => Math.round(rect.top))).size,
              fits: rects.every(rect => rect.left >= card.left && rect.right <= card.right && rect.left >= 0 && rect.right <= innerWidth),
              clipped: element.scrollWidth > element.clientWidth + 1,
              fontSize: parseFloat(style.fontSize),
            }
          })
          expect(metrics, `${locale} ${width}px ${await card.textContent()}`).toMatchObject({lines:1,fits:true,clipped:false})
          expect(metrics.fontSize).toBeGreaterThanOrEqual(26)
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
        if (width === 320 || width === 1440) await page.screenshot({path:testInfo.outputPath(`home-stats-${balance}-${locale}-${width}.png`),fullPage:true})
      }
      await page.setViewportSize({width:320,height:950})
      for (const [card,path] of [[schedule,'/player/availability'],[sessions,'/player/session'],[points,'/player/points']] as const) {
        await card.scrollIntoViewIfNeeded()
        await expect.poll(() => card.evaluate(element => {
          const rect = element.getBoundingClientRect()
          return element.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))
        })).toBe(true)
        await card.click()
        await expect(page).toHaveURL(new RegExp(`${path}$`))
        // Wait for this destination's data, not unrelated background traffic.
        if (path === '/player/availability') {
          await expect(page.getByRole('heading', { level: 1, name: locale === 'ja' ? '訪問予定' : 'Availability.' })).toBeVisible()
          await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
        }
        if (path === '/player/session') {
          await expect(page.locator('p').filter({ hasText: /^QA E2E Room$/ })).toHaveCount(12)
          await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
        }
        if (path === '/player/points') {
          const total = page.getByText(/^(TOTAL BALANCE|合計残高)$/i).first().locator('..').locator('p').nth(1)
          await expect(total).toContainText(balance.toLocaleString('en-US'))
          for (const width of [320,375,639,640,768,1024,1440]) {
            await page.setViewportSize({width,height:950})
            const amounts = page.locator('p.tabular-nums').filter({hasText:/^[\d,]+\s*pt$/})
            await expect(amounts).toHaveCount(3)
            for (const value of await amounts.all()) {
              const metrics = await value.evaluate(element => {
                const range = document.createRange()
                range.selectNodeContents(element.firstChild!)
                const rects = [...range.getClientRects()].filter(rect => rect.width>0)
                const box = element.getBoundingClientRect()
                return {
                  lines: new Set(rects.map(rect => Math.round(rect.top))).size,
                  fits: rects.every(rect => rect.left>=box.left && rect.right<=box.right && rect.left>=0 && rect.right<=innerWidth),
                  clipped: element.scrollWidth>element.clientWidth+1,
                }
              })
              expect(metrics,`ポイント画面 ${locale} ${width}px ${await value.textContent()}`).toEqual({lines:1,fits:true,clipped:false})
            }
            if (width === 320 || width === 1440) await page.screenshot({path:testInfo.outputPath(`points-balance-${balance}-${locale}-${width}.png`),fullPage:true})
          }

        }
        await page.locator('nav a[href="/player/home"]:visible').click()
        await expect(page).toHaveURL(/\/player\/home$/)
        await expect(points.locator('p').nth(1)).toHaveText(balance.toLocaleString('en-US'))
      }
    }
    expect(errors).toEqual([])
  })
}
