import { randomUUID } from "node:crypto"
import pg from "pg"
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "@/generated/prisma/client"
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

const bridge = vi.hoisted(() => ({ client: null as unknown as PrismaClient, actorId: "", role: "player" }))
vi.mock("@/lib/db", () => ({ db: new Proxy({}, { get(_target, key) {
  const value = Reflect.get(bridge.client, key)
  return typeof value === "function" ? value.bind(bridge.client) : value
} }) }))
vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: vi.fn(async () => ({ id: bridge.actorId, role: bridge.role })),
  requireAdmin: vi.fn(), requireShopStaff: vi.fn(), requireShopContext: vi.fn(), requireRole: vi.fn(),
}))
import { endSession, reportSeatConflict } from "./sessions"

const databaseUrl = process.env.TABLE_TEST_DATABASE_URL
const applicationName = `report-test-${randomUUID()}`
let client: PrismaClient
let pool: pg.Pool
let fixture: Awaited<ReturnType<typeof createFixture>>

async function createFixture() {
  const key = `report-${randomUUID()}`
  const country = await client.country.upsert({ where: { code: "JP" }, create: { code: "JP", name: "QA Japan", timezone: "Asia/Tokyo", currencyCode: "JPY" }, update: {} })
  const room = await client.pokerRoom.create({ data: { name: key, countryId: country.id } })
  const players = await Promise.all([0, 1, 2].map(index => client.player.create({ data: { email: `${key}-${index}@example.invalid`, screenName: key, realNameAlpha: "QA PLAYER", passwordHash: "test-hash" } })))
  const rate = await client.rateOption.create({ data: { roomId: room.id, label: "1/2", amountMinor: 200, currencyCode: "JPY" } })
  const table = await client.pokerTable.create({ data: { roomId: room.id, name: key, seatCount: 3, rateOptionId: rate.id } })
  const otherTable = await client.pokerTable.create({ data: { roomId: room.id, name: `${key}-other`, seatCount: 3, rateOptionId: rate.id } })
  const session = await client.session.create({ data: { playerId: players[0].id, roomId: room.id, currentTableId: table.id, currentSeatNo: 1, status: "active", startedAt: new Date(Date.now() - 60_000), currentRateLabel: "1/2", currentRateAmountMinor: 200, currentCurrencyCode: "JPY" } })
  await client.sessionEvent.create({ data: { sessionId: session.id, eventType: "start", occurredAt: session.startedAt, performedByActorType: "player", performedByActorId: players[0].id } })
  return { room, players, table, otherTable, session }
}
const input = () => ({ sessionId: fixture.session.id, tableId: fixture.table.id, seatNo: 1 })
const reports = () => client.sessionEvent.findMany({ where: { sessionId: fixture.session.id, eventType: "seat_conflict_report" } })
async function waitingFor(blockerPid: number, count = 1) {
  // Observe real database lock waits; do not infer concurrency from sleeps.
  await expect.poll(async () => (await pool.query("SELECT 1 FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock' AND ($2=ANY(pg_blocking_pids(pid)) OR EXISTS (SELECT 1 FROM pg_stat_activity b WHERE b.pid=ANY(pg_blocking_pids(pg_stat_activity.pid)) AND $2=ANY(pg_blocking_pids(b.pid))))", [applicationName, blockerPid])).rowCount, { timeout: 2000 }).toBe(count)
}

describe.skipIf(!databaseUrl)("終了押し忘れ報告の実DB競合", () => {
  beforeAll(async () => {
    const url = new URL(databaseUrl!)
    if (url.hostname !== "127.0.0.1" || url.port !== "5433" || url.username !== "poker" || !/^\/poker_rakeback_backend_test_[a-z0-9_]+$/.test(url.pathname)) throw new Error("Dedicated local backend database required")
    pool = new pg.Pool({ connectionString: databaseUrl, application_name: applicationName, max: 8 })
    client = new PrismaClient({ adapter: new PrismaPg(pool) })
    const [actual] = await client.$queryRaw<Array<{ name: string; actor: string; port: number }>>`SELECT current_database() AS name, current_user AS actor, inet_server_port() AS port`
    expect(actual).toEqual({ name: url.pathname.slice(1), actor: "poker", port: 5432 })
  })
  beforeEach(async () => {
    bridge.client = client
    fixture = await createFixture()
    bridge.actorId = fixture.players[1].id
    bridge.role = "player"
  })
  afterAll(async () => { await client?.$disconnect(); await pool?.end() })

  test.each(["active", "on_break"])("%sの他プレイヤーの席を一度報告できる", async status => {
    await client.session.update({ where: { id: fixture.session.id }, data: { status } })
    expect((await reportSeatConflict(input())).success).toBe(true)
    expect(await reports()).toMatchObject([{ sessionId: fixture.session.id, tableId: fixture.table.id, seatNo: 1, performedByActorType: "player", performedByActorId: fixture.players[1].id }])
    expect(await reportSeatConflict(input())).toEqual({ success: false, error: "この席の押し忘れはすでに店舗へ報告済みです" })
    expect(await reports()).toHaveLength(1)
  })

  test.each(["same-player", "different-players"])("%sの同時報告は1イベントだけ作成する", async actors => {
    const blocker = await pool.connect()
    const pending: ReturnType<typeof reportSeatConflict>[] = []
    try {
      await blocker.query("BEGIN")
      const { rows: [owner] } = await blocker.query("SELECT pg_backend_pid() AS pid")
      await blocker.query('SELECT id FROM sessions WHERE id=$1 FOR UPDATE', [fixture.session.id])
      pending.push(reportSeatConflict(input()))
      if (actors === "different-players") bridge.actorId = fixture.players[2].id
      pending.push(reportSeatConflict(input()))
      await waitingFor(owner.pid, 2)
      await blocker.query("COMMIT")
      const results = await Promise.all(pending)
      expect(results.filter(result => result.success)).toHaveLength(1)
      expect(results.filter(result => !result.success)).toEqual([{ success: false, error: "この席の押し忘れはすでに店舗へ報告済みです" }])
      expect(await reports()).toHaveLength(1)
    } finally {
      await blocker.query("ROLLBACK")
      await Promise.allSettled(pending)
      blocker.release()
    }
  })

  test.each(["completed", "force_closed", "different-table", "different-seat"])("報告のロック待ち中に%sとなった元の席には報告を残さない", async transition => {
    const blocker = await pool.connect()
    let pending: ReturnType<typeof reportSeatConflict> | undefined
    try {
      await blocker.query("BEGIN")
      const { rows: [owner] } = await blocker.query("SELECT pg_backend_pid() AS pid")
      await blocker.query('SELECT id FROM sessions WHERE id=$1 FOR UPDATE', [fixture.session.id])
      pending = reportSeatConflict(input())
      await waitingFor(owner.pid)
      if (transition === "different-table") await blocker.query('UPDATE sessions SET "currentTableId"=$1 WHERE id=$2', [fixture.otherTable.id, fixture.session.id])
      else if (transition === "different-seat") await blocker.query('UPDATE sessions SET "currentSeatNo"=2 WHERE id=$1', [fixture.session.id])
      else await blocker.query('UPDATE sessions SET status=$1,"endedAt"=NOW() WHERE id=$2', [transition, fixture.session.id])
      await blocker.query("COMMIT")
      expect(await pending).toEqual({ success: false, error: "この席はすでに解放されています。画面を更新してください" })
      expect(await reports()).toHaveLength(0)
    } finally {
      await blocker.query("ROLLBACK")
      if (pending) await pending
      blocker.release()
    }
  })

  test("報告が先行したときは履歴保存を待ってから正常に終了できる", async () => {
    let release!: () => void, reached!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    const paused = new Promise<void>(resolve => { reached = resolve })
    bridge.client = client.$extends({ query: { sessionEvent: { async create({ args, query }) {
      if (args.data.eventType === "seat_conflict_report") { reached(); await gate }
      return query(args)
    } } } }) as unknown as PrismaClient
    let closing: ReturnType<typeof endSession> | undefined
    const reporting = reportSeatConflict(input())
    try {
      await Promise.race([paused, reporting.then(() => { throw new Error("Report did not reach event creation") })])
      bridge.actorId = fixture.players[0].id
      closing = endSession(fixture.session.id)
      await expect.poll(async () => (await pool.query("SELECT 1 FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'", [applicationName])).rowCount, { timeout: 2000 }).toBeGreaterThan(0)
      release()
      expect((await reporting).success).toBe(true)
      expect((await closing).success).toBe(true)
      const session = await client.session.findUniqueOrThrow({ where: { id: fixture.session.id }, include: { events: true } })
      expect(session.status).toBe("completed")
      expect(session.events.map(event => event.eventType).sort()).toEqual(["end", "seat_conflict_report", "start"])
    } finally {
      release()
      await Promise.allSettled([reporting, ...(closing ? [closing] : [])])
      bridge.client = client
    }
  })

  test.each(["admin", "shop_staff"])("%sは報告を作成できない", async role => {
    bridge.role = role
    expect(await reportSeatConflict(input())).toEqual({ success: false, error: "プレイヤーのみ報告できます" })
    expect(await reports()).toHaveLength(0)
  })

  test("自身の席を報告できない", async () => {
    bridge.actorId = fixture.players[0].id
    expect((await reportSeatConflict(input())).success).toBe(false)
    expect(await reports()).toHaveLength(0)
  })

  test.each(["missing-session", "wrong-table", "wrong-seat", "invalid-seat"])("%sは報告を作成できない", async invalid => {
    const value = input()
    if (invalid === "missing-session") value.sessionId = randomUUID()
    if (invalid === "wrong-table") value.tableId = fixture.otherTable.id
    if (invalid === "wrong-seat") value.seatNo = 2
    if (invalid === "invalid-seat") value.seatNo = 0
    expect((await reportSeatConflict(value)).success).toBe(false)
    expect(await reports()).toHaveLength(0)
  })
})
