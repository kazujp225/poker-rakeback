import { expect, test } from "@playwright/test"

import {
  E2E_IDS,
  blockExternalBrowserRequests,
  e2eEmail,
  loginAsQaUser,
  queryE2eDatabase,
} from "./e2e-helpers"

type SessionState = { status: string; endedAt: Date | null }

test("@smoke ジャーニーA: QAプレイヤーが休憩・再開・終了できる", async ({ page }) => {
  const network = await blockExternalBrowserRequests(page)
  const playerId = E2E_IDS.player[2]
  const sessionId = E2E_IDS.session[2]

  await loginAsQaUser(page, e2eEmail(playerId))
  await page.waitForURL(/\/player\/home/)
  await page.goto("/player/session/active")

  await expect(page.getByRole("button", { name: "休憩にする" })).toBeVisible()
  await page.getByRole("button", { name: "休憩にする" }).click()
  await expect.poll(async () => {
    const [session] = await queryE2eDatabase<SessionState>(
      'SELECT status, "endedAt" FROM sessions WHERE id = $1',
      [sessionId],
    )
    return session?.status
  }).toBe("on_break")

  await expect(page.getByRole("button", { name: "プレイを再開する" })).toBeVisible()
  await page.getByRole("button", { name: "プレイを再開する" }).click()
  await expect.poll(async () => {
    const [session] = await queryE2eDatabase<SessionState>(
      'SELECT status, "endedAt" FROM sessions WHERE id = $1',
      [sessionId],
    )
    return session?.status
  }).toBe("active")

  await page.getByRole("button", { name: "稼働を終了する" }).click()
  const confirmEnd = page.getByRole("button", { name: "終了する", exact: true })
  await confirmEnd.focus()
  await expect(confirmEnd).toBeFocused()
  await page.keyboard.press("Enter")
  await expect.poll(async () => {
    const [session] = await queryE2eDatabase<SessionState>(
      'SELECT status, "endedAt" FROM sessions WHERE id = $1',
      [sessionId],
    )
    return Boolean(session?.status === "completed" && session.endedAt)
  }).toBe(true)
  expect(network.supabaseHosts).toEqual([])
  expect(network.unexpectedHosts).toEqual([])
})
