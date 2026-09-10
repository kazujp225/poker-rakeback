import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

test("@smoke 店舗が休憩中セッションを強制終了しても休憩をプレイ時間に含めない", async ({ page }, testInfo) => {
  const playerId = `qa-close-${randomUUID()}`, id = randomUUID()
  const startedAt = new Date(Date.now() - 90 * 60_000)
  const breakAt = new Date(startedAt.getTime() + 60 * 60_000)
  await queryE2eDatabase('INSERT INTO players (id,email,"screenName","realNameAlpha","passwordHash","updatedAt") SELECT $1,$2,$3,$4,"passwordHash",NOW() FROM players WHERE id=$5', [playerId,e2eEmail(playerId),"QA force close","QA PLAYER",E2E_IDS.player[0]])
  await queryE2eDatabase('INSERT INTO sessions (id,"playerId","roomId",status,"startedAt","updatedAt") VALUES ($1,$2,$3,$4,$5,NOW())', [id,playerId,"qa-e2e-room","on_break",startedAt.toISOString()])
  for (const [type, time] of [["start",startedAt],["break",breakAt]] as const) {
    await queryE2eDatabase('INSERT INTO session_events (id,"sessionId","eventType","occurredAt","performedByActorType","performedByActorId") VALUES ($1,$2,$3,$4,$5,$6)',[randomUUID(),id,type,time.toISOString(),"player",playerId])
  }
  await blockExternalBrowserRequests(page)
  await page.route("https://fonts.googleapis.com/**",route=>route.fulfill({contentType:"text/css",body:""}))
  await loginAsQaUser(page,e2eEmail(E2E_IDS.shopStaff[0]))
  await page.waitForURL("**/shop/dashboard")
  await expect(page.getByRole("heading",{name:"フロア管理"})).toBeVisible()
  const errors: string[] = []
  page.on("pageerror",error=>errors.push(error.message))
  await page.goto(`/shop/sessions/${id}`)
  await page.getByRole("button",{name:"強制終了",exact:true}).click()
  const dialog=page.getByRole("dialog",{name:"セッションを強制終了しますか？",exact:true})
  await expect(dialog).toBeVisible()
  const confirm=dialog.getByRole("button",{name:"強制終了",exact:true})
  await confirm.click({trial:true})
  await expect.poll(()=>confirm.evaluate(element=>{const r=element.getBoundingClientRect();return element.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})).toBe(true)
  await page.screenshot({path:testInfo.outputPath("force-close-confirm.png")})
  await confirm.click()
  await expect(page.getByRole("heading",{name:"プレイヤー情報",exact:true})).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText("強制終了",{exact:true}).first()).toBeVisible()
  await expect(page.getByRole("button",{name:"強制終了",exact:true})).toHaveCount(0)
  const [actual]=await queryE2eDatabase<{ status:string; endedAt:Date; totalPlayMinutes:number; totalBreakMinutes:number; endedByActorType:string }>(`SELECT status,("endedAt" AT TIME ZONE 'UTC') AS "endedAt","totalPlayMinutes","totalBreakMinutes","endedByActorType" FROM sessions WHERE id=$1`,[id])
  expect(actual.status).toBe("force_closed")
  expect(actual.endedByActorType).toBe("shop_staff")
  expect(actual.totalPlayMinutes).toBe(60)
  expect(actual.totalBreakMinutes).toBe(Math.floor((new Date(actual.endedAt).getTime()-breakAt.getTime())/60_000))
  const events=await queryE2eDatabase<{ eventType:string }>('SELECT "eventType" FROM session_events WHERE "sessionId"=$1 ORDER BY "occurredAt"',[id])
  expect(events.map(event=>event.eventType)).toEqual(["start","break","force_end"])
  expect(errors).toEqual([])
  await page.screenshot({path:testInfo.outputPath("force-close-completed.png")})
})
