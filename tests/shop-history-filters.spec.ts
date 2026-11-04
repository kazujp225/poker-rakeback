import { randomUUID } from "node:crypto"
import { expect, test, type Page, type Locator } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

test.use({ timezoneId: "Pacific/Kiritimati" })

async function assertClickable(control: Locator) {
  await control.click({ trial: true })
  const samples: Array<{ x: number; y: number; scrollTop: number; hit: boolean }> = []
  await expect.poll(async () => {
    const sample = await control.evaluate(element => {
      const box = element.getBoundingClientRect()
      return { x: box.x, y: box.y, scrollTop: document.querySelector("main")?.scrollTop ?? 0, hit: element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)) }
    })
    samples.push(sample)
    return sample.hit
  }).toBe(true)
  if (samples.length > 1) console.log("scroll hit-test", JSON.stringify(samples))
}

async function fixture() {
  const playerId = `qa-history-${randomUUID()}`
  await queryE2eDatabase('INSERT INTO players (id, email, "screenName", "realNameAlpha", "passwordHash", "updatedAt") SELECT $1,$2,$3,$4,"passwordHash",NOW() FROM players WHERE id=$5', [playerId,e2eEmail(playerId),"QA history","QA PLAYER",E2E_IDS.player[0]])
  const rows = []
  // QA店舗は Asia/Manila（UTC+8、通年）。現地0時は 16:00 UTC。15:00 UTC は日本の日付境界なので、ここでは前日になる。
  for (const startedAt of ["2024-02-28T15:59:59.999Z","2024-02-28T16:00:00.000Z","2024-02-29T15:59:59.999Z","2024-02-29T16:00:00.000Z"]) {
    const id=randomUUID(), label=`QA hist ${randomUUID().slice(0,8)}`
    await queryE2eDatabase('INSERT INTO sessions (id,"playerId","roomId",status,"startedAt","endedAt","currentRateLabel","totalPlayMinutes","updatedAt") VALUES ($1,$2,$3,$4,$5,$5,$6,0,NOW())', [id,playerId,"qa-e2e-room","completed",startedAt,label])
    rows.push({id,label})
  }
  return rows
}

async function login(page: Page) {
  await blockExternalBrowserRequests(page)
  await page.route("https://fonts.googleapis.com/**", route => route.fulfill({contentType:"text/css",body:""}))
  await loginAsQaUser(page,e2eEmail(E2E_IDS.shopStaff[0]))
  await page.waitForURL("**/shop/dashboard")
  await expect(page.getByRole("heading",{name:"フロア管理"})).toBeVisible()
}

test("@smoke 履歴取得失敗を空一覧にせず再試行し、閏日の境界を実DBで絞り込む", async ({page},testInfo) => {
  const rows=await fixture()
  await login(page)
  let fail=true, blocked=0
  await page.route("**/api/sessions/shop-list*", async route => {
    if(fail) { blocked++;return route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"QA履歴取得障害"})}) }
    await route.continue()
  })
  await page.goto("/shop/sessions")
  const alert=page.getByRole("alert").filter({hasText:"QA履歴取得障害"})
  await expect(alert).toBeVisible()
  expect(blocked).toBeGreaterThan(0)
  await expect(page.getByRole("table")).toHaveCount(0)
  await expect(page.getByText("該当するセッションがありません",{exact:true})).toHaveCount(0)
  const retry=alert.getByRole("button",{name:"再試行",exact:true})
  await assertClickable(retry)
  await page.screenshot({path:testInfo.outputPath("history-error.png")})
  fail=false
  await alert.getByRole("button",{name:"再試行",exact:true}).click()
  await expect(page.getByRole("table")).toBeVisible()
  await expect(alert).toHaveCount(0)
  const thisMonth=page.getByRole("button",{name:"今月",exact:true})
  await thisMonth.click()
  await expect(thisMonth).toHaveAttribute("aria-pressed","true")
  await expect(page.getByLabel("期間（開始日）",{exact:true})).toHaveValue(/^\d{4}-\d{2}-01$/)
  await page.getByRole("button",{name:"全期間",exact:true}).click()
  await expect(page.getByLabel("期間（開始日）",{exact:true})).toHaveValue("")
  await page.getByLabel("期間（開始日）",{exact:true}).fill("2024-02-29")
  await page.getByLabel("期間（終了日）",{exact:true}).fill("2024-02-29")
  await page.getByLabel("ステータス",{exact:true}).selectOption("completed")
  for(const index of [1,2]) await expect(page.getByRole("row").filter({hasText:rows[index].label})).toBeVisible()
  for(const index of [0,3]) await expect(page.getByRole("row").filter({hasText:rows[index].label})).toHaveCount(0)
  const response=await page.request.get("/api/sessions/shop-list?from=2024-02-29&to=2024-02-29&status=completed")
  expect(response.status()).toBe(200)
  const ids=(await response.json()).sessions.map((row: {id:string})=>row.id)
  expect(rows.filter(row=>ids.includes(row.id)).map(row=>row.id)).toEqual([rows[1].id,rows[2].id])
  for(const query of ["from=2026-02-30","from=2026-09-10&to=2026-09-01","status=invalid"]) {
    const invalid=await page.request.get(`/api/sessions/shop-list?${query}`)
    expect(invalid.status()).toBe(400)
    expect(await invalid.json()).toHaveProperty("error")
  }
  for(const width of [320,375,390]) {
    await page.setViewportSize({width,height:800})
    for(const label of ["期間（開始日）","期間（終了日）"]) {
      const box=await page.getByLabel(label,{exact:true}).boundingBox()
      expect(box).not.toBeNull()
      expect(box!.x+box!.width).toBeLessThanOrEqual(width)
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
  }
  for (const control of [page.getByLabel("ステータス",{exact:true}),page.getByLabel("期間（開始日）",{exact:true}),page.getByLabel("期間（終了日）",{exact:true}),page.getByRole("button",{name:"条件クリア",exact:true})]) {
    await assertClickable(control)
  }
  await page.screenshot({path:testInfo.outputPath("history-filtered.png")})
  const detail=page.getByRole("row").filter({hasText:rows[1].label}).getByRole("link",{name:"詳細",exact:true})
  await assertClickable(detail)
  await detail.click()
  await expect(page.getByRole("heading",{name:"セッション詳細",exact:true})).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`/shop/sessions/${rows[1].id}$`))
})

test("古い期間の応答が後から届いても現在の履歴を置き換えない", async ({page}) => {
  const rows=await fixture()
  await login(page)
  await page.goto("/shop/sessions")
  await expect(page.getByRole("table")).toBeVisible()
  let held=0
  let release!:()=>void
  const gate=new Promise<void>(resolve=>{release=resolve})
  await page.route("**/api/sessions/shop-list*",async route=>{
    const url=new URL(route.request().url())
    if(url.searchParams.get("from")==="2024-02-29") {
      const response=await route.fetch();held++
      await gate
      return route.fulfill({response})
    }
    await route.continue()
  })
  try {
    // 他specが作った新しいセッションで1ページ目(10件)が埋まると対象行が2ページ目に隠れるため、
    // 期間を fixture の範囲に絞って一覧をこのテストの行だけにする。
    await page.getByLabel("期間（終了日）",{exact:true}).fill("2024-03-31")
    const from=page.getByLabel("期間（開始日）",{exact:true})
    await from.fill("2024-02-29")
    await expect.poll(()=>held).toBeGreaterThan(0)
    await from.fill("2024-03-01")
    const oldRow=page.getByRole("row").filter({hasText:rows[1].label})
    const currentRow=page.getByRole("row").filter({hasText:rows[3].label})
    await expect(currentRow).toBeVisible()
    await expect(oldRow).toHaveCount(0)
    const delivered=page.waitForResponse(r=>new URL(r.url()).searchParams.get("from")==="2024-02-29")
    release();await (await delivered).finished()
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    await expect(currentRow).toBeVisible()
    await expect(oldRow).toHaveCount(0)
  } finally {release()}
})
