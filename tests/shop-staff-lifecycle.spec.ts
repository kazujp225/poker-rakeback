import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { comparePassword } from '../src/lib/auth/native-bcrypt'
import { E2E_QA_PASSWORD } from '../scripts/e2e-test-environment'
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from './e2e-helpers'

async function createStaff(id: string, mustChange: boolean) {
  await queryE2eDatabase('INSERT INTO shop_staffs (id, email, name, "passwordHash", "roomId", "mustChangePassword") SELECT $1, $2, $3, "passwordHash", "roomId", $4 FROM shop_staffs WHERE id=$5', [id, e2eEmail(id), 'QA staff lifecycle', mustChange, E2E_IDS.shopStaff[0]])
}

test('@smoke 停止した店舗アカウントを一覧から再開できる', async ({ page }, testInfo) => {
  const id = `qa-staff-lifecycle-${randomUUID()}`
  const email = e2eEmail(id)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await createStaff(id, false)
  try {
    await blockExternalBrowserRequests(page)
    await loginAsQaUser(page, e2eEmail(E2E_IDS.admin[0]))
    await page.waitForURL('**/admin/dashboard')
    // Let dashboard authentication reads finish before this deliberate full navigation.
    await page.waitForLoadState('networkidle')
    await page.goto('/admin/shop-staffs')
    const row = page.getByRole('row').filter({ hasText: email })
    await row.getByRole('button', { name: '停止', exact: true }).click()
    await expect.poll(() => queryE2eDatabase('SELECT status FROM shop_staffs WHERE id=$1', [id])).toEqual([{ status: 'suspended' }])
    await expect(row.getByText('停止中', { exact: true })).toBeVisible()
    await expect(row.getByRole('button', { name: '再開', exact: true })).toBeEnabled()
    await page.reload()
    await expect(row.getByText('停止中', { exact: true })).toBeVisible()
    const resume = row.getByRole('button', { name: '再開', exact: true })
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 950 })
      await resume.click({ trial: true })
      expect(await resume.evaluate(el => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) })).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
      await page.screenshot({ path: testInfo.outputPath(`suspended-${width}.png`) })
    }
    await resume.click()
    await expect(row.getByText('有効', { exact: true })).toBeVisible()
    expect(await queryE2eDatabase('SELECT status FROM shop_staffs WHERE id=$1', [id])).toEqual([{ status: 'active' }])
    expect(errors).toEqual([])
  } finally {
    await queryE2eDatabase('DELETE FROM shop_staffs WHERE id=$1', [id])
  }
})

test('@smoke 初期パスワードと同じ値を拒否し、異なる値への変更だけで店舗機能を開放する', async ({ page }, testInfo) => {
  const id = `qa-staff-password-${randomUUID()}`
  const email = e2eEmail(id)
  const next = `Changed-${randomUUID()}`
  const alerts: string[] = []
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('dialog', async dialog => { alerts.push(dialog.message()); await dialog.dismiss() })
  await createStaff(id, true)
  try {
    const before = await queryE2eDatabase('SELECT "passwordHash", "mustChangePassword" FROM shop_staffs WHERE id=$1', [id])
    await blockExternalBrowserRequests(page)
    await loginAsQaUser(page, email)
    await page.waitForURL('**/shop/dashboard')
    await page.setViewportSize({ width: 320, height: 950 })
    await expect(page.getByRole('heading', { name: '初回パスワード変更', exact: true })).toBeVisible()
    await page.getByLabel('現在のパスワード（初期パスワード）', { exact: true }).fill(E2E_QA_PASSWORD)
    await page.getByLabel('新しいパスワード', { exact: true }).fill(E2E_QA_PASSWORD)
    await page.getByLabel('新しいパスワード（確認）', { exact: true }).fill(E2E_QA_PASSWORD)
    const submit = page.getByRole('button', { name: 'パスワードを変更する', exact: true })
    await submit.click()
    await expect.poll(() => alerts).toContain('現在とは異なるパスワードを設定してください')
    expect(await queryE2eDatabase('SELECT "passwordHash", "mustChangePassword" FROM shop_staffs WHERE id=$1', [id])).toEqual(before)
    await expect(submit).toBeEnabled()
    await expect(page.getByRole('heading', { name: '初回パスワード変更', exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    expect((await new AxeBuilder({ page }).withRules(['color-contrast']).analyze()).violations).toEqual([])
    await page.screenshot({ path: testInfo.outputPath('unchanged-password-320.png') })
    await page.getByLabel('新しいパスワード', { exact: true }).fill(next)
    await page.getByLabel('新しいパスワード（確認）', { exact: true }).fill(next)
    await submit.click()
    await expect(page).toHaveURL(/\/login$/)
    const [after] = await queryE2eDatabase('SELECT "passwordHash", "mustChangePassword" FROM shop_staffs WHERE id=$1', [id])
    expect(after.mustChangePassword).toBe(false)
    expect(await comparePassword(E2E_QA_PASSWORD, after.passwordHash)).toBe(false)
    expect(await comparePassword(next, after.passwordHash)).toBe(true)
    await page.getByLabel('メールアドレス', { exact: true }).fill(email)
    await page.getByLabel('パスワード', { exact: true }).fill(next)
    await page.getByRole('button', { name: 'ログイン', exact: true }).click()
    await page.waitForURL('**/shop/dashboard')
    await expect(page.getByRole('heading', { name: 'フロア管理', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: '初回パスワード変更', exact: true })).toHaveCount(0)
    expect(errors).toEqual([])
  } finally {
    await queryE2eDatabase('DELETE FROM shop_staffs WHERE id=$1', [id])
  }
})
