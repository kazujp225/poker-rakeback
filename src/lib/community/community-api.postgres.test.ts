import { randomUUID } from "node:crypto"
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "@/generated/prisma/client"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

const bridge = vi.hoisted(() => ({ client: null as unknown as PrismaClient, actorId: "" }))
vi.mock("@/lib/db", () => ({ db: new Proxy({}, { get(_target, key) {
  const value = Reflect.get(bridge.client, key)
  return typeof value === "function" ? value.bind(bridge.client) : value
} }) }))
// 署名済みセッションだけを差し替える。requirePlayer は実DBの現在のアカウントを読む。
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: bridge.actorId, role: "player", live: true } })) }))

import { POST as linkRoute } from "@/app/api/community/v1/links/route"
import { DELETE as unlinkRoute, GET as linkStatusRoute } from "@/app/api/community/v1/links/[communityUserId]/route"
import { GET as pointsRoute } from "@/app/api/community/v1/links/[communityUserId]/points/route"
import { GET as historyRoute } from "@/app/api/community/v1/links/[communityUserId]/history/route"
import { createMyCommunityLinkCode, getMyCommunityLink, unlinkMyCommunity } from "@/lib/actions/community-link"
import { COMMUNITY_API_RATE_LIMIT } from "./rate-limit"

const databaseUrl = process.env.PAYMENT_TEST_DATABASE_URL
const BASE = "https://official.example.invalid/api/community/v1/links"
let client: PrismaClient
let apiKey: string
let playerId: string
let communityUserId: string
const DAY = 24 * 60 * 60 * 1000

function request(path: string, init: { method?: string; body?: unknown; key?: string | null } = {}) {
  const key = init.key === undefined ? apiKey : init.key
  return new Request(`${BASE}${path}`, {
    method: init.method ?? "GET",
    headers: {
      ...(key ? { authorization: `Bearer ${key}` } : {}),
      ...(init.body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: init.body === undefined ? undefined : typeof init.body === "string" ? init.body : JSON.stringify(init.body),
  })
}
const context = (id = communityUserId) => ({ params: Promise.resolve({ communityUserId: id }) })

async function createPlayer(label: string) {
  const key = `community-${label}-${randomUUID()}`
  return client.player.create({ data: { email: `${key}@example.invalid`, screenName: `表示名-${label}`, realNameAlpha: "SECRET REAL NAME", phone: "+81-90-0000-0000", passwordHash: "unused" } })
}
async function issueCode(id = playerId) {
  bridge.actorId = id
  const issued = await createMyCommunityLinkCode()
  if (!issued.success) throw new Error(issued.error)
  return issued.data
}
async function link(code: string, id = communityUserId) {
  return linkRoute(request("", { method: "POST", body: { code, communityUserId: id } }))
}
async function addEntry(data: { entryType: string; pointsDelta: number; status?: string; createdAt: Date; expiresAt?: Date | null; note?: string }) {
  return client.pointLedgerEntry.create({ data: {
    playerId, entryType: data.entryType, pointsDelta: data.pointsDelta, balanceAfter: 0,
    status: data.status ?? "approved", effectiveAt: data.createdAt, createdAt: data.createdAt,
    expiresAt: data.expiresAt === undefined ? new Date(Date.now() + 300 * DAY) : data.expiresAt, note: data.note,
  } })
}

describe.skipIf(!databaseUrl)("コミュニティ連携APIの実DB動作", () => {
  beforeAll(async () => {
    const url = new URL(databaseUrl!)
    if (url.hostname !== "127.0.0.1" || url.port !== "5433" || url.username !== "poker" || !/^\/poker_rakeback_backend_test_[a-z0-9_]+$/.test(url.pathname)) throw new Error("Dedicated local backend database required")
    client = new PrismaClient({ adapter: new PrismaPg(databaseUrl!) })
    bridge.client = client
  })
  beforeEach(async () => {
    // テストごとに別のキーを使い、利用回数の行を他のテストと共有しない。
    apiKey = `test-key-${randomUUID()}-${randomUUID()}`
    vi.stubEnv("COMMUNITY_API_KEYS", apiKey)
    playerId = (await createPlayer("A")).id
    communityUserId = `cu_${randomUUID()}`
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })
  afterAll(async () => {
    await client?.$disconnect()
  })

  test("会員番号は PB- と6桁以上の数字で、登録のたびに重複なく採番される", async () => {
    const first = await client.player.findUniqueOrThrow({ where: { id: playerId }, select: { memberNumber: true } })
    const second = await createPlayer("B")
    expect(first.memberNumber).toMatch(/^PB-\d{6,}$/)
    expect(second.memberNumber).toMatch(/^PB-\d{6,}$/)
    expect(Number(second.memberNumber.slice(3))).toBeGreaterThan(Number(first.memberNumber.slice(3)))
    await expect(client.player.update({ where: { id: playerId }, data: { memberNumber: second.memberNumber } })).rejects.toMatchObject({ code: "P2002" })
    await expect(client.$executeRaw`UPDATE "players" SET "memberNumber" = '123456' WHERE "id" = ${playerId}`).rejects.toThrow(/players_memberNumber_format_check/)
  })

  test("マイページで発行したコードをコミュニティが送ると紐づき、個人情報は返さない", async () => {
    bridge.actorId = playerId
    const before = await getMyCommunityLink()
    expect(before).toMatchObject({ success: true, data: { linked: false, linkedAt: null } })

    const issued = await issueCode()
    expect(issued.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
    expect(new Date(issued.expiresAt).getTime() - Date.now()).toBeGreaterThan(9 * 60 * 1000)
    // DBには生のコードを残さない。
    const stored = await client.communityLinkCode.findUniqueOrThrow({ where: { playerId } })
    expect(stored.codeHash).toMatch(/^[a-f0-9]{64}$/)
    expect(JSON.stringify(stored)).not.toContain(issued.code.replace("-", ""))

    const response = await link(issued.code.toLowerCase())
    expect(response.status).toBe(201)
    expect(response.headers.get("cache-control")).toBe("private, no-store")
    const body = await response.json()
    const player = await client.player.findUniqueOrThrow({ where: { id: playerId } })
    expect(body).toEqual({ memberNumber: player.memberNumber, displayName: "表示名-A", linkedAt: expect.any(String) })

    expect(await getMyCommunityLink()).toMatchObject({ success: true, data: { memberNumber: player.memberNumber, linked: true, linkedAt: body.linkedAt } })
    const status = await linkStatusRoute(request(`/${communityUserId}`), context())
    expect(status.status).toBe(200)
    expect(await status.json()).toEqual(body)
  })

  test("コードは1回しか使えず、期限切れ・再発行前のコード・でたらめなコードは同じ応答で断る", async () => {
    const first = await issueCode()
    const second = await issueCode()
    // 再発行で前のコードは無効になる。
    expect((await link(first.code)).status).toBe(404)
    expect((await link(second.code)).status).toBe(201)
    // 使用済み。別のコミュニティ会員が同じコードを送っても通らない。
    const reused = await link(second.code, `cu_${randomUUID()}`)
    expect(reused.status).toBe(404)
    expect(await reused.json()).toEqual({ error: "invalid_code", message: expect.any(String) })

    const other = await createPlayer("C")
    const expired = await issueCode(other.id)
    await client.communityLinkCode.update({ where: { playerId: other.id }, data: { expiresAt: new Date(Date.now() - 1000) } })
    const otherCommunityUser = `cu_${randomUUID()}`
    for (const code of [expired.code, "ZZZZ-ZZZZ", "bad"]) {
      const response = await link(code, otherCommunityUser)
      expect(response.status).toBe(404)
      expect((await response.json()).error).toBe("invalid_code")
    }
    expect(await client.communityLink.count({ where: { playerId: other.id } })).toBe(0)
  })

  test("同じコードを同時に送っても、紐づくのは1件だけ", async () => {
    const issued = await issueCode()
    const ids = Array.from({ length: 5 }, () => `cu_${randomUUID()}`)
    const responses = await Promise.all(ids.map((id) => link(issued.code, id)))
    expect(responses.filter((response) => response.status === 201)).toHaveLength(1)
    expect(await client.communityLink.count({ where: { playerId, unlinkedAt: null } })).toBe(1)
  })

  test("連携済みの会員・連携済みのコミュニティ会員は二重に紐づけない", async () => {
    expect((await link((await issueCode()).code)).status).toBe(201)
    // 連携済みの会員は新しいコードを発行できない。
    bridge.actorId = playerId
    expect(await createMyCommunityLinkCode()).toEqual({ success: false, error: "すでにコミュニティと連携済みです" })

    // 連携済みのコミュニティ会員に、別の会員のコードを送っても紐づかない。コードは残る。
    const other = await createPlayer("D")
    const otherCode = await issueCode(other.id)
    const conflict = await link(otherCode.code)
    expect(conflict.status).toBe(409)
    expect((await conflict.json()).error).toBe("community_user_already_linked")
    expect((await link(otherCode.code, `cu_${randomUUID()}`)).status).toBe(201)
  })

  test("会員本人が解除するとAPIから見えなくなり、履歴を残したまま再連携できる", async () => {
    expect((await link((await issueCode()).code)).status).toBe(201)
    bridge.actorId = playerId
    expect(await unlinkMyCommunity()).toEqual({ success: true, data: undefined })
    expect(await unlinkMyCommunity()).toEqual({ success: false, error: "連携が見つかりません" })
    for (const route of [linkStatusRoute, pointsRoute, historyRoute]) {
      const response = await route(request(`/${communityUserId}`), context())
      expect(response.status).toBe(404)
      expect((await response.json()).error).toBe("link_not_found")
    }

    expect((await link((await issueCode()).code)).status).toBe(201)
    const rows = await client.communityLink.findMany({ where: { playerId }, orderBy: { linkedAt: "asc" } })
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ unlinkedBy: "player", activePlayerId: null, activeCommunityUserId: null })
    expect(rows[0].unlinkedAt).toBeInstanceOf(Date)
    expect(rows[1]).toMatchObject({ unlinkedAt: null, activePlayerId: playerId, activeCommunityUserId: communityUserId })
  })

  test("コミュニティ側からも解除でき、紐づけ中と解除済みが混ざった行は作れない", async () => {
    expect((await link((await issueCode()).code)).status).toBe(201)
    const deleted = await unlinkRoute(request(`/${communityUserId}`, { method: "DELETE" }), context())
    expect(deleted.status).toBe(204)
    expect(await deleted.text()).toBe("")
    expect((await unlinkRoute(request(`/${communityUserId}`, { method: "DELETE" }), context())).status).toBe(404)
    expect(await client.communityLink.findFirstOrThrow({ where: { playerId } })).toMatchObject({ unlinkedBy: "community" })
    await expect(client.communityLink.create({ data: { playerId, communityUserId, activePlayerId: playerId } })).rejects.toThrow(/community_links_active_state_check/)
  })

  test("残高と獲得合計はマイページと同じ定義で返す", async () => {
    expect((await link((await issueCode()).code)).status).toBe(201)
    const now = Date.now()
    await addEntry({ entryType: "grant", pointsDelta: 1000, createdAt: new Date(now - 10 * DAY) })
    await addEntry({ entryType: "grant_bonus", pointsDelta: 500, status: "applied", createdAt: new Date(now - 9 * DAY) })
    // 期限切れの付与は残高に入らないが、獲得合計には入る。
    await addEntry({ entryType: "grant", pointsDelta: 200, createdAt: new Date(now - 400 * DAY), expiresAt: new Date(now - 35 * DAY) })
    // 承認待ち・却下は残高にも獲得合計にも入らない。
    await addEntry({ entryType: "grant", pointsDelta: 7000, status: "pending", createdAt: new Date(now - 8 * DAY) })
    await addEntry({ entryType: "grant", pointsDelta: 9000, status: "rejected", createdAt: new Date(now - 8 * DAY) })
    // 利用は残高だけを減らす。調整は残高に入るが、獲得合計には入らない。
    await addEntry({ entryType: "purchase", pointsDelta: -300, status: "applied", createdAt: new Date(now - 7 * DAY), expiresAt: null })
    await addEntry({ entryType: "adjust", pointsDelta: 50, status: "applied", createdAt: new Date(now - 6 * DAY) })

    const response = await pointsRoute(request(`/${communityUserId}/points`), context())
    expect(response.status).toBe(200)
    const body = await response.json()
    const player = await client.player.findUniqueOrThrow({ where: { id: playerId } })
    expect(body).toEqual({ memberNumber: player.memberNumber, displayName: "表示名-A", balance: 1250, totalEarned: 1700, asOf: expect.any(String) })
  })

  test("使いすぎて残高がマイナスの会員は、残高0として返す", async () => {
    expect((await link((await issueCode()).code)).status).toBe(201)
    await addEntry({ entryType: "grant", pointsDelta: 100, createdAt: new Date(Date.now() - 2 * DAY) })
    await addEntry({ entryType: "adjust", pointsDelta: -400, status: "applied", createdAt: new Date(Date.now() - DAY), expiresAt: null })
    const body = await (await pointsRoute(request(`/${communityUserId}/points`), context())).json()
    expect(body).toMatchObject({ balance: 0, totalEarned: 100 })
  })

  test("履歴は確定分だけを新しい順に返し、内部情報を含めず、続きを取得できる", async () => {
    expect((await link((await issueCode()).code)).status).toBe(201)
    const now = Date.now()
    const types = ["grant", "purchase", "purchase_refund", "adjust", "grant_bonus"]
    const created = []
    for (const [index, entryType] of types.entries()) {
      created.push(await addEntry({ entryType, pointsDelta: entryType === "purchase" ? -100 : 100 + index, status: "applied", createdAt: new Date(now - (10 - index) * DAY), note: "内部メモ SECRET" }))
    }
    await addEntry({ entryType: "grant", pointsDelta: 999, status: "pending", createdAt: new Date(now - DAY) })
    await addEntry({ entryType: "grant", pointsDelta: 888, status: "rejected", createdAt: new Date(now - DAY) })
    // 別の会員の履歴は混ざらない。
    const stranger = await createPlayer("E")
    const strangerEntry = await client.pointLedgerEntry.create({ data: { playerId: stranger.id, entryType: "grant", pointsDelta: 5, balanceAfter: 5, status: "approved", effectiveAt: new Date(), createdAt: new Date() } })

    const first = await historyRoute(request(`/${communityUserId}/history?limit=3`), context())
    expect(first.status).toBe(200)
    const firstBody = await first.json()
    expect(firstBody.items).toEqual([
      { id: created[4].id, occurredAt: created[4].createdAt.toISOString(), type: "earn", points: 104 },
      { id: created[3].id, occurredAt: created[3].createdAt.toISOString(), type: "adjust", points: 103 },
      { id: created[2].id, occurredAt: created[2].createdAt.toISOString(), type: "refund", points: 102 },
    ])
    expect(firstBody.nextCursor).toBe(created[2].id)
    expect(JSON.stringify(firstBody)).not.toMatch(/SECRET|note|playerId|balanceAfter/)

    const second = await (await historyRoute(request(`/${communityUserId}/history?limit=3&cursor=${firstBody.nextCursor}`), context())).json()
    expect(second).toEqual({
      items: [
        { id: created[1].id, occurredAt: created[1].createdAt.toISOString(), type: "use", points: -100 },
        { id: created[0].id, occurredAt: created[0].createdAt.toISOString(), type: "earn", points: 100 },
      ],
      nextCursor: null,
    })

    // 他人の履歴IDや不正な条件では取得できない。
    for (const query of [`cursor=${strangerEntry.id}`, "limit=0", "limit=101", "limit=abc", "cursor=%27%20OR%201"]) {
      const response = await historyRoute(request(`/${communityUserId}/history?${query}`), context())
      expect(response.status).toBe(400)
      expect((await response.json()).error).toBe("invalid_request")
    }
  })

  test("本名・電話番号・メールアドレスはどの応答にも含めない", async () => {
    const issued = await issueCode()
    const player = await client.player.findUniqueOrThrow({ where: { id: playerId } })
    const bodies = [await (await link(issued.code)).text()]
    for (const [route, path] of [[linkStatusRoute, ""], [pointsRoute, "/points"], [historyRoute, "/history"]] as const) {
      bodies.push(await (await route(request(`/${communityUserId}${path}`), context())).text())
    }
    for (const body of bodies) {
      expect(body).not.toContain("SECRET REAL NAME")
      expect(body).not.toContain("+81-90")
      expect(body).not.toContain(player.email!)
      expect(body).not.toContain(player.id)
    }
  })

  test("停止中の会員の情報は返さず、コードも使えない", async () => {
    const issued = await issueCode()
    await client.player.update({ where: { id: playerId }, data: { status: "suspended" } })
    expect((await link(issued.code)).status).toBe(404)
    await client.player.update({ where: { id: playerId }, data: { status: "active" } })
    expect((await link(issued.code)).status).toBe(201)
    await client.player.update({ where: { id: playerId }, data: { status: "suspended" } })
    for (const [route, path] of [[linkStatusRoute, ""], [pointsRoute, "/points"], [historyRoute, "/history"]] as const) {
      const response = await route(request(`/${communityUserId}${path}`), context())
      expect(response.status).toBe(403)
      expect(await response.json()).toEqual({ error: "member_inactive", message: expect.any(String) })
    }
  })

  test("APIキーが無い・違う・未設定のリクエストは、DBの情報に触れる前に断る", async () => {
    expect((await link((await issueCode()).code)).status).toBe(201)
    for (const key of [null, "wrong-key-wrong-key-wrong-key-wrong-key"]) {
      for (const response of [
        await pointsRoute(request(`/${communityUserId}/points`, { key }), context()),
        await historyRoute(request(`/${communityUserId}/history`, { key }), context()),
        await linkStatusRoute(request(`/${communityUserId}`, { key }), context()),
        await unlinkRoute(request(`/${communityUserId}`, { method: "DELETE", key }), context()),
        await linkRoute(request("", { method: "POST", key, body: { code: "ABCD-2345", communityUserId } })),
      ]) {
        expect(response.status).toBe(401)
        expect(response.headers.get("www-authenticate")).toBe("Bearer")
        expect(await response.json()).toEqual({ error: "unauthorized", message: expect.any(String) })
      }
    }
    // 断られた解除は実行されていない。
    expect(await client.communityLink.count({ where: { playerId, unlinkedAt: null } })).toBe(1)

    vi.stubEnv("COMMUNITY_API_KEYS", "")
    const closed = await pointsRoute(request(`/${communityUserId}/points`), context())
    expect(closed.status).toBe(503)
    expect((await closed.json()).error).toBe("not_configured")
  })

  test("形式の合わないリクエストは400で断る", async () => {
    for (const body of ["not json", "[]", "null", { code: "ABCD-2345" }, { code: 12345678, communityUserId }, { code: "ABCD-2345", communityUserId: "bad id!" }, { code: "ABCD-2345", communityUserId: "x".repeat(129) }, { code: "x".repeat(3000), communityUserId }]) {
      const response = await linkRoute(request("", { method: "POST", body }))
      expect(response.status).toBe(400)
      expect((await response.json()).error).toBe("invalid_request")
    }
    expect((await pointsRoute(request("/bad%20id/points"), context("bad id"))).status).toBe(400)
  })

  test("1分あたりの上限を超えると429で断り、時間が経つと再び使える。キーごとに別々に数える", async () => {
    expect((await link((await issueCode()).code)).status).toBe(201)
    const call = () => pointsRoute(request(`/${communityUserId}/points`), context())
    // 紐づけで1回使っているので、残りは上限-1回。
    const allowed = await Promise.all(Array.from({ length: COMMUNITY_API_RATE_LIMIT - 1 }, call))
    expect(allowed.every((response) => response.status === 200)).toBe(true)
    expect(allowed.map((response) => Number(response.headers.get("x-ratelimit-remaining"))).sort((a, b) => a - b)[0]).toBe(0)

    const blocked = await call()
    expect(blocked.status).toBe(429)
    expect(await blocked.json()).toEqual({ error: "rate_limited", message: expect.any(String) })
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThanOrEqual(1)
    expect(Number(blocked.headers.get("retry-after"))).toBeLessThanOrEqual(60)
    expect(blocked.headers.get("x-ratelimit-limit")).toBe(String(COMMUNITY_API_RATE_LIMIT))

    // 別のキーは影響を受けない。
    const otherKey = `other-key-${randomUUID()}-${randomUUID()}`
    vi.stubEnv("COMMUNITY_API_KEYS", `${apiKey},${otherKey}`)
    expect((await pointsRoute(request(`/${communityUserId}/points`, { key: otherKey }), context())).status).toBe(200)
    expect((await call()).status).toBe(429)

    // 1分経過後は数え直す。
    await client.$executeRaw`UPDATE "community_api_rate_limits" SET "windowStartedAt" = "windowStartedAt" - interval '61 seconds'`
    const reopened = await call()
    expect(reopened.status).toBe(200)
    expect(reopened.headers.get("x-ratelimit-remaining")).toBe(String(COMMUNITY_API_RATE_LIMIT - 1))
  })

  test("確認コードの発行は1時間に10回までで、発行できるのは本人のコードだけ", async () => {
    for (let index = 0; index < 10; index += 1) await issueCode()
    bridge.actorId = playerId
    expect(await createMyCommunityLinkCode()).toEqual({ success: false, error: "確認コードの発行回数が多すぎます。しばらく待ってからもう一度お試しください" })
    // 別の会員は影響を受けない。
    const other = await createPlayer("F")
    await issueCode(other.id)
    // 1時間経過後は再び発行できる。
    await client.communityLinkCode.update({ where: { playerId }, data: { windowStartedAt: new Date(Date.now() - 61 * 60 * 1000) } })
    await issueCode()
    expect(await client.communityLinkCode.findUniqueOrThrow({ where: { playerId } })).toMatchObject({ issueCount: 1 })
  })
})
