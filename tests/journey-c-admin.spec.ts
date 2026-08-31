import { expect, test } from "@playwright/test"

import {
  E2E_IDS,
  blockExternalBrowserRequests,
  e2eEmail,
  loginAsQaUser,
  queryE2eDatabase,
} from "./e2e-helpers"

type StatusRow = { id: string; status: string }

test("@smoke ジャーニーC: QA管理者がプロモ申込とポイントを承認できる", async ({ page }) => {
  const network = await blockExternalBrowserRequests(page)
  const adminId = E2E_IDS.admin[0]
  const pendingApplicationIds = E2E_IDS.promoApplication.slice(1)
  const pendingPointIds = E2E_IDS.pointLedgerEntry.slice(0, 2)

  await loginAsQaUser(page, e2eEmail(adminId))
  await page.waitForURL(/\/admin\/dashboard/)
  await expect(page.getByRole("heading", { name: "ダッシュボード" })).toBeVisible()

  await page.goto("/admin/promo-applications")
  await expect(page.getByRole("heading", { name: "プロモ申込承認" })).toBeVisible()
  const pendingPromoRow = page.getByRole("row").filter({
    has: page.getByRole("button", { name: "承認", exact: true }),
  }).first()
  await expect(pendingPromoRow).toBeVisible()
  await pendingPromoRow.getByRole("button", { name: "承認", exact: true }).click()
  await expect.poll(async () => {
    const applications = await queryE2eDatabase<StatusRow>(
      'SELECT id, "adminStatus" AS status FROM promo_applications WHERE id = ANY($1::text[])',
      [pendingApplicationIds],
    )
    return applications.filter((application) => application.status === "approved").length
  }).toBeGreaterThan(0)

  await page.goto("/admin/point-approvals")
  await expect(page.getByRole("heading", { name: "ポイント付与承認" })).toBeVisible()
  const pendingPointRow = page.getByRole("row", { name: /QA pending fixture/ }).first()
  await expect(pendingPointRow).toBeVisible()
  await pendingPointRow.getByRole("button", { name: "承認", exact: true }).click()
  await expect.poll(async () => {
    const points = await queryE2eDatabase<StatusRow>(
      'SELECT id, status FROM point_ledger_entries WHERE id = ANY($1::text[])',
      [pendingPointIds],
    )
    return points.filter((point) => point.status !== "pending").length
  }).toBeGreaterThan(0)
  expect(network.supabaseHosts).toEqual([])
  expect(network.unexpectedHosts).toEqual([])
})
