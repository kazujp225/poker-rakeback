import { randomUUID } from 'node:crypto'
import { expect, test, type Locator } from '@playwright/test'
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from './e2e-helpers'

test.beforeEach(async ({ page }) => {
  await blockExternalBrowserRequests(page)
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL('**/admin/dashboard')
  await page.goto('/admin/rooms')
  await expect(page.getByRole('button', { name: /フィリピン/ }).first()).toBeVisible()
})

async function fillCountry(dialog: Locator, name: string, code: string, timezone = 'Asia/Tokyo') {
  await dialog.getByLabel('国名', { exact: false }).fill(name)
  await dialog.getByLabel('国コード (2文字)', { exact: false }).fill(code)
  await dialog.getByLabel('通貨コード (3文字)', { exact: false }).fill('JPY')
  await dialog.getByLabel('タイムゾーン', { exact: false }).fill(timezone)
}

test('@smoke 不明なタイムゾーンを保存せず、修正した値で国を追加できる', async ({ page }) => {
  const name = `QA TZ ${randomUUID().slice(0, 8)}`
  await page.setViewportSize({ width: 320, height: 950 })
  await page.getByRole('button', { name: '＋ 国を追加', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '国を追加', exact: true })
  await fillCountry(dialog, name, 'QZ', 'Asia/Not_A_Zone')
  await dialog.getByRole('button', { name: '追加', exact: true }).click()
  await expect(dialog.getByRole('status')).toHaveText('入力内容を確認してください')
  expect(await queryE2eDatabase('SELECT id FROM countries WHERE name=$1', [name])).toHaveLength(0)
  await dialog.getByLabel('タイムゾーン', { exact: false }).fill('Asia/Manila')
  await dialog.getByRole('button', { name: '追加', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible()
  expect(await queryE2eDatabase('SELECT timezone FROM countries WHERE name=$1', [name])).toEqual([{ timezone: 'Asia/Manila' }])
})

for (const kind of ['country', 'room'] as const) {
  test(`@smoke ${kind}: 保存後の一覧読込失敗で重複作成を促さず操作を復旧する`, async ({ page }) => {
    const name = `QA refresh ${kind} ${randomUUID().slice(0, 8)}`
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.getByRole('button', { name: /フィリピン/ }).first().click()
    await page.setViewportSize({ width: 320, height: 950 })
    const open = page.getByRole('button', { name: kind === 'country' ? '＋ 国を追加' : '＋ ルームを追加', exact: true })
    await open.click()
    const dialog = page.getByRole('dialog', { name: kind === 'country' ? /^国を追加$/ : /^ルームを追加/ })
    if (kind === 'country') await fillCountry(dialog, name, 'QW')
    else await dialog.getByLabel('ルーム名', { exact: false }).fill(name)
    let blocked = 0
    await page.route('**/admin/rooms', async route => {
      const request = route.request()
      if (request.method() === 'POST' && !request.postData()?.includes(name)) {
        blocked++
        await route.fulfill({ status: 503, contentType: 'text/plain', body: 'QA refresh unavailable' })
      } else await route.continue()
    })
    await dialog.getByRole('button', { name: '追加', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('alert').filter({ hasText: 'データの読み込みに失敗しました' })).toContainText('データの読み込みに失敗しました')
    expect(blocked).toBeGreaterThan(0)
    const query = kind === 'country' ? 'SELECT id FROM countries WHERE name=$1' : 'SELECT id FROM poker_rooms WHERE name=$1'
    expect(await queryE2eDatabase(query, [name])).toHaveLength(1)
    await expect(page.getByText(kind === 'country' ? '国の追加に失敗しました' : 'ルームの追加に失敗しました', { exact: true })).toHaveCount(0)
    await expect(open).toBeDisabled()
    await page.unroute('**/admin/rooms')
    await page.getByRole('button', { name: '再試行', exact: true }).click()
    await expect(open).toBeEnabled()
    await open.click()
    if (kind === 'country') await fillCountry(dialog, '未保存の確認用', 'QV')
    else await dialog.getByLabel('ルーム名', { exact: false }).fill('未保存の確認用')
    await expect(dialog.getByRole('button', { name: '追加', exact: true })).toBeEnabled()
    await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click()
    await page.unroute('**/admin/rooms')
    await page.reload()
    if (kind === 'country') await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible()
    else {
      await page.getByRole('button', { name: /フィリピン/ }).first().click()
      await expect(page.getByRole('table').getByText(name, { exact: true })).toBeVisible()
    }
    expect(await queryE2eDatabase(query, [name])).toHaveLength(1)
    expect(errors).toEqual([])
  })

  test(`@smoke ${kind}: 追加の通信失敗後に操作と保存を再試行できる`, async ({ page }, testInfo) => {
    const name = `QA ${kind} ${randomUUID().slice(0, 8)}`
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    let blocked = 0
    await page.route('**/admin/rooms', async route => {
      if (route.request().method() === 'POST' && route.request().postData()?.includes(name)) {
        blocked++
        await route.fulfill({ status: 503, contentType: 'text/plain', body: 'QA unavailable' })
      } else await route.continue()
    })
    await page.setViewportSize({ width: 320, height: 950 })
    await page.getByRole('button', { name: kind === 'country' ? '＋ 国を追加' : '＋ ルームを追加', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: kind === 'country' ? /^国を追加$/ : /^ルームを追加/ })
    if (kind === 'country') await fillCountry(dialog, name, 'QY')
    else await dialog.getByLabel('ルーム名', { exact: false }).fill(name)
    const submit = dialog.getByRole('button', { name: '追加', exact: true })
    await submit.click()
    await expect.poll(() => blocked).toBe(1)
    await expect(dialog.getByRole('alert')).toHaveText(kind === 'country' ? '国の追加に失敗しました' : 'ルームの追加に失敗しました')
    for (const width of [320,1440]) {
      await page.setViewportSize({ width, height: 950 })
      for (const button of [submit, dialog.getByRole('button', { name: 'キャンセル', exact: true })]) {
        await expect(button).toBeEnabled()
        await button.click({ trial: true })
        expect(await button.evaluate(element => { const r = element.getBoundingClientRect(); return element.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)) })).toBe(true)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
      await page.screenshot({ scale: 'css', path: testInfo.outputPath(`${kind}-error-${width}.png`) })
    }
    const query = kind === 'country' ? 'SELECT id FROM countries WHERE name=$1' : 'SELECT id FROM poker_rooms WHERE name=$1'
    expect(await queryE2eDatabase(query, [name])).toHaveLength(0)
    await page.unroute('**/admin/rooms')
    await submit.click()
    await expect(dialog).toHaveCount(0)
    if (kind === 'country') await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible()
    else await expect(page.getByRole('table').getByText(name, { exact: true })).toBeVisible()
    expect(await queryE2eDatabase(query, [name])).toHaveLength(1)
    expect(errors).toEqual([])
  })
}
