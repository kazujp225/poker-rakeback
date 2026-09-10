import { beforeEach, afterEach, describe, expect, test, vi } from "vitest"

const requireAuthMock = vi.hoisted(() => vi.fn())

const txMock = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(),
  admin: { findFirst: vi.fn() },
  player: { findFirst: vi.fn() },
  session: { findFirst: vi.fn(), create: vi.fn() },
  sessionEvent: { create: vi.fn() },
  pokerTable: { findFirst: vi.fn() },
  promoApplication: { findMany: vi.fn() },
}))

const dbMock = vi.hoisted(() => ({ $transaction: vi.fn() }))

vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: requireAuthMock,
  requireAdmin: vi.fn(),
  requireRole: vi.fn(),
  requireShopStaff: vi.fn(),
  requireShopContext: vi.fn(),
}))
vi.mock("@/lib/points/balance", () => ({
  lockPlayerBalance: vi.fn(),
  calculatePlayerBalance: vi.fn(),
}))

import { startSession } from "@/lib/actions/sessions"

const serverNow = new Date("2026-08-28T12:00:00.000Z")
const player = { id: "player-1", email: "p@example.com", name: "P", role: "player" as const }
const admin = { id: "admin-1", email: "a@example.com", name: "A", role: "admin" as const }

const baseInput = {
  roomId: "room-1",
  tableId: "table-1",
  seatNo: 3,
  startedAt: serverNow.toISOString(),
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(serverNow)
  requireAuthMock.mockResolvedValue(player)
  txMock.$queryRaw.mockResolvedValue([{ status: "active" }])
  txMock.player.findFirst.mockResolvedValue({ id: "player-1" })
  txMock.admin.findFirst.mockResolvedValue({ id: "admin-1" })
  txMock.session.findFirst.mockResolvedValue(null)
  txMock.session.create.mockResolvedValue({ id: "session-1" })
  txMock.pokerTable.findFirst.mockResolvedValue({
    id: "table-1",
    seatCount: 9,
    room: { countryId: "JP" },
    rateOption: {
      status: "active",
      label: "1/2",
      amountMinor: 200,
      currencyCode: "JPY",
    },
  })
  txMock.promoApplication.findMany.mockResolvedValue([
    { id: "app-1", countryId: "JP", promotion: { targetAllRooms: true, targetRoomIds: [] } },
  ])
  dbMock.$transaction.mockImplementation(
    async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock),
  )
})

afterEach(() => {
  vi.useRealTimers()
})

describe("startSession backdate guards", () => {
  test.each([{ targetRoomIds: [] }, { targetRoomIds: ["room-1"] }])("全店舗承認でも別の申込国では開始できない (残存対象ID: $targetRoomIds)", async ({ targetRoomIds }) => {
    txMock.promoApplication.findMany.mockResolvedValue([
      { countryId: "PH", promotion: { targetAllRooms: true, targetRoomIds } },
    ])

    await expect(startSession(baseInput)).resolves.toEqual({
      success: false,
      error: "この店舗で管理者承認済みの特典申込がありません。特典申込を送信し承認を受けてください。",
    })
    expect(txMock.session.create).not.toHaveBeenCalled()
    expect(txMock.sessionEvent.create).not.toHaveBeenCalled()
  })

  test("複数承認のうち申込国が一致するものがあれば開始できる", async () => {
    txMock.promoApplication.findMany.mockResolvedValue([
      { countryId: "PH", promotion: { targetAllRooms: true, targetRoomIds: [] } },
      { countryId: "JP", promotion: { targetAllRooms: true, targetRoomIds: [] } },
    ])
    await expect(startSession(baseInput)).resolves.toEqual({ success: true, data: { sessionId: "session-1" } })
  })

  test("playerのstartedAtは無視してサーバ時刻で開始する", async () => {
    const backdated = new Date(serverNow.getTime() - 90 * 60 * 1000)

    await expect(
      startSession({ ...baseInput, startedAt: backdated.toISOString() }),
    ).resolves.toEqual({ success: true, data: { sessionId: "session-1" } })

    expect(txMock.session.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ startedAt: serverNow }),
      }),
    )
    expect(txMock.sessionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ occurredAt: serverNow }),
      }),
    )
  })

  test("playerの未来指定もサーバ時刻へ丸める", async () => {
    const future = new Date(serverNow.getTime() + 60 * 60 * 1000)

    await expect(
      startSession({ ...baseInput, startedAt: future.toISOString() }),
    ).resolves.toEqual({ success: true, data: { sessionId: "session-1" } })

    expect(txMock.session.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ startedAt: serverNow }),
      }),
    )
  })

  test("adminは90分前までのバックデートを保持する", async () => {
    requireAuthMock.mockResolvedValue(admin)
    const backdated = new Date(serverNow.getTime() - 30 * 60 * 1000)

    await expect(
      startSession({
        ...baseInput,
        startedAt: backdated.toISOString(),
        playerId: "player-1",
      }),
    ).resolves.toEqual({ success: true, data: { sessionId: "session-1" } })

    expect(txMock.session.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ startedAt: backdated }),
      }),
    )
  })

  test("adminの未来指定は拒否する", async () => {
    requireAuthMock.mockResolvedValue(admin)
    const future = new Date(serverNow.getTime() + 1000)

    const result = await startSession({
      ...baseInput,
      startedAt: future.toISOString(),
      playerId: "player-1",
    })

    expect(result.success).toBe(false)
    expect(dbMock.$transaction).not.toHaveBeenCalled()
  })

  test("adminの90分超のバックデートは拒否する", async () => {
    requireAuthMock.mockResolvedValue(admin)
    const tooOld = new Date(serverNow.getTime() - 91 * 60 * 1000)

    const result = await startSession({
      ...baseInput,
      startedAt: tooOld.toISOString(),
      playerId: "player-1",
    })

    expect(result.success).toBe(false)
    expect(dbMock.$transaction).not.toHaveBeenCalled()
  })

  test("既存セッションの時間帯と重なる開始は拒否する", async () => {
    requireAuthMock.mockResolvedValue(admin)
    const backdated = new Date(serverNow.getTime() - 60 * 60 * 1000)
    txMock.session.findFirst.mockImplementation(async ({ where }: any) => {
      if (where.endedAt) return { id: "session-old" }
      return null
    })

    await expect(
      startSession({
        ...baseInput,
        startedAt: backdated.toISOString(),
        playerId: "player-1",
      }),
    ).resolves.toEqual({
      success: false,
      error: "既存の稼働時間と重複する開始時刻です",
    })
    expect(txMock.session.create).not.toHaveBeenCalled()
  })

  test("承認済みプロモが別店舗向けの場合はこの店舗でのセッション開始を拒否する", async () => {
    txMock.promoApplication.findMany.mockResolvedValue([
      { id: "app-1", promotion: { targetAllRooms: false, targetRoomIds: ["room-other"] } },
    ])

    await expect(startSession(baseInput)).resolves.toEqual({
      success: false,
      error: "この店舗で管理者承認済みの特典申込がありません。特典申込を送信し承認を受けてください。",
    })
    expect(txMock.session.create).not.toHaveBeenCalled()
  })

  test("承認済みプロモがこの店舗を対象に含む場合はセッション開始できる", async () => {
    txMock.promoApplication.findMany.mockResolvedValue([
      { id: "app-1", promotion: { targetAllRooms: false, targetRoomIds: ["room-1"] } },
    ])

    await expect(startSession(baseInput)).resolves.toEqual({
      success: true,
      data: { sessionId: "session-1" },
    })
  })

  test("重複検査は開始時刻より後に終了した同一playerのセッションを見る", async () => {
    await startSession(baseInput)

    expect(txMock.session.findFirst).toHaveBeenCalledWith({
      where: {
        playerId: "player-1",
        endedAt: { gt: serverNow },
      },
      select: { id: true },
    })
  })
})
