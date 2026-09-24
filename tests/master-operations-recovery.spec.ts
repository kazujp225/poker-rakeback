import { randomUUID } from 'node:crypto'
import { expect, test as base, type Locator, type Page } from '@playwright/test'
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from './e2e-helpers'

type Fixture = { countryId: string; roomId: string; name: string }
type Operation = 'image' | 'room' | 'country'
const initialImage = '/promo/casino-metro-card.png'
const readError = 'データの読み込みに失敗しました'
const messages = { image: '画像の保存に失敗しました', room: 'ルームのアーカイブに失敗しました', country: '国のアーカイブに失敗しました' }
const test = base.extend<{ masterFixture: Fixture }>({
  masterFixture: async ({}, use) => {
    const fixture = { countryId: randomUUID(), roomId: randomUUID(), name: 'QA Ops ' + randomUUID().slice(0, 8) }
    try {
      await queryE2eDatabase('INSERT INTO countries (id,code,name,timezone,"currencyCode") VALUES ($1,$2,$3,$4,$5)', [fixture.countryId, 'QO', fixture.name, 'Asia/Tokyo', 'JPY'])
      await queryE2eDatabase('INSERT INTO poker_rooms (id,"countryId",name,"imageUrl","updatedAt") VALUES ($1,$2,$3,$4,now())', [fixture.roomId, fixture.countryId, fixture.name, initialImage])
      await use(fixture)
    } finally {
      await queryE2eDatabase('DELETE FROM poker_rooms WHERE id=$1', [fixture.roomId])
      await queryE2eDatabase('DELETE FROM countries WHERE id=$1', [fixture.countryId])
    }
  },
})

test.beforeEach(async ({ page }) => {
  await blockExternalBrowserRequests(page)
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL('**/admin/dashboard')
  // A forced goto should not interrupt the preceding page's authentication reads.
  await page.waitForLoadState('networkidle')
})

const addCountry = (page: Page) => page.getByRole('button', { name: '＋ 国を追加', exact: true })
const addRoom = (page: Page) => page.getByRole('button', { name: '＋ ルームを追加', exact: true })
const errorPanel = (page: Page) => page.getByRole('alert').filter({ hasText: readError })
const countryTab = (page: Page, fixture: Fixture) => page.getByRole('button', { name: new RegExp(fixture.name) })
const roomRow = (page: Page, fixture: Fixture) => page.getByRole('row').filter({ has: page.getByText(fixture.name, { exact: true }) })

async function state(fixture: Fixture) {
  return queryE2eDatabase('SELECT c.status AS "countryStatus",r.status AS "roomStatus",r."imageUrl" FROM countries c JOIN poker_rooms r ON r."countryId"=c.id WHERE c.id=$1 AND r.id=$2', [fixture.countryId, fixture.roomId])
}
function expectedState(operation?: Operation) {
  return [{ countryStatus: operation === 'country' ? 'archived' : 'active', roomStatus: operation === 'room' ? 'archived' : 'active', imageUrl: operation === 'image' ? null : initialImage }]
}
async function interactive(button: Locator) {
  await expect(button).toBeEnabled()
  await button.click({ trial: true })
  expect(await button.evaluate(element => {
    const rect = element.getBoundingClientRect()
    return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
  })).toBe(true)
}
async function openOperation(page: Page, fixture: Fixture, operation: Operation) {
  await page.goto('/admin/rooms')
  // 一覧は画面表示後にサーバーアクションで読み込む。CIでは10秒の操作待ちを超えることがあるため、
  // 他のテストと同じく読み込み完了（国追加ボタンが押せる状態）を expect の待ち時間で確かめてから押す。
  await expect(addCountry(page)).toBeEnabled()
  await countryTab(page, fixture).click()
  if (operation === 'country') await countryTab(page, fixture).locator('..').getByTitle('国をアーカイブ').click()
  else await roomRow(page, fixture).getByRole('button', { name: operation === 'image' ? '画像' : '無効化', exact: true }).click()
  const dialog = page.getByRole('dialog')
  if (operation === 'image') await dialog.getByRole('button', { name: '画像を削除', exact: true }).click()
  return dialog
}
async function verifySavedUi(page: Page, fixture: Fixture, operation: Operation) {
  await expect(addCountry(page)).toBeEnabled()
  if (operation === 'country') await expect(countryTab(page, fixture)).toHaveCount(0)
  else {
    await countryTab(page, fixture).click()
    if (operation === 'room') await expect(roomRow(page, fixture)).toHaveCount(0)
    else {
      await roomRow(page, fixture).getByRole('button', { name: '画像', exact: true }).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByRole('button', { name: '画像を削除', exact: true })).toHaveCount(0)
      await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click()
    }
  }
}

for (const failedRead of [1, 2]) {
  test('@smoke 一覧取得の片側失敗 ' + failedRead + ' を空データと区別し再試行できる', async ({ page, masterFixture }, testInfo) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    let reads = 0, blocked = 0
    await page.route('**/admin/rooms', async route => {
      if (route.request().method() === 'POST' && ++reads === failedRead) {
        blocked++
        await route.fulfill({ status: 503, contentType: 'text/plain', body: 'QA unavailable' })
      } else await route.continue()
    })
    await page.goto('/admin/rooms')
    await expect.poll(() => blocked).toBe(1)
    await expect(errorPanel(page)).toBeVisible()
    await expect(page.getByRole('table')).toHaveCount(0)
    await expect(addCountry(page)).toBeDisabled()
    await expect(addRoom(page)).toBeDisabled()
    for (const [width, height] of [[320,568], [1440,950]]) {
      await page.setViewportSize({ width, height })
      await interactive(page.getByRole('button', { name: '再試行', exact: true }))
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
      await page.screenshot({ scale: 'css', path: testInfo.outputPath('read-error-' + width + '.png') })
    }
    await page.unroute('**/admin/rooms')
    await page.getByRole('button', { name: '再試行', exact: true }).click()
    await expect(addCountry(page)).toBeEnabled()
    await countryTab(page, masterFixture).click()
    await expect(roomRow(page, masterFixture)).toBeVisible()
    expect(await state(masterFixture)).toEqual(expectedState())
    expect(errors).toEqual([])
  })
}

for (const operation of ['image', 'room', 'country'] as const) {
  test('@smoke ' + operation + 'の通信失敗は未保存を保ち操作を復旧して再試行できる', async ({ page, masterFixture }, testInfo) => {
    const dialog = await openOperation(page, masterFixture, operation)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    let blocked = 0
    await page.route('**/admin/rooms', async route => {
      if (route.request().method() === 'POST') {
        blocked++
        await route.fulfill({ status: 503, contentType: 'text/plain', body: 'QA unavailable' })
      } else await route.continue()
    })
    const submit = dialog.getByRole('button', { name: operation === 'image' ? '保存' : 'アーカイブ', exact: true })
    await submit.click()
    await expect.poll(() => blocked).toBe(1)
    await expect(dialog.getByRole('alert')).toHaveText(messages[operation])
    expect(await state(masterFixture)).toEqual(expectedState())
    for (const [width, height] of [[320,568], [1440,950]]) {
      await page.setViewportSize({ width, height })
      await interactive(submit)
      await interactive(dialog.getByRole('button', { name: 'キャンセル', exact: true }))
      await interactive(dialog.getByRole('button', { name: '閉じる', exact: true }))
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
      await page.screenshot({ scale: 'css', path: testInfo.outputPath(operation + '-error-' + width + '.png') })
    }
    await page.unroute('**/admin/rooms')
    await submit.click()
    await expect(dialog).toHaveCount(0)
    await verifySavedUi(page, masterFixture, operation)
    expect(await state(masterFixture)).toEqual(expectedState(operation))
    expect(errors).toEqual([])
  })

  test('@smoke ' + operation + 'の保存後の一覧失敗は古い操作を止めて再取得できる', async ({ page, masterFixture }) => {
    const dialog = await openOperation(page, masterFixture, operation)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    const mutationId = operation === 'country' ? masterFixture.countryId : masterFixture.roomId
    let blocked = 0
    await page.route('**/admin/rooms', async route => {
      if (route.request().method() === 'POST' && !route.request().postData()?.includes(mutationId)) {
        blocked++
        await route.fulfill({ status: 503, contentType: 'text/plain', body: 'QA reload unavailable' })
      } else await route.continue()
    })
    await dialog.getByRole('button', { name: operation === 'image' ? '保存' : 'アーカイブ', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(errorPanel(page)).toBeVisible()
    expect(blocked).toBeGreaterThan(0)
    expect(await state(masterFixture)).toEqual(expectedState(operation))
    await expect(page.getByText(messages[operation], { exact: true })).toHaveCount(0)
    await expect(page.getByRole('table')).toHaveCount(0)
    await expect(addCountry(page)).toBeDisabled()
    await expect(addRoom(page)).toBeDisabled()
    await page.setViewportSize({ width: 320, height: 568 })
    await interactive(page.getByRole('button', { name: '再試行', exact: true }))
    await page.unroute('**/admin/rooms')
    await page.getByRole('button', { name: '再試行', exact: true }).click()
    await verifySavedUi(page, masterFixture, operation)
    expect(await state(masterFixture)).toEqual(expectedState(operation))
    expect(errors).toEqual([])
  })
}

test('@smoke 国がない正常な一覧では国追加を許可しルーム追加を無効にする', async ({ page }) => {
  const rows = await queryE2eDatabase<{ id: string }>("UPDATE countries SET status='archived' WHERE status='active' RETURNING id")
  try {
    await page.goto('/admin/rooms')
    await expect(addCountry(page)).toBeEnabled()
    await expect(addRoom(page)).toBeDisabled()
    await expect(errorPanel(page)).toHaveCount(0)
    await addCountry(page).click()
    await expect(page.getByRole('dialog', { name: '国を追加', exact: true })).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click()
  } finally {
    await queryE2eDatabase("UPDATE countries SET status='active' WHERE id=ANY($1::text[])", [rows.map(row => row.id)])
  }
})
