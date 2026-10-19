import { randomUUID } from "node:crypto"
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

const state = vi.hoisted(() => ({ user: {} as Record<string, unknown> }))
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: state.user })) }))
import { db, disconnectDatabase } from "@/lib/db"
import { getApprovedRoomsForPlayer, startSession } from "./sessions"

const databaseUrl = process.env.PAYMENT_TEST_DATABASE_URL
let countryIds: string[] = []
let roomIds: string[] = []
let tableIds: string[] = []
let playerId: string
let adminId: string
let promotionId: string
let applicationId: string

describe.skipIf(!databaseUrl)("実DBで承認済み店舗一覧と稼働開始の対象を一致させる", () => {
  beforeAll(async () => {
    const url = new URL(databaseUrl!)
    if (url.hostname !== "127.0.0.1" || url.port !== "5433" || url.username !== "poker" || !/^\/poker_rakeback_backend_test_[a-z0-9_]+$/.test(url.pathname)) throw new Error("Dedicated local backend database required")
    vi.stubEnv("DATABASE_URL", databaseUrl!)
    const [actual] = await db.$queryRaw<Array<{ name: string; actor: string; port: number }>>`SELECT current_database() AS name, current_user AS actor, inet_server_port() AS port`
    expect(actual).toEqual({ name: url.pathname.slice(1), actor: "poker", port: 5432 })
    const key = `scope-${randomUUID()}`
    playerId = (await db.player.create({ data: { email: `${key}@example.invalid`, screenName: key, realNameAlpha: "QA PLAYER", passwordHash: "unused" } })).id
    adminId = (await db.admin.create({ data: { email: `${key}-admin@example.invalid`, name: key, passwordHash: "unused" } })).id
    // Dedicated codes: upload persistence owns QZ and exchange-rate tests own QX.
    for (const code of ["QT", "QU"]) {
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
    state.user = { id: playerId, role: "player" }
    await db.sessionEvent.deleteMany({ where: { session: { playerId } } })
    await db.session.deleteMany({ where: { playerId } })
    await db.promoApplication.deleteMany({ where: { playerId } })
    await db.contentItem.update({ where: { id: promotionId }, data: { targetAllRooms: true, targetRoomIds: [] } })
    applicationId = (await db.promoApplication.create({ data: {
      playerId, promotionId, countryId: countryIds[0], adminStatus: "approved",
      passportImageKey: "fixture-only", flightTicketImageKey: "fixture-only",
      // 日付を固定すると期間切れで稼働開始の対象から外れるため、今日を含む期間にする
      visitStartDate: new Date(Date.now() - 86400_000).toISOString().slice(0, 10), visitEndDate: new Date(Date.now() + 86400_000).toISOString().slice(0, 10),
    } })).id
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
  async function expectDenied(index: number) {
    expect(await startSession(input(index))).toEqual({ success: false, error: "この店舗で管理者承認済みの特典申込がありません。特典申込を送信し承認を受けてください。" })
    expect(await db.session.count({ where: { playerId } })).toBe(0)
    expect(await db.sessionEvent.count({ where: { performedByActorId: playerId } })).toBe(0)
  }
  async function expectStarted(index: number, asAdmin = false) {
    const result = await startSession({ ...input(index), ...(asAdmin ? { playerId } : {}) })
    expect(result.success).toBe(true)
    const sessions = await db.session.findMany({ where: { playerId }, include: { events: true } })
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({ roomId: roomIds[index], currentTableId: tableIds[index], status: "active" })
    expect(sessions[0].events).toHaveLength(1)
    expect(sessions[0].events[0]).toMatchObject({ eventType: "start", performedByActorType: asAdmin ? "admin" : "player" })
  }

  test.each([false, true])("全店舗承認を別国へ流用できない (残存店舗ID: %s)", async staleIds => {
    if (staleIds) await db.contentItem.update({ where: { id: promotionId }, data: { targetRoomIds: [roomIds[1]] } })
    expect((await getApprovedRoomsForPlayer(playerId)).map(room => room.id)).toEqual([roomIds[0]])
    await expectDenied(1)
  })
  test("申込国の全店舗承認で開始できる", async () => {
    expect((await getApprovedRoomsForPlayer(playerId)).map(room => room.id)).toEqual([roomIds[0]])
    await expectStarted(0)
  })
  test("個別店舗承認は申込国に関わらず明示された店舗だけで開始できる", async () => {
    await db.contentItem.update({ where: { id: promotionId }, data: { targetAllRooms: false, targetRoomIds: [roomIds[1]] } })
    expect((await getApprovedRoomsForPlayer(playerId)).map(room => room.id)).toEqual([roomIds[1]])
    await expectDenied(0)
    await expectStarted(1)
  })
  test.each(["pending", "rejected"])("%sの申込では同じ国でも開始できない", async adminStatus => {
    await db.promoApplication.update({ where: { id: applicationId }, data: { adminStatus } })
    expect(await getApprovedRoomsForPlayer(playerId)).toEqual([])
    await expectDenied(0)
  })
  test("特典が削除された承認で開始できない", async () => {
    await db.promoApplication.update({ where: { id: applicationId }, data: { promotionId: null } })
    expect(await getApprovedRoomsForPlayer(playerId)).toEqual([])
    await expectDenied(0)
  })
  test("管理者による開始は承認範囲制限の対象外を維持する", async () => {
    state.user = { id: adminId, role: "admin" }
    await expectStarted(1, true)
  })
})
