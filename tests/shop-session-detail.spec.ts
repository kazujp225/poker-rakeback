import { randomUUID } from "node:crypto"
import { expect, test, type Page } from "@playwright/test"
import { E2E_IDS, blockExternalBrowserRequests, e2eEmail, loginAsQaUser, queryE2eDatabase } from "./e2e-helpers"

async function fixture() {
  const playerId = `qa-detail-${randomUUID()}`, id = randomUUID()
  const note = `QA-${"session-adjustment-reference-".repeat(8)}`
  await queryE2eDatabase('INSERT INTO players (id,email,"screenName","realNameAlpha","passwordHash","updatedAt") SELECT $1,$2,$3,$4,"passwordHash",NOW() FROM players WHERE id=$5', [playerId,e2eEmail(playerId),"QA detail","QA PLAYER",E2E_IDS.player[0]])
  await queryE2eDatabase('INSERT INTO sessions (id,"playerId","roomId",status,"startedAt","endedAt","totalPlayMinutes","totalBreakMinutes","updatedAt") VALUES ($1,$2,$3,$4,NOW(),NOW(),80,40,NOW())',[id,playerId,"qa-e2e-room","completed"])
  for (const [status,entryType,delta,label] of [["approved","grant",250,note],["applied","adjust",-125,"QA correction"],["pending","grant_bonus",50,"QA pending"],["rejected","grant",25,"QA rejected"]] as const) {
    await queryE2eDatabase('INSERT INTO point_ledger_entries (id,"playerId","relatedSessionId","entryType","pointsDelta","balanceAfter",status,"effectiveAt",note,"updatedAt") VALUES ($1,$2,$3,$4,$5,0,$6,NOW(),$7,NOW())',[randomUUID(),playerId,id,entryType,delta,status,label])
  }
  return { id, note }
}
async function login(page: Page) {
  await blockExternalBrowserRequests(page)
  await page.route("https://fonts.googleapis.com/**",route=>route.fulfill({contentType:"text/css",body:""}))
  await loginAsQaUser(page,e2eEmail(E2E_IDS.shopStaff[0]))
  await page.waitForURL("**/shop/dashboard")
  await expect(page.getByRole("heading",{name:"フロア管理"})).toBeVisible()
}

test("@smoke セッション詳細で承認と減算を正しく表示し320pxでも明細が欠けない",async({page},testInfo)=>{
  const row=await fixture()
  await login(page)
  await page.goto(`/shop/sessions/${row.id}`)
  const card=page.getByRole("heading",{name:"このセッションのポイント付与情報",exact:true}).locator("..")
  const history=page.getByRole("heading",{name:"このプレイヤーの過去のポイント付与履歴",exact:true}).locator("..")
  await expect(card).toBeVisible()
  await expect.soft(card.getByText("承認済み",{exact:true})).toHaveCount(1)
  await expect.soft(history.getByText("承認済み",{exact:true})).toHaveCount(1)
  await expect.soft(card.getByText("-125 pt",{exact:true})).toHaveCount(1)
  await expect(card.getByText("承認待ち",{exact:true})).toHaveCount(1)
  await expect.soft(card.getByText("却下",{exact:true})).toHaveCount(1)
  await expect(card.getByText("反映済み",{exact:true})).toHaveCount(1)
  await expect(card.getByText("+250 pt",{exact:true})).toHaveCount(1)
  for(const width of [page.viewportSize()!.width,320]) {
    await page.setViewportSize({width,height:900})
    for(const section of [card,history]) {
      const note=section.getByText(row.note,{exact:false})
      await note.scrollIntoViewIfNeeded()
      for (const amount of await section.getByText(/^[+-]?\d[\d,]* pt$/).all()) {
        expect(await amount.evaluate(element => element.getBoundingClientRect().height)).toBeLessThanOrEqual(30)
      }
      const metrics=await section.evaluate(element=>({
        viewport:innerWidth,
        boxes:[...element.querySelectorAll("div,span")].map(child=>{const r=child.getBoundingClientRect();return {left:r.left,right:r.right,scroll:child.scrollWidth,client:child.clientWidth}}),
      }))
      expect.soft(metrics.boxes.filter(box=>box.left< -1||box.right>metrics.viewport+1||box.scroll>box.client+1)).toEqual([])
    }
    await card.scrollIntoViewIfNeeded()
    await page.screenshot({path:testInfo.outputPath(`detail-ledger-${width}.png`)})
  }
})

test("@smoke セッション詳細の取得失敗から画面内で再試行できる",async({page},testInfo)=>{
  const row=await fixture()
  await login(page)
  let fail=true
  await page.route("**/api/sessions/shop-detail*",route=>fail?route.fulfill({status:503,contentType:"application/json",body:'{"error":"QA unavailable"}'}):route.continue())
  await page.goto(`/shop/sessions/${row.id}`)
  const alert=page.getByRole("alert").filter({hasText:"セッション詳細を表示できません"})
  await expect(alert).toBeVisible()
  await expect(page.getByRole("heading",{name:"プレイヤー情報",exact:true})).toHaveCount(0)
  await expect(page.getByRole("button",{name:"強制終了",exact:true})).toHaveCount(0)
  const retry=page.getByRole("button",{name:"再試行",exact:true})
  await retry.click({trial:true})
  await expect.poll(()=>retry.evaluate(element=>{const r=element.getBoundingClientRect();return element.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})).toBe(true)
  await page.screenshot({path:testInfo.outputPath("detail-error.png")})
  fail=false
  await retry.click()
  await expect(page.getByRole("heading",{name:"プレイヤー情報",exact:true})).toBeVisible()
  await expect(alert).toHaveCount(0)
  await page.getByRole("link",{name:"一覧へ戻る",exact:true}).click()
  await expect(page).toHaveURL(/\/shop\/sessions$/)
})
