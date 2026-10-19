import { randomUUID } from "node:crypto"
import { Client } from "pg"
import type { PrismaClient } from "@/generated/prisma/client"
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

const state = vi.hoisted(() => ({ user: {} as Record<string, unknown>, client: null as PrismaClient | null }))
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: state.user })) }))
vi.mock("@/lib/db", async importOriginal => {
  const original = await importOriginal<typeof import("@/lib/db")>()
  return { ...original, db: new Proxy({} as PrismaClient, { get(_target, key) {
    const client = state.client ?? original.db
    const value = Reflect.get(client, key)
    return typeof value === "function" ? value.bind(client) : value
  } }) }
})
import { db, disconnectDatabase } from "@/lib/db"
import { endSession, getPlayerSessionHistory, getTablesForRoom, getApprovedRoomsForPlayer, startSession } from "./sessions"
import { archiveCountry, createRoom, getRooms, updateRoom } from "./master"
import { getPromoReportData } from "./content"

const databaseUrl = process.env.PAYMENT_TEST_DATABASE_URL
let countryIds: string[] = []
let roomIds: string[] = []
let tableIds: string[] = []
let playerId: string
let adminId: string
let promotionId: string

describe.skipIf(!databaseUrl)("実DBで国のアーカイブと新規操作・既存履歴を検証する", () => {
  beforeAll(async () => {
    const url = new URL(databaseUrl!)
    if (url.hostname !== "127.0.0.1" || url.port !== "5433" || url.username !== "poker" || !/^\/poker_rakeback_backend_test_[a-z0-9_]+$/.test(url.pathname)) throw new Error("Dedicated local backend database required")
    vi.stubEnv("DATABASE_URL", databaseUrl!)
    const [actual] = await db.$queryRaw<Array<{ name: string; actor: string; port: number }>>`SELECT current_database() AS name, current_user AS actor, inet_server_port() AS port`
    expect(actual).toEqual({ name: url.pathname.slice(1), actor: "poker", port: 5432 })
    const key = `archive-${randomUUID()}`
    playerId = (await db.player.create({ data: { email: `${key}@example.invalid`, screenName: key, realNameAlpha: "QA PLAYER", passwordHash: "unused" } })).id
    adminId = (await db.admin.create({ data: { email: `${key}-admin@example.invalid`, name: key, passwordHash: "unused" } })).id
    // Dedicated codes: upload persistence owns QZ and exchange-rate tests own QX.
    for (const code of ["QP", "QQ"]) {
      const country = await db.country.create({ data: { code, name: `${key}-${code}`, timezone: "Asia/Tokyo", currencyCode: "JPY" } })
      countryIds.push(country.id)
      const room = await db.pokerRoom.create({ data: { countryId: country.id, name: `${key}-${code}` } })
      roomIds.push(room.id)
      const rate = await db.rateOption.create({ data: { roomId: room.id, label: "1/2", amountMinor: 200, currencyCode: "JPY" } })
      tableIds.push((await db.pokerTable.create({ data: { roomId: room.id, name: key, seatCount: 9, rateOptionId: rate.id } })).id)
    }
    promotionId = (await db.contentItem.create({ data: { title: key, status: "active", targetAllRooms: true } })).id
  })

  beforeEach(async () => {
    await db.country.updateMany({ where: { id: { in: countryIds } }, data: { status: "active" } })
    await db.pokerRoom.update({ where: { id: roomIds[1] }, data: { countryId: countryIds[1] } })
    state.user = { id: playerId, role: "player" }
    await db.sessionEvent.deleteMany({ where: { session: { playerId } } })
    await db.session.deleteMany({ where: { playerId } })
    await db.promoApplication.deleteMany({ where: { playerId } })
    await db.contentItem.update({ where: { id: promotionId }, data: { targetAllRooms: true, targetRoomIds: [] } })
    await db.promoApplication.create({ data: {
      playerId, promotionId, countryId: countryIds[0], adminStatus: "approved",
      passportImageKey: "fixture-only", flightTicketImageKey: "fixture-only",
      visitStartDate: new Date(Date.now() - 86400_000).toISOString().slice(0, 10), visitEndDate: new Date(Date.now() + 86400_000).toISOString().slice(0, 10),
    } })
  })

  afterAll(async () => {
    if (playerId) {
      await db.sessionEvent.deleteMany({ where: { session: { playerId } } })
      await db.session.deleteMany({ where: { playerId } })
      await db.promoApplication.deleteMany({ where: { playerId } })
      await db.player.delete({ where: { id: playerId } })
    }
    if (promotionId) await db.contentItem.delete({ where: { id: promotionId } })
    if (roomIds.length) {
      await db.pokerTable.deleteMany({ where: { roomId: { in: roomIds } } })
      await db.rateOption.deleteMany({ where: { roomId: { in: roomIds } } })
      await db.pokerRoom.deleteMany({ where: { id: { in: roomIds } } })
    }
    if (countryIds.length) await db.country.deleteMany({ where: { id: { in: countryIds } } })
    if (adminId) await db.admin.delete({ where: { id: adminId } })
    await disconnectDatabase()
    vi.unstubAllEnvs()
  })

  const input = (index: number) => ({ roomId: roomIds[index], tableId: tableIds[index], seatNo: 1, startedAt: new Date(Date.now() - 1000).toISOString(), scheduledEndAt: new Date(Date.now() + 3600_000).toISOString() })
  const asAdmin = () => { state.user = { id: adminId, role: "admin" } }
  const asPlayer = () => { state.user = { id: playerId, role: "player" } }
  async function create(countryId = countryIds[0]) {
    const result = await createRoom({ countryId, name: `QA new ${randomUUID()}` })
    if (result.success) roomIds.push(result.data.id)
    return result
  }
  const move = (countryId = countryIds[0]) => updateRoom(roomIds[1], { countryId })
  const start = () => startSession({ ...input(0), playerId })
  const operations = [{ name: "店舗作成", run: () => create() }, { name: "店舗移転", run: () => move() }, { name: "管理者の稼働開始", run: start }]

  test.each(operations)("アーカイブした国への$nameを拒否する", async ({ run }) => {
    asAdmin()
    expect((await archiveCountry(countryIds[0])).success).toBe(true)
    const roomsBefore = await db.pokerRoom.count({ where: { countryId: countryIds[0] } })
    expect(await run()).toMatchObject({ success: false, error: "この国は現在利用できません" })
    expect(await db.pokerRoom.count({ where: { countryId: countryIds[0] } })).toBe(roomsBefore)
    expect((await db.pokerRoom.findUniqueOrThrow({ where: { id: roomIds[1] } })).countryId).toBe(countryIds[1])
    expect(await db.session.count({ where: { playerId } })).toBe(0)
    expect(await db.sessionEvent.count({ where: { performedByActorId: adminId } })).toBe(0)
  })

  test.each([false, true])("アーカイブ国は全店舗・個別承認の選択肢とプレイヤー開始から除外する (個別: %s)", async specific => {
    if (specific) await db.contentItem.update({ where: { id: promotionId }, data: { targetAllRooms: false, targetRoomIds: [roomIds[0]] } })
    asAdmin()
    expect((await archiveCountry(countryIds[0])).success).toBe(true)
    expect(await getRooms(countryIds[0])).toEqual([])
    expect((await getRooms()).some(room => room.id === roomIds[0])).toBe(false)
    asPlayer()
    expect(await getApprovedRoomsForPlayer(playerId)).toEqual([])
    expect(await startSession(input(0))).toMatchObject({ success: false, error: "この国は現在利用できません" })
    expect(await db.session.count({ where: { playerId } })).toBe(0)
    expect(await db.sessionEvent.count({ where: { performedByActorId: playerId } })).toBe(0)
  })

  test.each(operations)("有効な国への$nameを維持する", async ({ run }) => {
    asAdmin()
    expect((await run()).success).toBe(true)
  })

  test("存在しない国への作成・移転を拒否する", async () => {
    asAdmin()
    expect(await create("missing-country")).toMatchObject({ success: false, error: "この国は現在利用できません" })
    expect(await move("missing-country")).toMatchObject({ success: false, error: "この国は現在利用できません" })
  })

  test("アーカイブ後も進行中の稼働を終了し、プレイヤー履歴と管理者レポートを閲覧できる", async () => {
    const result = await startSession(input(0))
    expect(result.success).toBe(true)
    if (!result.success) throw new Error("Session fixture failed")
    asAdmin()
    expect((await archiveCountry(countryIds[0])).success).toBe(true)
    asPlayer()
    expect((await getTablesForRoom(roomIds[0])).map(table => table.id)).toContain(tableIds[0])
    expect((await endSession(result.data.sessionId)).success).toBe(true)
    expect((await getPlayerSessionHistory(playerId)).map(session => session.id)).toContain(result.data.sessionId)
    expect((await db.session.findUniqueOrThrow({ where: { id: result.data.sessionId } })).status).toBe("completed")
    asAdmin()
    expect((await getPromoReportData(promotionId)).records).toHaveLength(1)
  })

  test.each(operations)("アーカイブの実際のDBロック待ち後に$nameを再検証する", async ({ run }) => {
    asAdmin()
    const blocker = new Client({ connectionString: databaseUrl })
    await blocker.connect()
    let pending: ReturnType<typeof run> | undefined
    try {
      await blocker.query("BEGIN")
      await blocker.query("UPDATE countries SET status='archived' WHERE id=$1", [countryIds[0]])
      pending = run()
      void pending.catch(() => undefined)
      let waiting = false
      for (let i = 0; i < 100; i++) {
        await blocker.query('SELECT pg_stat_clear_snapshot()')
        const result = await blocker.query<{ waiting: boolean }>('SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS waiting')
        if (result.rows[0].waiting) { waiting = true; break }
        await new Promise(resolve => setTimeout(resolve, 20))
      }
      expect(waiting).toBe(true)
      await blocker.query("COMMIT")
      expect(await pending).toMatchObject({ success: false, error: "この国は現在利用できません" })
      expect(await db.session.count({ where: { playerId } })).toBe(0)
      expect((await db.pokerRoom.findUniqueOrThrow({ where: { id: roomIds[1] } })).countryId).toBe(countryIds[1])
    } finally {
      await blocker.query("ROLLBACK")
      await pending?.catch(() => undefined)
      await blocker.end()
    }
  })

  test.each(operations)("$nameの保存完了まで国アーカイブを待機させる", async ({ name, run }) => {
    asAdmin()
    const original = await vi.importActual<typeof import("@/lib/db")>("@/lib/db")
    let release!: () => void
    let reached!: () => void
    const held = new Promise<void>(resolve => { reached = resolve })
    const resume = new Promise<void>(resolve => { release = resolve })
    const pause = async () => { reached(); await resume }
    state.client = original.db.$extends({ query: {
      session: { async create({ args, query }) { if (name === "管理者の稼働開始") await pause(); return query(args) } },
      pokerRoom: {
        async create({ args, query }) { if (name === "店舗作成") await pause(); return query(args) },
        async update({ args, query }) { if (name === "店舗移転") await pause(); return query(args) },
      },
    } }) as unknown as PrismaClient
    const pending = run()
    let archiving: ReturnType<typeof archiveCountry> | undefined
    try {
      await Promise.race([held, pending.then(() => { throw new Error("Mutation did not reach the write") })])
      archiving = archiveCountry(countryIds[0])
      await expect.poll(async () => {
        const rows = await original.db.$queryRaw<Array<{ waiting: boolean }>>`SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%UPDATE%countries%') AS waiting`
        return rows[0].waiting
      }, { timeout: 2000 }).toBe(true)
      expect((await original.db.country.findUniqueOrThrow({ where: { id: countryIds[0] } })).status).toBe("active")
      release()
      expect((await pending).success).toBe(true)
      expect((await archiving).success).toBe(true)
      expect((await original.db.country.findUniqueOrThrow({ where: { id: countryIds[0] } })).status).toBe("archived")
    } finally {
      release()
      await pending.catch(() => undefined)
      await archiving?.catch(() => undefined)
      state.client = null
    }
  })

  test("店舗移転の保存待ち中の開始は所属国が確定してから承認を判定する", async () => {
    asAdmin()
    const original = await vi.importActual<typeof import("@/lib/db")>("@/lib/db")
    let release!: () => void
    let reached!: () => void
    const held = new Promise<void>(resolve => { reached = resolve })
    const resume = new Promise<void>(resolve => { release = resolve })
    state.client = original.db.$extends({ query: { pokerRoom: { async update({ args, query }) {
      reached(); await resume; return query(args)
    } } } }) as unknown as PrismaClient
    const moving = move()
    let starting: ReturnType<typeof startSession> | undefined
    try {
      await Promise.race([held, moving.then(() => { throw new Error("Move did not reach the write") })])
      asPlayer()
      starting = startSession(input(1))
      await expect.poll(async () => {
        const rows = await original.db.$queryRaw<Array<{ waiting: boolean }>>`SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%pg_advisory_xact_lock%') AS waiting`
        return rows[0].waiting
      }, { timeout: 2000 }).toBe(true)
      release()
      expect((await moving).success).toBe(true)
      expect((await starting).success).toBe(true)
      expect((await original.db.session.findFirstOrThrow({ where: { playerId } })).roomId).toBe(roomIds[1])
    } finally {
      release()
      await moving.catch(() => undefined)
      await starting?.catch(() => undefined)
      state.client = null
    }
  })
})
