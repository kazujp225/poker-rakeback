import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test as base, type Locator, type Page } from '@playwright/test'
import { comparePassword } from '../src/lib/auth/native-bcrypt'
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from './e2e-helpers'

type Fixture = { id: string; email: string; createdEmail: string; name: string }
const test = base.extend<{ admin: Fixture }>({
  admin: async ({}, use) => {
    const id = 'qa-admin-recovery-' + randomUUID()
    const admin = { id, email: e2eEmail(id), createdEmail: e2eEmail('created-' + id), name: 'QA admin ' + id.slice(-8) }
    try {
      await queryE2eDatabase('INSERT INTO admins (id,email,name,"passwordHash") SELECT $1,$2,$3,"passwordHash" FROM admins WHERE id=$4', [admin.id, admin.email, admin.name, E2E_IDS.admin[0]])
      await use(admin)
    } finally {
      await queryE2eDatabase('DELETE FROM admins WHERE id=$1 OR email=$2', [admin.id, admin.createdEmail])
    }
  },
})

test.beforeEach(async ({ page }) => {
  await blockExternalBrowserRequests(page)
  await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
  await page.waitForURL('**/admin/dashboard')
  await page.waitForLoadState('networkidle')
})

const create = (page: Page) => page.getByRole('button', { name: '＋ 管理者を追加', exact: true })
const retry = (page: Page) => page.getByRole('button', { name: '再試行', exact: true })
const panel = (page: Page) => page.getByRole('alert').filter({ hasText: '管理者一覧を読み込めませんでした' })
const row = (page: Page, email: string) => page.getByRole('row').filter({ hasText: email })
function actionName(id: string) {
  return JSON.parse(readFileSync('.next/server/server-reference-manifest.json', 'utf8')).node[id]?.exportedName
}
async function interactive(control: Locator) {
  await control.click({ trial: true })
  expect(await control.evaluate(n => { const r = n.getBoundingClientRect(); return r.width >= 24 && r.height >= 24 && n.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) })).toBe(true)
}

for (const operation of ['initial', 'create', 'delete'] as const) {
  test('@smoke 管理者一覧 ' + operation + ' 後の読込失敗から書込を再送せず復旧する', async ({ page, admin }, info) => {
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    let fail = operation === 'initial', blocked = 0, writes = 0
    await page.route('**/admin/admins', async route => {
      const request = route.request(), id = request.headers()['next-action']
      if (request.method() === 'POST' && id) {
        const name = actionName(id)
        if (['createAdmin', 'deleteAdmin', 'resetAdminPassword'].includes(name)) writes++
        if (name === 'getAdmins' && fail) {
          blocked++
          return route.fulfill({ status: 503, contentType: 'text/plain', body: 'QA admin list unavailable' })
        }
      }
      await route.continue()
    })
    await page.goto('/admin/admins')
    if (operation === 'create') {
      await expect(row(page, admin.email)).toBeVisible()
      await create(page).click()
      const dialog = page.getByRole('dialog', { name: '管理者を追加', exact: true })
      await dialog.getByPlaceholder('例: 管理者 太郎').fill(admin.name)
      await dialog.getByPlaceholder('admin@example.com').fill(admin.createdEmail)
      fail = true
      await dialog.getByRole('button', { name: '作成（PW発行）', exact: true }).click()
      await expect(dialog).toHaveCount(0)
    } else if (operation === 'delete') {
      await row(page, admin.email).getByRole('button', { name: '削除', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: '管理者を削除', exact: true })
      fail = true
      await dialog.getByRole('button', { name: '削除する', exact: true }).click()
      await expect(dialog).toHaveCount(0)
    }
    await expect(panel(page)).toBeVisible()
    expect(blocked).toBeGreaterThan(0)
    await expect(create(page)).toBeDisabled()
    await expect(page.getByRole('table')).toHaveCount(0)
    await expect(page.getByText('データがありません', { exact: true })).toHaveCount(0)
    await expect(page.getByText(/^(作成|削除)に失敗しました$/)).toHaveCount(0)
    const before = await queryE2eDatabase('SELECT id,email,"passwordHash" FROM admins WHERE id=$1 OR email=$2 ORDER BY id', [admin.id, admin.createdEmail])
    expect(before).toHaveLength(operation === 'create' ? 2 : operation === 'delete' ? 0 : 1)
    expect(writes).toBe(operation === 'initial' ? 0 : 1)
    let password: string | null = null
    if (operation === 'create') {
      const issued = page.getByRole('status').filter({ hasText: 'パスワードを発行しました:' })
      await expect(issued).toBeVisible()
      password = await issued.locator('span.font-mono').textContent()
      expect(password).toBeTruthy()
      expect(await comparePassword(password!, before.find(x => x.email === admin.createdEmail)!.passwordHash)).toBe(true)
    }
    for (const [width, height] of [[320,568], [375,667], [844,390], [1440,950]]) {
      await page.setViewportSize({ width, height })
      await interactive(retry(page))
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
      await page.screenshot({ path: info.outputPath('read-error-' + width + '.png') })
    }
    const prior = blocked
    await retry(page).click()
    await expect.poll(() => blocked).toBeGreaterThan(prior)
    await expect(panel(page)).toBeVisible()
    await interactive(retry(page))
    fail = false
    await page.setViewportSize({ width: 320, height: 568 })
    await retry(page).click()
    await expect(panel(page)).toHaveCount(0)
    await expect(create(page)).toBeEnabled()
    if (operation === 'delete') await expect(row(page, admin.email)).toHaveCount(0)
    else await expect(row(page, operation === 'create' ? admin.createdEmail : admin.email)).toBeVisible()
    if (password) await expect(page.getByRole('status').filter({ hasText: 'パスワードを発行しました:' }).locator('span.font-mono')).toHaveText(password)
    expect(await queryE2eDatabase('SELECT id,email,"passwordHash" FROM admins WHERE id=$1 OR email=$2 ORDER BY id', [admin.id, admin.createdEmail])).toEqual(before)
    expect(writes).toBe(operation === 'initial' ? 0 : 1)
    expect(errors).toEqual([])
  })
}

test('@smoke 管理者のPW再発行で通信例外を表示し、処理中の再送を防ぐ', async ({ page, admin }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  let resets = 0, fail = true
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route('**/admin/admins', async route => {
    const request = route.request(), id = request.headers()['next-action']
    if (request.method() === 'POST' && id && actionName(id) === 'resetAdminPassword') {
      resets++
      if (fail) {
        await gate
        return route.fulfill({ status: 503, contentType: 'text/plain', body: 'QA reset response unavailable' })
      }
    }
    await route.continue()
  })
  try {
    await page.goto('/admin/admins')
    const target = row(page, admin.email)
    const reset = target.getByRole('button', { name: 'PW再発行', exact: true })
    const before = await queryE2eDatabase('SELECT "passwordHash" FROM admins WHERE id=$1', [admin.id])
    await reset.click()
    await expect.poll(() => resets).toBe(1)
    await expect(reset).toBeDisabled()
    await expect(target.getByRole('button', { name: '削除', exact: true })).toBeDisabled()
    await expect(create(page)).toBeDisabled()
    // A DOM-dispatched repeat also must not queue a second action while busy.
    await reset.evaluate(n => n.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    release()
    await expect(page.getByText('パスワード再発行の結果を確認できませんでした。変更されている可能性があります。', { exact: true })).toBeVisible()
    await expect(reset).toBeEnabled()
    await expect(create(page)).toBeEnabled()
    expect(resets).toBe(1)
    expect(await queryE2eDatabase('SELECT "passwordHash" FROM admins WHERE id=$1', [admin.id])).toEqual(before)
    fail = false
    await reset.click()
    const issued = page.getByRole('status').filter({ hasText: 'パスワードを発行しました:' })
    await expect(issued).toBeVisible()
    const password = await issued.locator('span.font-mono').textContent()
    expect(password).toBeTruthy()
    const [after] = await queryE2eDatabase('SELECT "passwordHash" FROM admins WHERE id=$1', [admin.id])
    expect(after.passwordHash).not.toBe(before[0].passwordHash)
    expect(await comparePassword(password!, after.passwordHash)).toBe(true)
    expect(resets).toBe(2)
    await expect(reset).toBeEnabled()
    expect(errors).toEqual([])
  } finally { release() }
})

for (const operation of ['create', 'delete'] as const) {
  test('@smoke 管理者 ' + operation + ' 保存後の応答消失を結果不明として一覧で確認する', async ({ page, admin }, info) => {
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    let writes = 0, reads = 0
    await page.route('**/admin/admins', async route => {
      const request = route.request(), id = request.headers()['next-action']
      if (request.method() === 'POST' && id) {
        const name = actionName(id)
        if (name === 'getAdmins') reads++
        if (name === (operation === 'create' ? 'createAdmin' : 'deleteAdmin')) {
          writes++
          const response = await route.fetch()
          expect(response.status()).toBe(200)
          return route.fulfill({ status: 503, contentType: 'text/plain', body: 'QA committed action response unavailable' })
        }
      }
      await route.continue()
    })
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto('/admin/admins')
    await expect(row(page, admin.email)).toBeVisible()
    if (operation === 'create') {
      await create(page).click()
      const dialog = page.getByRole('dialog', { name: '管理者を追加', exact: true })
      await dialog.getByPlaceholder('例: 管理者 太郎').fill(admin.name)
      await dialog.getByPlaceholder('admin@example.com').fill(admin.createdEmail)
      await dialog.getByRole('button', { name: '作成（PW発行）', exact: true }).click()
      await expect(dialog).toHaveCount(0)
    } else {
      await row(page, admin.email).getByRole('button', { name: '削除', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: '管理者を削除', exact: true })
      await dialog.getByRole('button', { name: '削除する', exact: true }).click()
      await expect(dialog).toHaveCount(0)
    }
    await expect(page.getByText(`管理者${operation === 'create' ? '作成' : '削除'}の結果を確認できませんでした。一覧を確認してください。`, { exact: true })).toBeVisible()
    await expect(create(page)).toBeEnabled()
    await expect(panel(page)).toHaveCount(0)
    await expect(page.getByText(/^(作成|削除)に失敗しました$/)).toHaveCount(0)
    await expect(page.getByRole('status').filter({ hasText: 'パスワードを発行しました:' })).toHaveCount(0)
    if (operation === 'create') await expect(row(page, admin.createdEmail)).toBeVisible()
    else await expect(row(page, admin.email)).toHaveCount(0)
    const stored = await queryE2eDatabase('SELECT id FROM admins WHERE id=$1 OR email=$2', [admin.id, admin.createdEmail])
    expect(stored).toHaveLength(operation === 'create' ? 2 : 0)
    expect(writes).toBe(1)
    expect(reads).toBeGreaterThanOrEqual(2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    await page.screenshot({ path: info.outputPath('unknown-result-320.png') })
    expect(errors).toEqual([])
  })
}
