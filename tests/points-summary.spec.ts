import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from './e2e-helpers'

test('@smoke ポイント画面の総残高・内訳・有効期限が実台帳の残額と一致する', async ({page},testInfo) => {
  const playerId = `qa-summary-${randomUUID()}`
  await queryE2eDatabase('INSERT INTO players (id,email,"screenName","realNameAlpha","passwordHash","registrationStage","updatedAt") SELECT $1,$2,$3,$4,"passwordHash",$5,NOW() FROM players WHERE id=$6',[playerId,e2eEmail(playerId),'QA summary','QA PLAYER','tier3',E2E_IDS.player[0]])
  const now = Date.now()
  const later = new Date(now+30*86400_000)
  for (const [index,type,points,balanceAfter,expiry] of [
    [0,'adjust',-100,-100,null],
    [1,'grant',100,0,new Date(now+86400_000).toISOString()],
    [2,'purchase',-100,-100,null],
    [3,'point2_activate',150,50,later.toISOString()],
  ] as const) {
    await queryE2eDatabase('INSERT INTO point_ledger_entries (id,"playerId","entryType","pointsDelta","balanceAfter",status,"effectiveAt","expiresAt","updatedAt") VALUES ($1,$2,$3,$4,$5,\'applied\',$6,$7,NOW())',[randomUUID(),playerId,type,points,balanceAfter,new Date(now-4000+index*1000).toISOString(),expiry])
  }
  await blockExternalBrowserRequests(page)
  await page.route('https://fonts.googleapis.com/**',route=>route.fulfill({contentType:'text/css',body:''}))
  const errors: string[] = []
  await loginAsQaUser(page,e2eEmail(playerId))
  await page.waitForURL('**/player/home')
  await page.waitForLoadState('networkidle')
  page.on('pageerror',error=>errors.push(error.message))
  await page.goto('/player/points')
  const total = page.getByText(/^(TOTAL BALANCE|合計残高)$/i).first().locator('..')
  const normal = page.getByText('通常',{exact:true}).locator('..')
  const promo = page.getByText('特典',{exact:true}).locator('..')
  const expiry = new Date(later.getTime()+9*3600_000).toISOString().slice(0,16).replaceAll('-','/').replace('T',' ')
  await expect(total.getByText('50pt',{exact:true})).toBeVisible()
  await expect(normal.locator('p.tabular-nums')).toHaveText('0pt')
  await expect(promo.locator('p.tabular-nums')).toHaveText('50pt')
  await expect(total.getByText(`有効期限: ${expiry}`,{exact:true})).toBeVisible()
  for (const width of [320,375,768,1440]) {
    await page.setViewportSize({width,height:950})
    for (const card of [total,normal,promo]) {
      expect(await card.evaluate(element=>{
        const rect=element.getBoundingClientRect()
        return rect.left>=0 && rect.right<=innerWidth && element.scrollWidth<=element.clientWidth+1
      })).toBe(true)
    }
    await page.screenshot({path:testInfo.outputPath(`points-summary-${width}.png`),fullPage:true})
  }
  expect(errors).toEqual([])
})
