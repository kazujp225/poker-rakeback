import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { expect, test as base, type Page, type Request, type TestInfo } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

type Fixture = { playerId: string; countryId: string; roomId: string; tableId: string; secondRoomId: string; secondTableId: string; applicationId: string; errors: string[] }
const test = base.extend<{ fixture: Fixture }>({
  fixture: async ({ page }, use) => {
    const key = `qa-start-recovery-${randomUUID()}`
    const playerId = `${key}-player`, countryId = `${key}-country`, promotionId = `${key}-promo`, applicationId = `${key}-app`
    const roomId = `${key}-room`, tableId = `${key}-table`, secondRoomId = `${key}-room-b`, secondTableId = `${key}-table-b`
    const errors: string[] = []
    try {
      await queryE2eDatabase('INSERT INTO players (id,email,"screenName","realNameAlpha","passwordHash","registrationStage","updatedAt") SELECT $1,$2,$3,$4,"passwordHash",$5,NOW() FROM players WHERE id=$6', [playerId, e2eEmail(playerId), "QA recovery", "QA PLAYER", "tier3", E2E_IDS.player[0]])
      await queryE2eDatabase('INSERT INTO countries (id,code,name,timezone,"currencyCode") VALUES ($1,$2,$3,$4,$5)', [countryId, "QN", "QA 復旧確認国", "Asia/Tokyo", "JPY"])
      for (const [room, table, name] of [[roomId, tableId, "QA A"], [secondRoomId, secondTableId, "QA B"]]) {
        await queryE2eDatabase('INSERT INTO poker_rooms (id,"countryId",name,"updatedAt") VALUES ($1,$2,$3,NOW())', [room, countryId, name])
        await queryE2eDatabase('INSERT INTO rate_options (id,"roomId",label,"amountMinor","currencyCode") VALUES ($1,$2,$3,$4,$5)', [`${room}-rate`, room, "1/2", 200, "JPY"])
        await queryE2eDatabase('INSERT INTO poker_tables (id,"roomId",name,"seatCount","rateOptionId") VALUES ($1,$2,$3,$4,$5)', [table, room, `${name} Table`, 9, `${room}-rate`])
      }
      await queryE2eDatabase('INSERT INTO content_items (id,title,status,"targetAllRooms","updatedAt") VALUES ($1,$2,$3,true,NOW())', [promotionId, "QA 復旧確認特典", "active"])
      await queryE2eDatabase('INSERT INTO promo_applications (id,"playerId","promotionId","countryId","passportImageKey","flightTicketImageKey","visitStartDate","visitEndDate","adminStatus","updatedAt") VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,NOW())', [applicationId, playerId, promotionId, countryId, "fixture-only", new Date(Date.now() - 86400_000).toISOString().slice(0, 10), new Date(Date.now() + 86400_000).toISOString().slice(0, 10), "approved"])
      await blockExternalBrowserRequests(page)
      // A successful offline font stylesheet avoids unrelated WebKit CSS load errors.
      await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }))
      await loginAsQaUser(page, e2eEmail(playerId))
      await page.waitForURL("**/player/home")
      await expect(page.getByRole("link", { name: "稼働を開始する", exact: true })).toBeVisible()
      page.on("pageerror", error => errors.push(error.message))
      await use({ playerId, countryId, roomId, tableId, secondRoomId, secondTableId, applicationId, errors })
      expect(errors).toEqual([])
    } finally {
      await queryE2eDatabase('DELETE FROM session_events WHERE "sessionId" IN (SELECT id FROM sessions WHERE "roomId" IN ($1,$2))', [roomId, secondRoomId])
      await queryE2eDatabase('DELETE FROM sessions WHERE "roomId" IN ($1,$2)', [roomId, secondRoomId])
      await queryE2eDatabase('DELETE FROM promo_applications WHERE id=$1', [applicationId])
      await queryE2eDatabase('DELETE FROM content_items WHERE id=$1', [promotionId])
      await queryE2eDatabase('DELETE FROM poker_tables WHERE "roomId" IN ($1,$2)', [roomId, secondRoomId])
      await queryE2eDatabase('DELETE FROM rate_options WHERE "roomId" IN ($1,$2)', [roomId, secondRoomId])
      await queryE2eDatabase('DELETE FROM poker_rooms WHERE "countryId"=$1', [countryId])
      await queryE2eDatabase('DELETE FROM countries WHERE id=$1', [countryId])
      await queryE2eDatabase('DELETE FROM players WHERE id=$1', [playerId])
    }
  },
})
const unavailable = { status: 503, contentType: "text/plain", body: "QA recovery request unavailable" }
const initialError = (page: Page) => page.getByRole("alert").filter({ hasText: "稼働開始に必要な情報を取得できませんでした。" })
const roomError = (page: Page) => page.getByRole("alert").filter({ hasText: "テーブル・空席情報を取得できませんでした。" })
const confirm = (page: Page) => page.getByRole("dialog", { name: "稼働開始の確認" })
const startButton = (page: Page) => confirm(page).getByRole("button", { name: "この時刻で稼働開始", exact: true })
const begin = (page: Page) => page.getByRole("button", { name: "稼働を開始する", exact: true })

function actionName(request: Request): string | undefined {
  const action = request.headers()["next-action"]
  if (request.method() !== "POST" || !action) return undefined
  // These actions have identical arguments. Resolve the current dev manifest,
  // rather than assuming their queue order or hard-coding generated action IDs.
  return JSON.parse(readFileSync(resolve(".next/server/server-reference-manifest.json"), "utf8")).node[action]?.exportedName
}
async function openStart(page: Page, fixture: Fixture) {
  await page.getByRole("link", { name: "稼働を開始する", exact: true }).click()
  await expect(page.getByLabel("適用する特典")).toHaveValue(fixture.applicationId)
}
async function chooseSeat(page: Page, fixture: Fixture, occupied = false) {
  await page.getByLabel("訪問国").selectOption(fixture.countryId)
  await page.getByLabel("ポーカールーム").selectOption(fixture.roomId)
  await page.getByLabel("テーブル", { exact: false }).selectOption(fixture.tableId)
  // 座席ボタンの読み上げ名は「席N 状態 在席者」。使用中は空席以外の状態。
  await page.getByRole("button", { name: occupied ? /^席1 (?!空席)/ : /^席1 空席/ }).click()
}
async function checkLayout(page: Page, testInfo: TestInfo, name: string) {
  for (const [width, height] of [[320, 568], [375, 667], [844, 390], [1440, 950]]) {
    await page.setViewportSize({ width, height })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    const dialog = page.getByRole("dialog")
    if (await dialog.count()) {
      expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      for (const button of await dialog.getByRole("button").all()) if (await button.isEnabled()) await button.click({ trial: true })
    }
    await page.screenshot({ path: testInfo.outputPath(`${name}-${width}.png`), scale: "css" })
  }
}
async function sessionCount(fixture: Fixture) {
  return queryE2eDatabase('SELECT id,status FROM sessions WHERE "playerId"=$1', [fixture.playerId])
}
async function assertSingleStart(fixture: Fixture) {
  expect(await sessionCount(fixture)).toHaveLength(1)
  const events = await queryE2eDatabase<{ eventType: string }>('SELECT "eventType" FROM session_events WHERE "sessionId" IN (SELECT id FROM sessions WHERE "playerId"=$1)', [fixture.playerId])
  expect(events.map(event => event.eventType)).toEqual(["start"])
}
async function insertActive(fixture: Fixture, playerId: string, status = "active") {
  const sessionId = randomUUID()
  await queryE2eDatabase('INSERT INTO sessions (id,"playerId","roomId",status,"startedAt","currentTableId","currentSeatNo","currentRateLabel","currentRateAmountMinor","currentCurrencyCode","updatedAt") VALUES ($1,$2,$3,$4,NOW(),$5,1,$6,200,$7,NOW())', [sessionId, playerId, fixture.roomId, status, fixture.tableId, "1/2", "JPY"])
  return sessionId
}

for (const failure of ["getActiveSession", "getApprovedRoomsForPlayer", "promotions"]) {
  test(`@smoke 開始画面の${failure}取得失敗を表示し再試行で復旧する`, async ({ page, fixture }, testInfo) => {
    let fail = true, blocked = 0
    await page.route("**/player/session/start", route => {
      if (fail && actionName(route.request()) === failure) { blocked++; return route.fulfill(unavailable) }
      return route.continue()
    })
    if (failure === "promotions") await page.route("**/api/promo/me", route => {
      if (fail) { blocked++; return route.fulfill({ ...unavailable, contentType: "application/json", body: '{"error":"QA unavailable"}' }) }
      return route.continue()
    })
    await page.getByRole("link", { name: "稼働を開始する", exact: true }).click()
    await expect(initialError(page)).toBeVisible()
    expect(blocked).toBeGreaterThan(0)
    await expect(page.getByText("利用できる店舗がありません。", { exact: false })).toHaveCount(0)
    await expect(page.getByText("現在、承認済みの適用中特典がありません。", { exact: false })).toHaveCount(0)
    await checkLayout(page, testInfo, failure)
    fail = false
    await initialError(page).getByRole("button", { name: "再試行", exact: true }).click()
    await expect(page.getByLabel("適用する特典")).toHaveValue(fixture.applicationId)
    await chooseSeat(page, fixture)
    await expect(begin(page)).toBeEnabled()
  })
}

for (const failure of ["getTablesForRoom", "getPlayerOccupiedSeats"]) {
  test(`@smoke 店舗切替中の${failure}失敗で古い席を使わず再取得できる`, async ({ page, fixture }, testInfo) => {
    await openStart(page, fixture)
    await chooseSeat(page, fixture)
    let fail = true, blocked = 0
    await page.route("**/player/session/start", route => {
      if (fail && actionName(route.request()) === failure && route.request().postDataJSON()[0] === fixture.secondRoomId) { blocked++; return route.fulfill(unavailable) }
      return route.continue()
    })
    await page.getByLabel("ポーカールーム").selectOption(fixture.secondRoomId)
    await expect(roomError(page)).toBeVisible()
    expect(blocked).toBe(1)
    await expect(begin(page)).toBeDisabled()
    await expect(page.getByLabel("テーブル", { exact: false })).toBeDisabled()
    await expect(page.locator(`option[value="${fixture.tableId}"]`)).toHaveCount(0)
    await checkLayout(page, testInfo, failure)
    fail = false
    await roomError(page).getByRole("button", { name: "再試行", exact: true }).click()
    await page.getByLabel("テーブル", { exact: false }).selectOption(fixture.secondTableId)
    await expect(page.getByRole("button", { name: /^席1( |$)/ })).toBeVisible()
    await expect(roomError(page)).toHaveCount(0)
  })
}

test("@smoke 選択解除後に届く古い店舗の応答を破棄しA→B→Aで再取得する", async ({ page, fixture }) => {
  await openStart(page, fixture)
  let release = () => {}, held = 0, delivered = 0
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route("**/player/session/start", async route => {
    if (actionName(route.request()) === "getPlayerOccupiedSeats" && route.request().postDataJSON()[0] === fixture.roomId && held === 0) {
      const response = await route.fetch()
      held++
      await gate
      await route.fulfill({ response })
      delivered++
      return
    }
    await route.continue()
  })
  try {
    const room = page.getByLabel("ポーカールーム"), table = page.getByLabel("テーブル", { exact: false })
    await room.selectOption(fixture.roomId)
    await expect.poll(() => held).toBe(1)
    await room.selectOption("")
    await expect(table.locator("option")).toHaveCount(1)
    // Change the server value while the first response is in flight. A later A
    // selection must read the new table name, not revive that response.
    await queryE2eDatabase('UPDATE poker_tables SET name=$1 WHERE id=$2', ["QA A Updated", fixture.tableId])
    release()
    await expect.poll(() => delivered).toBe(1)
    await expect(table.locator("option")).toHaveCount(1)
    await expect(table).toBeDisabled()
    await room.selectOption(fixture.secondRoomId)
    await table.selectOption(fixture.secondTableId)
    await room.selectOption(fixture.roomId)
    await table.selectOption(fixture.tableId)
    await expect(table.locator("option:checked")).toHaveText("QA A Updated")
    await expect(table.locator(`option[value="${fixture.secondTableId}"]`)).toHaveCount(0)
  } finally { release() }
})

for (const mode of ["before-save", "after-save", "unknown"] as const) {
  test(`@smoke 開始${mode}の応答障害を再確認し二重作成せず復旧する`, async ({ page, fixture }, testInfo) => {
    await openStart(page, fixture)
    await chooseSeat(page, fixture)
    await begin(page).click()
    let starts = 0, failStart = true, failCheck = mode === "unknown", checks = 0
    await page.route("**/player/session/start", async route => {
      const action = actionName(route.request())
      if (action === "startSession") {
        starts++
        if (failStart) {
          if (mode === "after-save") await route.fetch()
          return route.fulfill(unavailable)
        }
      }
      if (action === "getActiveSession") {
        checks++
        if (failCheck) return route.fulfill(unavailable)
      }
      await route.continue()
    })
    await startButton(page).click()
    await expect.poll(() => checks).toBeGreaterThan(0)
    expect(starts).toBe(1)
    if (mode === "after-save") {
      await expect(page).toHaveURL(/\/player\/session\/active$/)
      await assertSingleStart(fixture)
    } else {
      await expect(confirm(page).getByRole("button", { name: "キャンセル", exact: true })).toBeEnabled()
      expect(await sessionCount(fixture)).toHaveLength(0)
      await checkLayout(page, testInfo, mode)
      if (mode === "unknown") {
        await confirm(page).getByRole("button", { name: "キャンセル", exact: true }).click()
        await begin(page).click()
        const recheck = confirm(page).getByRole("button", { name: "稼働状況を再確認", exact: true })
        await recheck.click()
        await expect(recheck).toBeEnabled()
        expect(starts).toBe(1)
        failCheck = false
        await recheck.click()
        await expect(startButton(page)).toBeEnabled()
        expect(starts).toBe(1)
      }
      await expect(confirm(page).getByRole("alert")).toContainText("現在進行中の稼働は見つかりませんでした")
      failStart = false
      await startButton(page).click()
      await expect(page).toHaveURL(/\/player\/session\/active$/)
      expect(starts).toBe(2)
      await assertSingleStart(fixture)
    }
  })
}

for (const state of ["active", "on_break"]) {
  test(`@smoke 既存${state}稼働へは特典取得障害があっても遷移する`, async ({ page, fixture }) => {
    await insertActive(fixture, fixture.playerId, state)
    await page.route("**/api/promo/me", route => route.fulfill(unavailable))
    await page.getByRole("link", { name: "稼働を開始する", exact: true }).click()
    await expect(page).toHaveURL(/\/player\/session\/active$/)
    await expect(page.getByRole("button", { name: state === "active" ? "休憩にする" : "プレイを再開する", exact: true })).toBeEnabled()
  })
}

test("@smoke 開始確認中に別画面で開始済みでも既存稼働へ復帰する", async ({ page, fixture }) => {
  await openStart(page, fixture)
  await chooseSeat(page, fixture)
  await begin(page).click()
  await insertActive(fixture, fixture.playerId)
  await startButton(page).click()
  await expect(page).toHaveURL(/\/player\/session\/active$/)
  expect(await sessionCount(fixture)).toHaveLength(1)
})

test("開始画面の正常な空データを取得エラーと区別する", async ({ page, fixture }) => {
  await queryE2eDatabase('DELETE FROM promo_applications WHERE id=$1', [fixture.applicationId])
  await page.getByRole("link", { name: "稼働を開始する", exact: true }).click()
  await expect(page.getByText("利用できる店舗がありません。", { exact: false })).toBeVisible()
  await expect(initialError(page)).toHaveCount(0)
  await expect(page.getByRole("button", { name: "再試行", exact: true })).toHaveCount(0)
})

for (const mode of ["lost-report", "lost-refresh", "already-reported"]) {
  test(`@smoke 席の報告${mode}でも操作可能になり実際の報告状態を表示する`, async ({ page, fixture }, testInfo) => {
    const occupiedId = await insertActive(fixture, E2E_IDS.player[1])
    await openStart(page, fixture)
    await chooseSeat(page, fixture, true)
    const dialog = page.getByRole("dialog", { name: "席 #1 は使用中です", exact: true })
    await expect(dialog).toBeVisible()
    let reports = 0, failRefresh = mode === "lost-refresh", failedReads = 0
    if (mode === "already-reported") {
      await queryE2eDatabase('INSERT INTO session_events (id,"sessionId","eventType","occurredAt","performedByActorType","performedByActorId") VALUES ($1,$2,$3,NOW(),$4,$5)', [randomUUID(), occupiedId, "seat_conflict_report", "player", fixture.playerId])
    }
    await page.route("**/player/session/start", async route => {
      const action = actionName(route.request())
      if (action === "reportSeatConflict") {
        reports++
        if (mode === "lost-report") { await route.fetch(); return route.fulfill(unavailable) }
      }
      if (action === "getPlayerOccupiedSeats" && failRefresh) { failedReads++; return route.fulfill(unavailable) }
      await route.continue()
    })
    await dialog.getByRole("button", { name: "終了押し忘れを報告", exact: true }).click()
    await expect.poll(() => reports).toBe(1)
    if (mode === "lost-refresh") {
      await expect(dialog).toHaveCount(0)
      await expect(roomError(page)).toBeVisible()
      expect(failedReads).toBe(1)
      await expect(begin(page)).toBeDisabled()
      failRefresh = false
      await roomError(page).getByRole("button", { name: "再試行", exact: true }).click()
      await page.getByLabel("テーブル", { exact: false }).selectOption(fixture.tableId)
      await page.getByRole("button", { name: /^席1 (?!空席)/ }).click()
    }
    await expect(dialog.getByRole("button", { name: "店舗へ報告済み", exact: true })).toBeDisabled()
    await expect(dialog.getByRole("button", { name: "別の席を選ぶ", exact: true })).toBeEnabled()
    await checkLayout(page, testInfo, mode)
    await dialog.getByRole("button", { name: "別の席を選ぶ", exact: true }).click()
    await page.getByRole("button", { name: /^席2( |$)/ }).click()
    await expect(begin(page)).toBeEnabled()
    expect(await queryE2eDatabase('SELECT id FROM session_events WHERE "sessionId"=$1 AND "eventType"=$2', [occupiedId, "seat_conflict_report"])).toHaveLength(1)
  })
}
