import { expect, test } from '@playwright/test'
import { blockExternalBrowserRequests } from './e2e-helpers'

for (const [timezoneId, today, previous] of [
  ['Asia/Tokyo', '1/2（金）', '1/1（木）'],
  ['America/Los_Angeles', '1/1（木）', '12/31（水）'],
] as const) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId })

    test('@smoke デザイン見本の日付は時差があってもhydration後に正しく操作できる', async ({ page }) => {
      await blockExternalBrowserRequests(page)
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => {
        if (message.type() === 'error' && /hydration|did not match|#418/i.test(message.text())) errors.push(message.text())
      })
      // SSRとは異なる日付にし、タイムゾーンごとに別の日になる瞬間を再現する。
      await page.clock.setFixedTime(new Date('2026-01-02T00:30:00.000Z'))
      await page.goto('/design-selector', { waitUntil: 'domcontentloaded', timeout: 60_000 })
      const previousDay = page.getByRole('button', { name: '前の日', exact: true }).first()
      const navigation = previousDay.locator('..')
      await expect(navigation).toContainText(today)
      await previousDay.click()
      await expect(navigation).toContainText(previous)
      await navigation.getByRole('button', { name: '次の日', exact: true }).click()
      await expect(navigation).toContainText(today)
      expect(errors).toEqual([])
    })
  })
}
