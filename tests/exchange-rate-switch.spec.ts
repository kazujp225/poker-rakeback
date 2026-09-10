import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from './e2e-helpers'

test('@smoke 換算レートを更新し、通信失敗後も同じ画面から再試行できる', async ({ page }, testInfo) => {
  const countryId = `qa-fx-${randomUUID()}`
  const countryName = `QA FX ${randomUUID()}`
  await queryE2eDatabase('INSERT INTO countries (id,code,name,timezone,"currencyCode",status) VALUES ($1,\'QX\',$2,\'Asia/Tokyo\',\'JPY\',\'active\')', [countryId, countryName])
  await queryE2eDatabase('INSERT INTO exchange_rates (id,"countryId","currencyCode","pointsPerCurrencyUnit","effectiveFrom","createdByAdminId") VALUES ($1,$2,\'JPY\',1,NOW()-INTERVAL \'1 day\',$3)', [randomUUID(),countryId,E2E_IDS.admin[0]])
  await blockExternalBrowserRequests(page)
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL('**/admin/dashboard')
  await page.goto('/admin/exchange-rates')
  const open = page.getByRole('button', { name: '＋ 新規レート設定', exact: true })
  await expect(open).toBeEnabled()
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const currentCard = page.getByRole('heading', { name: countryName, exact: true }).locator('..').locator('..')

  const setRate = async (value: string) => {
    await open.click()
    const dialog = page.getByRole('dialog', { name: '新しいレートを設定', exact: true })
    await dialog.getByLabel('国', { exact: false }).selectOption(countryId)
    await dialog.getByLabel('レート（1通貨 = ?pt）', { exact: false }).fill(value)
    return dialog
  }
  for (const [width, value] of [[320, '1.5'], [1440, '2.5']] as const) {
    await page.setViewportSize({ width, height: 950 })
    const dialog = await setRate(value)
    const submit = dialog.getByRole('button', { name: '設定（即時反映）', exact: true })
    await submit.click()
    await expect(dialog).toHaveCount(0)
    await expect(open).toBeEnabled()
    await expect(currentCard.getByText(`1 JPY = ${value}pt`, { exact: true })).toBeVisible()
    const rows = await queryE2eDatabase<{ rate: string; start: Date; end: Date | null }>('SELECT "pointsPerCurrencyUnit"::text AS rate,"effectiveFrom" AS start,"effectiveTo" AS end FROM exchange_rates WHERE "countryId"=$1 ORDER BY "effectiveFrom", "effectiveTo" NULLS LAST', [countryId])
    expect(Number(rows.at(-1)!.rate)).toBe(Number(value))
    expect(rows).toHaveLength(width === 320 ? 2 : 3)
    expect(rows.filter(row => row.end === null)).toHaveLength(1)
    for (let i = 1; i < rows.length; i++) expect(rows[i-1].end).toEqual(rows[i].start)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    await page.screenshot({ scale: 'css', path: testInfo.outputPath(`rate-${width}.png`) })
  }

  await page.setViewportSize({ width: 320, height: 950 })
  let blocked = 0
  await page.route('**/admin/exchange-rates', async route => {
    const request = route.request()
    if (request.method() === 'POST' && request.postData()?.includes('"pointsPerCurrencyUnit":3.5')) {
      blocked++
      await route.fulfill({ status: 503, contentType: 'text/plain', body: 'QA unavailable' })
    } else await route.continue()
  })
  const dialog = await setRate('3.5')
  const submit = dialog.getByRole('button', { name: '設定（即時反映）', exact: true })
  await submit.click()
  await expect.poll(() => blocked).toBe(1)
  await expect(dialog.getByRole('alert')).toHaveText('設定に失敗しました')
  await expect(submit).toBeEnabled()
  expect(await queryE2eDatabase('SELECT id FROM exchange_rates WHERE "countryId"=$1', [countryId])).toHaveLength(3)
  expect(await submit.evaluate(button => { const r = button.getBoundingClientRect(); return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)) })).toBe(true)
  await page.unroute('**/admin/exchange-rates')
  await submit.click()
  await expect(dialog).toHaveCount(0)
  await expect(open).toBeEnabled()
  await expect(currentCard.getByText('1 JPY = 3.5pt', { exact: true })).toBeVisible()
  const current = await queryE2eDatabase<{ rate: string }>('SELECT "pointsPerCurrencyUnit"::text AS rate FROM exchange_rates WHERE "countryId"=$1 AND "effectiveTo" IS NULL', [countryId])
  expect(current).toEqual([{ rate: '3.50000000' }])
  expect(errors).toEqual([])
})
