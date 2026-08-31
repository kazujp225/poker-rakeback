import { expect, test } from "@playwright/test"

import {
  E2E_IDS,
  blockExternalBrowserRequests,
  e2eEmail,
  loginAsQaUser,
  queryE2eDatabase,
} from "./e2e-helpers"

type StaffScope = { roomId: string }
type ApplicationState = { adminStatus: string; playerId: string; registrationStage: string }
type DuplicateCount = { count: number }

test("@smoke ジャーニーB: QA店舗スタッフが自店舗の承認済み来店予定を確認できる", async ({ page }) => {
  const network = await blockExternalBrowserRequests(page)
  const staffId = E2E_IDS.shopStaff[0]
  const applicationId = E2E_IDS.promoApplication[0]

  await loginAsQaUser(page, e2eEmail(staffId))
  await page.waitForURL(/\/shop\/dashboard/)
  await expect(page.getByRole("heading", { name: "フロア管理" })).toBeVisible()

  const [staff] = await queryE2eDatabase<StaffScope>(
    'SELECT "roomId" FROM shop_staffs WHERE id = $1',
    [staffId],
  )
  expect(staff?.roomId).toBe("qa-e2e-room")

  await page.goto("/shop/promo-approvals")
  await expect(page.getByRole("heading", { name: "特典来店予定一覧" })).toBeVisible()
  await expect(
    page.getByRole("table").getByRole("row", { name: /QAテスト花子/ }).first(),
  ).toBeVisible()

  const [application] = await queryE2eDatabase<ApplicationState>(
    `SELECT application."adminStatus",
            application."playerId",
            player."registrationStage"
       FROM promo_applications AS application
       JOIN players AS player ON player.id = application."playerId"
      WHERE application.id = $1`,
    [applicationId],
  )
  expect(application?.adminStatus).toBe("approved")
  expect(application?.playerId).toBe(E2E_IDS.player[1])
  expect(application?.registrationStage).toBe("tier2_approved")

  const [duplicates] = await queryE2eDatabase<DuplicateCount>(
    `SELECT COUNT(*)::int AS count
       FROM (
         SELECT "playerId", "promotionId"
           FROM promo_applications
          WHERE id = ANY($1::text[])
          GROUP BY "playerId", "promotionId"
         HAVING COUNT(*) > 1
       ) AS duplicate_pairs`,
    [E2E_IDS.promoApplication],
  )
  expect(duplicates?.count).toBe(0)
  expect(network.supabaseHosts).toEqual([])
  expect(network.unexpectedHosts).toEqual([])
})
