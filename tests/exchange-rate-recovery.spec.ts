import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test as base, type Locator, type Page } from '@playwright/test'
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from './e2e-helpers'

type Fixture = { id: string; name: string }
const test = base.extend<{ country: Fixture }>({
  country: async ({}, use) => {
    const country = { id: randomUUID(), name: 'QA FX recovery ' + randomUUID().slice(0, 8) }
    try {
      await queryE2eDatabase('INSERT INTO countries (id,code,name,timezone,"currencyCode") VALUES ($1,\'QV\',$2,\'Asia/Tokyo\',\'JPY\')', [country.id, country.name])
      await use(country)
    } finally {
      await queryE2eDatabase('DELETE FROM exchange_rates WHERE "countryId"=$1', [country.id])
      await queryE2eDatabase('DELETE FROM countries WHERE id=$1', [country.id])
    }
  },
})

test.beforeEach(async ({ page }) => {
  await blockExternalBrowserRequests(page)
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL('**/admin/dashboard')
  await page.waitForLoadState('networkidle')
})

const open = (page: Page) => page.getByRole('button', { name: '＋ 新規レート設定', exact: true })
const retry = (page: Page) => page.getByRole('button', { name: '再試行', exact: true })
const errorPanel = (page: Page) => page.getByRole('alert').filter({ hasText: 'データの読み込みに失敗しました' })
const card = (page: Page, country: Fixture) => page.getByRole('heading', { name: country.name, exact: true }).locator('..').locator('..')
const stored = (country: Fixture) => queryE2eDatabase('SELECT id,"pointsPerCurrencyUnit"::text AS rate,"effectiveFrom","effectiveTo" FROM exchange_rates WHERE "countryId"=$1 ORDER BY id', [country.id])

async function interactive(button: Locator) {
  await expect(button).toBeEnabled()
  await button.click({ trial: true })
  expect(await button.evaluate(element => {
    const rect = element.getBoundingClientRect()
    return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
  })).toBe(true)
}

for (const action of ['getExchangeRates', 'getCountries']) {
  for (const afterSave of [false, true]) {
    test('@smoke 換算レート ' + action + (afterSave ? ' 保存後' : ' 初期') + ' の取得失敗から一覧のみ再取得できる', async ({ page, country }, info) => {
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      let fail = !afterSave, blocked = 0, writes = 0
      await page.route('**/admin/exchange-rates', async route => {
        const request = route.request()
        const id = request.headers()['next-action']
        if (request.method() === 'POST' && id) {
          // Identify the dev server action, so either dependency can fail independently.
          const manifest = JSON.parse(readFileSync('.next/server/server-reference-manifest.json', 'utf8'))
          const name = manifest.node[id]?.exportedName
          if (name === 'createExchangeRate') writes++
          if (fail && name === action) {
            blocked++
            await route.fulfill({ status: 503, contentType: 'text/plain', body: 'QA read unavailable' })
            return
          }
        }
        await route.continue()
      })
      await page.goto('/admin/exchange-rates')
      if (afterSave) {
        await open(page).click()
        const dialog = page.getByRole('dialog', { name: '新しいレートを設定', exact: true })
        await dialog.getByLabel('国', { exact: false }).selectOption(country.id)
        await dialog.getByLabel('レート（1通貨 = ?pt）', { exact: false }).fill('1.25')
        fail = true
        await dialog.getByRole('button', { name: '設定（即時反映）', exact: true }).click()
        await expect(dialog).toHaveCount(0)
      }
      await expect(errorPanel(page)).toBeVisible()
      expect(blocked).toBeGreaterThan(0)
      await expect(open(page)).toBeDisabled()
      await expect(page.getByRole('table')).toHaveCount(0)
      await expect(card(page, country)).toHaveCount(0)
      await expect(page.getByText('データがありません', { exact: true })).toHaveCount(0)
      await expect(page.getByText('設定に失敗しました', { exact: true })).toHaveCount(0)
      const beforeRetry = await stored(country)
      expect(beforeRetry).toHaveLength(afterSave ? 1 : 0)
      if (afterSave) expect(beforeRetry[0].rate).toBe('1.25000000')
      expect(writes).toBe(afterSave ? 1 : 0)
      for (const [width, height] of [[320,568], [375,667], [844,390], [1440,950]]) {
        await page.setViewportSize({ width, height })
        await interactive(retry(page))
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
        await page.screenshot({ scale: 'css', path: info.outputPath('read-error-' + width + '.png') })
      }
      // A second failed read must keep the error recoverable without another save.
      const firstBlocked = blocked
      await retry(page).click()
      await expect.poll(() => blocked).toBeGreaterThan(firstBlocked)
      await expect(errorPanel(page)).toBeVisible()
      await expect(open(page)).toBeDisabled()
      await interactive(retry(page))
      fail = false
      await page.setViewportSize({ width: 320, height: 568 })
      await retry(page).click()
      await expect(errorPanel(page)).toHaveCount(0)
      await expect(open(page)).toBeEnabled()
      await expect(card(page, country).getByText(afterSave ? '1 JPY = 1.25pt' : '未設定', { exact: true })).toBeVisible()
      expect(await stored(country)).toEqual(beforeRetry)
      expect(writes).toBe(afterSave ? 1 : 0)
      await interactive(open(page))
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
      await page.screenshot({ scale: 'css', path: info.outputPath('recovered-320.png') })
      expect(errors).toEqual([])
    })
  }
}

test('@smoke 換算レートの正常な国なし状態では新規設定を停止する', async ({ page }) => {
  const archived = await queryE2eDatabase<{ id: string }>("UPDATE countries SET status='archived' WHERE status='active' RETURNING id")
  try {
    await page.goto('/admin/exchange-rates')
    await expect(page.getByText('有効な国がありません。国・ルーム管理で国を追加してください。', { exact: true })).toBeVisible()
    await expect(errorPanel(page)).toHaveCount(0)
    await expect(retry(page)).toHaveCount(0)
    await expect(open(page)).toBeDisabled()
    await expect(page.getByRole('table')).toBeVisible()
  } finally {
    await queryE2eDatabase("UPDATE countries SET status='active' WHERE id=ANY($1::text[])", [archived.map(row => row.id)])
  }
})
