import { randomUUID } from "node:crypto"
import pg from "pg"
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "@/generated/prisma/client"
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

const bridge = vi.hoisted(() => ({ client: null as unknown as PrismaClient, adminId: "", staffId: "", roomId: "" }))
vi.mock("@/lib/db", () => ({ db: new Proxy({}, { get(_target, key) {
  const value = Reflect.get(bridge.client, key)
  return typeof value === "function" ? value.bind(bridge.client) : value
} }) }))
vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: vi.fn(async () => ({ id: bridge.adminId, role: "admin" })),
  requireAdmin: vi.fn(async () => ({ id: bridge.adminId, role: "admin" })),
  requireShopStaff: vi.fn(async () => ({ id: bridge.staffId, role: "shop_staff", scopeId: bridge.roomId })),
  requireShopContext: vi.fn(async () => ({ id: bridge.adminId, role: "admin" })),
  requireRole: vi.fn(async () => ({ id: bridge.adminId, role: "admin" })),
}))
import { archiveTable, createTableWithRateLabel, deleteTable, updateTable, updateTableWithRateLabel } from "./master"
import { addSeatToTable, changeSeat, endSession, forceEndSession, pauseSession, resumeSession, getPlayerSessionHistory, removeSeatFromTable, startSession } from "./sessions"

const databaseUrl = process.env.TABLE_TEST_DATABASE_URL
let client: PrismaClient
let pool: pg.Pool
const applicationName = `table-test-${randomUUID()}`
let fixture: Awaited<ReturnType<typeof createFixture>>

async function createFixture() {
  const key = `table-${randomUUID()}`
  const country = await client.country.upsert({ where: { code: "JP" }, create: { code: "JP", name: "QA Japan", timezone: "Asia/Tokyo", currencyCode: "JPY" }, update: {} })
  const room = await client.pokerRoom.create({ data: { name: key, countryId: country.id } })
  const admin = await client.admin.create({ data: { email: `${key}-admin@example.invalid`, name: key, passwordHash: "test-hash" } })
  const staff = await client.shopStaff.create({ data: { email: `${key}-staff@example.invalid`, name: key, passwordHash: "test-hash", roomId: room.id, mustChangePassword: false } })
  const player = await client.player.create({ data: { email: `${key}@example.invalid`, screenName: key, realNameAlpha: "QA PLAYER", passwordHash: "test-hash" } })
  const rate = await client.rateOption.create({ data: { roomId: room.id, label: key, amountMinor: 100, currencyCode: "JPY" } })
  const table = await client.pokerTable.create({ data: { roomId: room.id, name: key, seatCount: 3, rateOptionId: rate.id } })
  const source = await client.pokerTable.create({ data: { roomId: room.id, name: `${key}-source`, seatCount: 3, rateOptionId: rate.id } })
  return { room, admin, staff, player, table, source, rate }
}

async function occupy(status = "active", tableId = fixture.table.id, seatNo = 3) {
  return client.session.create({ data: { playerId: fixture.player.id, roomId: fixture.room.id, currentTableId: tableId, currentSeatNo: seatNo, status, startedAt: new Date(Date.now() - 1000), currentRateLabel: fixture.rate.label, currentRateAmountMinor: 100, currentCurrencyCode: "JPY" } })
}

describe.skipIf(!databaseUrl)("テーブルと稼働座席の実DB整合性", () => {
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
    bridge.adminId = fixture.admin.id
    bridge.staffId = fixture.staff.id
    bridge.roomId = fixture.room.id
  })
  afterAll(async () => { await client?.$disconnect(); await pool?.end() })

  test.each([[NaN, 10], [Infinity, 10], [-Infinity, 10], [1.9, 1], [20, 11]])("履歴件数%sでも実DBを不正なLIMITで呼ばず、期待する件数を返す", async (limit, expected) => {
    const now = Date.now()
    await client.session.createMany({ data: Array.from({ length: 11 }, (_, index) => ({
      playerId: fixture.player.id, roomId: fixture.room.id, currentTableId: fixture.table.id,
      currentSeatNo: 1, status: "completed", startedAt: new Date(now - (index + 2) * 60_000),
      endedAt: new Date(now - (index + 1) * 60_000), totalPlayMinutes: 1, totalBreakMinutes: 0,
      currentRateLabel: fixture.rate.label, currentRateAmountMinor: 100, currentCurrencyCode: "JPY",
    })) })
    const history = await getPlayerSessionHistory(fixture.player.id, limit)
    expect(history).toHaveLength(expected)
    expect(history.every(session => session.playerId === fixture.player.id)).toBe(true)
    expect(history.map(session => session.startedAt.getTime())).toEqual(
      Array.from({ length: expected }, (_, index) => now - (index + 2) * 60_000),
    )
  });

  test.each(["active", "on_break"])("%sの使用中座席を失う席数変更は両更新経路で拒否する", async status => {
    await occupy(status)
    expect((await updateTable(fixture.table.id, fixture.room.id, { seatCount: 2 })).success).toBe(false)
    expect((await updateTableWithRateLabel(fixture.table.id, fixture.room.id, { seatCount: 2 })).success).toBe(false)
    expect((await client.pokerTable.findUniqueOrThrow({ where: { id: fixture.table.id } })).seatCount).toBe(3)
  })

  test.each(["active", "on_break"])("%sのテーブルを削除・非表示にできない", async status => {
    const session = await occupy(status)
    expect((await deleteTable(fixture.table.id, fixture.room.id)).success).toBe(false)
    expect((await archiveTable(fixture.table.id, fixture.room.id)).success).toBe(false)
    expect((await updateTable(fixture.table.id, fixture.room.id, { status: "archived" })).success).toBe(false)
    expect((await client.session.findUniqueOrThrow({ where: { id: session.id } })).currentTableId).toBe(fixture.table.id)
    expect((await client.pokerTable.findUniqueOrThrow({ where: { id: fixture.table.id } })).status).toBe("active")
  })

  test("不明IDや別店舗の更新を成功扱いにしない", async () => {
    expect((await updateTable("missing-table", fixture.room.id, { name: "updated" })).success).toBe(false)
    expect((await updateTable(fixture.table.id, "different-room", { name: "updated" })).success).toBe(false)
  })

  test("使用中の席を維持する編集はでき、空のテーブルは削除できる", async () => {
    await occupy("on_break", fixture.table.id, 2)
    expect((await updateTable(fixture.table.id, fixture.room.id, { seatCount: 2, name: "renamed" })).success).toBe(true)
    expect((await updateTableWithRateLabel(fixture.table.id, fixture.room.id, { seatCount: 4 })).success).toBe(true)
    expect((await deleteTable(fixture.source.id, fixture.room.id)).success).toBe(true)
    expect(await client.pokerTable.findUnique({ where: { id: fixture.source.id } })).toBeNull()
  })

  test("増席は上限まで可能で、削除済みテーブルは成功扱いにしない", async () => {
    await client.pokerTable.update({ where: { id: fixture.table.id }, data: { seatCount: 19 } })
    expect(await addSeatToTable(fixture.table.id)).toEqual({ success: true, data: { seatCount: 20 } })
    expect((await addSeatToTable(fixture.table.id)).success).toBe(false)
    await deleteTable(fixture.source.id, fixture.room.id)
    expect((await addSeatToTable(fixture.source.id)).success).toBe(false)
  })

  test.each(["active", "on_break"])("%sの席移動の直前に終了したら、移動も移動イベントも残さない", async status => {
    const session = await occupy(status, fixture.source.id, 1)
    await client.sessionEvent.create({ data: {
      sessionId: session.id, eventType: "start", occurredAt: session.startedAt,
      tableId: fixture.source.id, seatNo: 1, performedByActorType: "admin", performedByActorId: fixture.admin.id,
    } })
    let release!: () => void
    let reached!: () => void
    const paused = new Promise<void>(resolve => { reached = resolve })
    const resume = new Promise<void>(resolve => { release = resolve })
    bridge.client = client.$extends({ query: { session: { async updateMany({ args, query }) {
      if (args.data.currentTableId === fixture.table.id) { reached(); await resume }
      return query(args)
    } } } }) as unknown as PrismaClient
    const moving = changeSeat({ sessionId: session.id, tableId: fixture.table.id, seatNo: 2 })
    try {
      await Promise.race([paused, moving.then(() => { throw new Error("Move did not reach the update") })])
      expect((await endSession(session.id)).success).toBe(true)
      release()
      expect(await moving).toEqual({ success: false, error: "終了済みのセッションです" })
      const actual = await client.session.findUniqueOrThrow({ where: { id: session.id }, include: { events: true } })
      expect(actual.status).toBe("completed")
      expect(actual.currentTableId).toBe(fixture.source.id)
      expect(actual.events.map(event => event.eventType).sort()).toEqual(["end", "start"])
    } finally {
      release()
      await moving
      bridge.client = client
    }
  })

  test("レートを追加した後でテーブル更新が失敗しても、レートとテーブルを巻き戻す", async () => {
    const label = `qa-${randomUUID().slice(0, 8)}`
    bridge.client = client.$extends({ query: { pokerTable: { async update({ args, query }) {
      await query(args)
      throw new Error("private database failure details")
    } } } }) as unknown as PrismaClient
    expect(await updateTableWithRateLabel(fixture.table.id, fixture.room.id, { seatCount: 4, rateLabel: label, rateAmounts: { [label]: 200 } })).toEqual({ success: false, error: "テーブルの更新に失敗しました" })
    expect(await client.rateOption.count({ where: { roomId: fixture.room.id, label } })).toBe(0)
    expect((await client.pokerTable.findUniqueOrThrow({ where: { id: fixture.table.id } })).seatCount).toBe(3)
  })

  test("新しいレートを作った後でテーブル作成が失敗しても、レートを残さない", async () => {
    const label = `qa-${randomUUID().slice(0, 8)}`
    const name = `qa-create-${randomUUID().slice(0, 8)}`
    bridge.client = client.$extends({ query: { pokerTable: { async create({ args, query }) {
      await query(args)
      throw new Error("private database failure details")
    } } } }) as unknown as PrismaClient
    expect(await createTableWithRateLabel({
      roomId: fixture.room.id,
      name,
      seatCount: 4,
      sortOrder: 99,
      rateLabels: [label],
      rateAmounts: { [label]: 200 },
    })).toEqual({ success: false, error: "テーブルの作成に失敗しました" })
    expect(await client.rateOption.count({ where: { roomId: fixture.room.id, label } })).toBe(0)
    expect(await client.pokerTable.count({ where: { roomId: fixture.room.id, name } })).toBe(0)
  })

  const closeRaces = ["end", "forceEnd"].flatMap(close => ["pause", "resume"].map(transition => ({ close, transition })))
  test.each(closeRaces)("$close 終了のロック待ち中に $transition が確定しても最新履歴で集計する", async ({ close, transition }) => {
    const blocker = await pool.connect()
    vi.useFakeTimers({ toFake: ["Date"] })
    const now = new Date("2026-09-10T12:00:00Z")
    vi.setSystemTime(now)
    let closing: ReturnType<typeof endSession> | undefined
    try {
      const promotion = await client.contentItem.create({ data: { title: `QA close ${randomUUID()}` } })
      const mission = await client.unapprovedPointAllocation.create({ data: {
        playerId: fixture.player.id, promotionId: promotion.id, totalPoints: 200,
        remainingPoints: 200, pointsPerHour: 100, requiredHours: 2,
      } })
      const startedAt = new Date(now.getTime() - (transition === "pause" ? 60 : 90) * 60_000)
      const session = await client.session.create({ data: {
        playerId: fixture.player.id, roomId: fixture.room.id, currentTableId: fixture.table.id,
        currentSeatNo: 1, status: transition === "pause" ? "active" : "on_break", startedAt,
        currentRateLabel: fixture.rate.label, currentRateAmountMinor: 100, currentCurrencyCode: "JPY",
      } })
      await client.sessionEvent.create({ data: { sessionId: session.id, eventType: "start", occurredAt: startedAt, performedByActorType: "admin", performedByActorId: fixture.admin.id } })
      if (transition === "resume") await client.sessionEvent.create({ data: { sessionId: session.id, eventType: "break", occurredAt: new Date(now.getTime() - 30 * 60_000), performedByActorType: "admin", performedByActorId: fixture.admin.id } })
      await blocker.query("BEGIN")
      const { rows: [owner] } = await blocker.query("SELECT pg_backend_pid() AS pid")
      await blocker.query('SELECT id FROM players WHERE id = $1 FOR UPDATE', [fixture.player.id])
      closing = close === "end" ? endSession(session.id) : forceEndSession(session.id)
      await expect.poll(async () => (await pool.query("SELECT 1 FROM pg_stat_activity WHERE application_name = $1 AND $2 = ANY(pg_blocking_pids(pid))", [applicationName, owner.pid])).rowCount, { timeout: 2000 }).toBeGreaterThan(0)
      expect((await (transition === "pause" ? pauseSession(session.id) : resumeSession(session.id))).success).toBe(true)
      const transitionEvent = await client.sessionEvent.findFirstOrThrow({ where: { sessionId: session.id, eventType: transition === "pause" ? "break" : "resume" }, orderBy: { occurredAt: "desc" } })
      // Dateだけを置き換え、DB待機の実タイマーは維持する。保存時刻を基準に
      // 30分1秒進め、実クエリの数msで分の切捨て境界を跨がないようにする。
      vi.setSystemTime(new Date(transitionEvent.occurredAt.getTime() + 30 * 60_000 + 1000))
      await blocker.query("COMMIT")
      expect((await closing).success).toBe(true)
      const actual = await client.session.findUniqueOrThrow({ where: { id: session.id }, include: { events: { orderBy: { occurredAt: "asc" } } } })
      expect(actual.status).toBe(close === "end" ? "completed" : "force_closed")
      expect.soft(actual.totalPlayMinutes).toBe(transition === "pause" ? 60 : 90)
      expect.soft(actual.totalBreakMinutes).toBe(30)
      const progress = await client.unapprovedPointAllocation.findUniqueOrThrow({ where: { id: mission.id } })
      expect.soft(progress.completedHours).toBe(transition === "pause" ? 1 : 1.5)
      expect.soft(progress.remainingPoints).toBe(transition === "pause" ? 100 : 50)
      expect(progress.status).toBe("active")
      const ledger = await client.pointLedgerEntry.findMany({ where: { relatedSessionId: session.id } })
      expect(ledger).toHaveLength(1)
      expect(ledger[0]).toMatchObject({ entryType: "point2_activate", pointsDelta: 0, status: "applied" })
      expect(actual.events.map(event => event.eventType)).toEqual(transition === "pause" ? ["start", "break", close === "end" ? "end" : "force_end"] : ["start", "break", "resume", close === "end" ? "end" : "force_end"])
    } finally {
      await blocker.query("ROLLBACK")
      if (closing) await closing
      blocker.release()
      vi.useRealTimers()
    }
  })

  test.each(closeRaces)("$close の履歴取得後に $transition を受けても終了まで割り込ませない", async ({ close, transition }) => {
    vi.useFakeTimers({ toFake: ["Date"] })
    const now = new Date("2026-09-10T12:00:00Z")
    vi.setSystemTime(now)
    let release!: () => void
    let reached!: () => void
    const paused = new Promise<void>(resolve => { reached = resolve })
    const gate = new Promise<void>(resolve => { release = resolve })
    let closing: ReturnType<typeof endSession> | undefined
    let switching: ReturnType<typeof pauseSession> | undefined
    try {
      const startedAt = new Date(now.getTime() - (transition === "pause" ? 60 : 90) * 60_000)
      const session = await client.session.create({ data: {
        playerId: fixture.player.id, roomId: fixture.room.id, currentTableId: fixture.table.id,
        currentSeatNo: 1, status: transition === "pause" ? "active" : "on_break", startedAt,
        currentRateLabel: fixture.rate.label, currentRateAmountMinor: 100, currentCurrencyCode: "JPY",
      } })
      await client.sessionEvent.create({ data: { sessionId: session.id, eventType: "start", occurredAt: startedAt, performedByActorType: "admin", performedByActorId: fixture.admin.id } })
      if (transition === "resume") await client.sessionEvent.create({ data: { sessionId: session.id, eventType: "break", occurredAt: new Date(now.getTime() - 30 * 60_000), performedByActorType: "admin", performedByActorId: fixture.admin.id } })
      let armed = true
      bridge.client = client.$extends({ query: { session: { async findUnique({ args, query }) {
        const value = await query(args)
        if (armed && args.include?.events) { armed = false; reached(); await gate }
        return value
      } } } }) as unknown as PrismaClient
      closing = close === "end" ? endSession(session.id) : forceEndSession(session.id)
      await Promise.race([paused, closing.then(() => { throw new Error("Close did not read its timeline") })])
      let finished = false
      switching = (transition === "pause" ? pauseSession(session.id) : resumeSession(session.id)).finally(() => { finished = true })
      let blocked = false
      await expect.poll(async () => {
        blocked = Boolean((await pool.query("SELECT 1 FROM pg_stat_activity WHERE application_name = $1 AND cardinality(pg_blocking_pids(pid)) > 0", [applicationName])).rowCount)
        return blocked || finished
      }, { timeout: 2000 }).toBe(true)
      expect(blocked).toBe(true)
      vi.setSystemTime(new Date(now.getTime() + 30 * 60_000 + 1000))
      release()
      expect((await closing).success).toBe(true)
      expect((await switching).success).toBe(false)
      const actual = await client.session.findUniqueOrThrow({ where: { id: session.id }, include: { events: { orderBy: { occurredAt: "asc" } } } })
      expect(actual.totalPlayMinutes).toBe(transition === "pause" ? 90 : 60)
      expect(actual.totalBreakMinutes).toBe(transition === "pause" ? 0 : 60)
      expect(actual.events.map(event => event.eventType)).toEqual(transition === "pause" ? ["start", close === "end" ? "end" : "force_end"] : ["start", "break", close === "end" ? "end" : "force_end"])
    } finally {
      release()
      await Promise.allSettled([...(closing ? [closing] : []), ...(switching ? [switching] : [])])
      bridge.client = client
      vi.useRealTimers()
    }
  })

  test("通常終了と強制終了が同時に届いても終了は一度だけ確定する", async () => {
    const session = await occupy()
    await client.sessionEvent.create({ data: { sessionId: session.id, eventType: "start", occurredAt: session.startedAt, performedByActorType: "admin", performedByActorId: fixture.admin.id } })
    const results = await Promise.all([endSession(session.id), forceEndSession(session.id)])
    expect(results.filter(result => result.success)).toHaveLength(1)
    expect(await client.sessionEvent.count({ where: { sessionId: session.id, eventType: { in: ["end", "force_end"] } } })).toBe(1)
  })

  const mutations = ["remove", "resize", "labels", "delete", "archive", "status"] as const
  const races = mutations.flatMap(mutation => (["start", "move"] as const).flatMap(operation =>
    (["table-first", "session-first"] as const).map(order => ({ mutation, operation, order }))))

  test.each(races)("$mutation と $operation が競合しても座席を失わない ($order)", async ({ mutation, operation, order }) => {
    const current = operation === "move" ? await occupy("active", fixture.source.id, 1) : null
    let release!: () => void
    let reached!: () => void
    const paused = new Promise<void>(resolve => { reached = resolve })
    const resume = new Promise<void>(resolve => { release = resolve })
    let armed = true
    async function pause() {
      if (!armed) return
      armed = false
      reached()
      await resume
    }
    bridge.client = client.$extends({ query: { session: {
      async findFirst({ args, query }) {
        const result = await query(args)
        if (order === "table-first" && args.where?.currentTableId === fixture.table.id && args.where?.currentSeatNo === 3) await pause()
        return result
      },
      async count({ args, query }) {
        const result = await query(args)
        if (order === "table-first" && args.where?.currentTableId === fixture.table.id) await pause()
        return result
      },
      async create({ args, query }) {
        if (order === "session-first") await pause()
        return query(args)
      },
      async updateMany({ args, query }) {
        if (order === "session-first") await pause()
        return query(args)
      },
    } } }) as unknown as PrismaClient
    const editTable = () => {
      switch (mutation) {
        case "remove": return removeSeatFromTable(fixture.table.id)
        case "resize": return updateTable(fixture.table.id, fixture.room.id, { seatCount: 2 })
        case "labels": return updateTableWithRateLabel(fixture.table.id, fixture.room.id, { seatCount: 2 })
        case "delete": return deleteTable(fixture.table.id, fixture.room.id)
        case "archive": return archiveTable(fixture.table.id, fixture.room.id)
        case "status": return updateTable(fixture.table.id, fixture.room.id, { status: "archived" })
      }
    }
    const joinTable = () => current
      ? changeSeat({ sessionId: current.id, tableId: fixture.table.id, seatNo: 3 })
      : startSession({ roomId: fixture.room.id, tableId: fixture.table.id, seatNo: 3, playerId: fixture.player.id, startedAt: new Date(Date.now() - 1000).toISOString() })
    const first = order === "table-first" ? editTable() : joinTable()
    let competing: Promise<{ success: boolean }> | undefined
    try {
      await Promise.race([paused, first.then(() => { throw new Error("First operation did not reach the controlled pause") })])
      let finished = false
      competing = (order === "table-first" ? joinTable() : editTable()).finally(() => { finished = true })
      // 実際のDBロック待ちを観測する。修正前に先行完了した場合も、下の不変条件で失敗する。
      let observed = false
      for (let i = 0; i < 150; i++) {
        const blocked = await pool.query("SELECT 1 FROM pg_stat_activity WHERE application_name = $1 AND wait_event_type = 'Lock'", [applicationName])
        if (finished || blocked.rowCount) { observed = true; break }
        await new Promise(resolve => setTimeout(resolve, 10))
      }
      expect(observed).toBe(true)
      release()
      const results = await Promise.all([first, competing])
      expect(results[0].success).toBe(true)
      expect(results[1].success).toBe(false)
      const table = await client.pokerTable.findUnique({ where: { id: fixture.table.id } })
      const sessions = await client.session.findMany({ where: { currentTableId: fixture.table.id, status: { in: ["active", "on_break"] } } })
      if (sessions.length > 0) {
        expect(table?.status).toBe("active")
        for (const session of sessions) expect(session.currentSeatNo).toBeLessThanOrEqual(table!.seatCount)
      }
      if (current) {
        const session = await client.session.findUniqueOrThrow({ where: { id: current.id } })
        expect(session.currentTableId).toBe(order === "session-first" ? fixture.table.id : fixture.source.id)
      }
    } finally {
      release()
      await Promise.allSettled([first, ...(competing ? [competing] : [])])
      bridge.client = client
    }
  })
})
