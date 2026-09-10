import { randomUUID } from "node:crypto"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

async function fixture(page: Page, onBreak = false) {
  const playerId=`qa-active-read-${randomUUID()}`, sessionId=randomUUID()
  const startedAt=new Date(Date.now()-60*60_000).toISOString()
  await queryE2eDatabase('INSERT INTO players (id,email,"screenName","realNameAlpha","passwordHash","registrationStage","updatedAt") SELECT $1,$2,$3,$4,"passwordHash",$5,NOW() FROM players WHERE id=$6',[playerId,e2eEmail(playerId),"QA active read","QA PLAYER","tier3",E2E_IDS.player[0]])
  await queryE2eDatabase('INSERT INTO sessions (id,"playerId","roomId",status,"startedAt","updatedAt") VALUES ($1,$2,$3,$4,$5,NOW())',[sessionId,playerId,"qa-e2e-room",onBreak ? "on_break" : "active",startedAt])
  await queryE2eDatabase('INSERT INTO session_events (id,"sessionId","eventType","occurredAt","performedByActorType","performedByActorId") VALUES ($1,$2,$3,$4,$5,$6)',[randomUUID(),sessionId,"start",startedAt,"player",playerId])
  if (onBreak) {
    await queryE2eDatabase('INSERT INTO session_events (id,"sessionId","eventType","occurredAt","performedByActorType","performedByActorId") VALUES ($1,$2,$3,$4,$5,$6)',[randomUUID(),sessionId,"break",new Date(Date.now()-30*60_000).toISOString(),"player",playerId])
  }
  await blockExternalBrowserRequests(page)
  await page.route("https://fonts.googleapis.com/**",route=>route.fulfill({contentType:"text/css",body:""}))
  await loginAsQaUser(page,e2eEmail(playerId))
  await page.waitForURL("**/player/home")
  await page.waitForLoadState("networkidle")
  return { playerId,sessionId }
}
const unavailable={status:503,contentType:"text/plain",body:"QA active request unavailable"}
const readError=(page:Page)=>page.getByRole("alert").filter({hasText:"稼働情報を読み込めませんでした"})

async function clickVisible(button: Locator) {
  await button.click({ trial: true })
  await expect.poll(() => button.evaluate(element => {
    const rect = element.getBoundingClientRect()
    return rect.left >= 0 && rect.right <= innerWidth &&
      element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
  })).toBe(true)
  await button.click()
}

test("@smoke 稼働中画面の取得失敗を未稼働と表示せず、本文の再試行で復旧する",async({page}, testInfo)=>{
  await fixture(page)
  await page.setViewportSize({ width: 320, height: 740 })
  let fail=true,failed=0
  const errors:string[]=[]
  page.on("pageerror",error=>errors.push(error.message))
  await page.route("**/player/session/active",route=>{
    if(fail&&route.request().method()==="POST"&&route.request().headers()["next-action"]){failed++;return route.fulfill(unavailable)}
    return route.continue()
  })
  await page.goto("/player/session/active")
  await expect.poll(()=>failed).toBeGreaterThan(0)
  await expect(readError(page)).toBeVisible()
  await expect(page.getByText("アクティブなセッションがありません。",{exact:true})).toHaveCount(0)
  await expect(page.getByRole("button",{name:"稼働を開始する",exact:true})).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath("active-read-error-320.png") })
  fail=false
  await clickVisible(readError(page).getByRole("button",{name:"再試行",exact:true}))
  await expect(page.getByRole("button",{name:"休憩にする",exact:true})).toBeEnabled()
  expect(errors).toEqual([])
})

for (const action of ["pause", "resume", "end"] as const) {
  test(`@smoke ${action}操作の通信失敗後に復旧して再送できる`,async({page})=>{
    const row=await fixture(page, action === "resume")
    let fail=true,failed=0
    const errors:string[]=[]
    page.on("pageerror",error=>errors.push(error.message))
    await page.route("**/player/session/active",route=>{
      if(fail&&route.request().method()==="POST"&&route.request().headers()["next-action"]&&route.request().postData()?.includes(row.sessionId)){failed++;return route.fulfill(unavailable)}
      return route.continue()
    })
    await page.goto("/player/session/active")
    const button=page.getByRole("button",{name:action === "pause" ? "休憩にする" : action === "resume" ? "プレイを再開する" : "稼働を終了する",exact:true})
    const submit=async()=>{
      await clickVisible(button)
      if(action === "end")await clickVisible(page.getByRole("dialog").getByRole("button",{name:"終了する",exact:true}))
    }
    await submit()
    await expect.poll(()=>failed).toBe(1)
    await expect(button).toBeEnabled()
    expect((await queryE2eDatabase<{status:string}>('SELECT status FROM sessions WHERE id=$1',[row.sessionId]))[0].status).toBe(action === "resume" ? "on_break" : "active")
    fail=false
    await submit()
    if(action === "end") await expect(page).toHaveURL(/\/player\/session$/)
    else await expect(page.getByRole("button",{name:action === "pause" ? "プレイを再開する" : "休憩にする",exact:true})).toBeEnabled()
    expect((await queryE2eDatabase<{status:string}>('SELECT status FROM sessions WHERE id=$1',[row.sessionId]))[0].status).toBe(action === "end" ? "completed" : action === "pause" ? "on_break" : "active")
    expect(errors).toEqual([])
  })
}

test("@smoke 休憩成立後の再取得失敗では古い操作を隠し再試行で確定状態を読む",async({page})=>{
  const row=await fixture(page)
  const errors:string[]=[]
  page.on("pageerror",error=>errors.push(error.message))
  let failReads=false,failed=0
  await page.route("**/player/session/active",async route=>{
    const request=route.request()
    if(request.method()!=="POST"||!request.headers()["next-action"])return route.continue()
    if(request.postData()?.includes(row.sessionId)){
      const response=await route.fetch();failReads=true
      return route.fulfill({response})
    }
    if(failReads&&request.postData()?.includes(row.playerId)){failed++;return route.fulfill(unavailable)}
    return route.continue()
  })
  await page.goto("/player/session/active")
  await page.getByRole("button",{name:"休憩にする",exact:true}).click()
  await expect.poll(()=>failed).toBeGreaterThan(0)
  await expect(readError(page)).toBeVisible()
  await expect(page.getByRole("button",{name:"休憩にする",exact:true})).toHaveCount(0)
  expect((await queryE2eDatabase<{status:string}>('SELECT status FROM sessions WHERE id=$1',[row.sessionId]))[0].status).toBe("on_break")
  failReads=false
  await clickVisible(readError(page).getByRole("button",{name:"再試行",exact:true}))
  await expect(page.getByRole("button",{name:"プレイを再開する",exact:true})).toBeEnabled()
  expect(errors).toEqual([])
})

for (const action of ["pause", "end"] as const) {
  test(`@smoke ${action}成立後に応答を失っても確定状態を読み直し二重送信を防ぐ`,async({page})=>{
    const row=await fixture(page)
    let responsesLost=0
    const errors:string[]=[]
    page.on("pageerror",error=>errors.push(error.message))
    await page.route("**/player/session/active",async route=>{
      const request=route.request()
      if(request.method() === "POST" && request.headers()["next-action"] && request.postData()?.includes(row.sessionId)){
        await route.fetch()
        responsesLost++
        return route.fulfill(unavailable)
      }
      return route.continue()
    })
    await page.goto("/player/session/active")
    await clickVisible(page.getByRole("button",{name:action === "pause" ? "休憩にする" : "稼働を終了する",exact:true}))
    if(action === "end")await clickVisible(page.getByRole("dialog").getByRole("button",{name:"終了する",exact:true}))
    await expect.poll(()=>responsesLost).toBe(1)
    if(action === "pause") await expect(page.getByRole("button",{name:"プレイを再開する",exact:true})).toBeEnabled()
    else await expect(page.getByText("アクティブなセッションがありません。",{exact:true})).toBeVisible()
    await expect(page.getByRole("button",{name:"休憩にする",exact:true})).toHaveCount(0)
    expect((await queryE2eDatabase<{status:string}>('SELECT status FROM sessions WHERE id=$1',[row.sessionId]))[0].status).toBe(action === "pause" ? "on_break" : "completed")
    const events=await queryE2eDatabase<{eventType:string}>('SELECT "eventType" FROM session_events WHERE "sessionId"=$1 ORDER BY "occurredAt"',[row.sessionId])
    expect(events.map(event=>event.eventType)).toEqual(["start",action === "pause" ? "break" : "end"])
    expect(errors).toEqual([])
  })
}
