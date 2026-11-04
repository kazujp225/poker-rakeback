import { beforeEach, afterEach, describe, expect, test, vi } from "vitest"

const requireAuthMock = vi.hoisted(() => vi.fn())

const txMock = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(),
  admin: { findFirst: vi.fn() },
  player: { findFirst: vi.fn() },
  session: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn() },
  sessionEvent: { create: vi.fn() },
  sessionBuyin: { create: vi.fn() },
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
  scheduledEndAt: "2026-08-28T20:00:00.000Z",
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
  txMock.session.findMany.mockResolvedValue([])
  txMock.session.create.mockResolvedValue({ id: "session-1" })
  txMock.pokerTable.findFirst.mockResolvedValue({
    id: "table-1",
    seatCount: 9,
    room: { countryId: "JP", country: { timezone: "Asia/Tokyo" } },
    rateOption: {
      id: "rate-default",
      status: "active",
      label: "1/2",
      amountMinor: 200,
      currencyCode: "JPY",
    },
    rateOptions: [
      { id: "rate-default", status: "active", label: "1/2", amountMinor: 200, currencyCode: "JPY" },
      { id: "rate-high", status: "active", label: "5/10", amountMinor: 1000, currencyCode: "JPY" },
    ],
  })
  txMock.promoApplication.findMany.mockResolvedValue([
    { id: "app-1", countryId: "JP", promotion: { targetAllRooms: true, targetRoomIds: [], pointCampaign: {
      status: "active", startDate: "2026-01-01", endDate: "2026-12-31", rules: [{ type: "per_buyin", status: "active" }],
    } } },
  ])
  dbMock.$transaction.mockImplementation(
    async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock),
  )
})

afterEach(() => {
  vi.useRealTimers()
})

describe("startSession backdate guards", () => {
  test("日付をまたいで遡っても、画面と同じ店舗の現在日で時限式を判定する", async () => {
    vi.setSystemTime(new Date("2026-08-28T15:10:00.000Z"))
    txMock.promoApplication.findMany.mockResolvedValue([{ id: "app-1", countryId: "JP", promotion: { targetAllRooms: true, targetRoomIds: [], pointCampaign: {
      status: "active", startDate: "2026-08-29", endDate: "2026-09-30", rules: [{ type: "per_buyin", status: "active" }],
    } } }])
    await expect(startSession({ ...baseInput, startedMinutesAgo: 30, scheduledEndAt: undefined })).resolves.toMatchObject({ success: false, error: "終了予定時刻を入力してください" })
    await expect(startSession({ ...baseInput, startedMinutesAgo: 30 })).resolves.toMatchObject({ success: true })
    expect(txMock.sessionEvent.create.mock.calls.some(([input]) => input.data.eventType === "scheduled_end")).toBe(true)
  })

  test("時限式以外では終了予定を必須にせず、送信されても自動終了を登録しない", async () => {
    txMock.promoApplication.findMany.mockResolvedValue([{ id: "app-1", countryId: "JP", promotion: { targetAllRooms: true, targetRoomIds: [] } }])
    await expect(startSession({ ...baseInput, scheduledEndAt: undefined })).resolves.toMatchObject({ success: true })
    await expect(startSession(baseInput)).resolves.toMatchObject({ success: true })
    expect(txMock.sessionEvent.create.mock.calls.some(([input]) => input.data.eventType === "scheduled_end")).toBe(false)
  })

  test("プレイヤーは終了予定日時が必須で、未入力なら保存しない", async () => {
    await expect(startSession({ ...baseInput, scheduledEndAt: undefined })).resolves.toEqual({ success: false, error: "終了予定時刻を入力してください" })
    expect(txMock.session.create).not.toHaveBeenCalled()
  })

  test("終了予定は現在より後、実際の開始から24時間以内で保存する", async () => {
    await expect(startSession({ ...baseInput, scheduledEndAt: serverNow.toISOString() })).resolves.toMatchObject({ success: false })
    await expect(startSession({ ...baseInput, startedMinutesAgo: 60, scheduledEndAt: new Date(serverNow.getTime() + 24 * 3600_000).toISOString() })).resolves.toMatchObject({ success: false })
    expect(txMock.session.create).not.toHaveBeenCalled()
    await expect(startSession(baseInput)).resolves.toMatchObject({ success: true })
    expect(txMock.sessionEvent.create).toHaveBeenCalledWith({ data: expect.objectContaining({ eventType: "scheduled_end", occurredAt: new Date(baseInput.scheduledEndAt), performedByActorId: player.id }) })
  })

  test("訪問期限切れしかない場合は開始できず、承認検索を訪問期間内に限定する", async () => {
    txMock.promoApplication.findMany.mockResolvedValue([])

    await expect(startSession(baseInput)).resolves.toMatchObject({ success: false })
    expect(txMock.promoApplication.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        visitStartDate: { lte: "2026-08-28" },
        visitEndDate: { gte: "2026-08-28" },
      }),
    }))
    expect(txMock.session.create).not.toHaveBeenCalled()
  })

  test("店舗現地の日付で期限を判定し、日付をまたぐ遡りでも期限切れを許可しない", async () => {
    vi.setSystemTime(new Date("2026-08-28T15:10:00.000Z"))
    await startSession({ ...baseInput, startedMinutesAgo: 30 })

    expect(txMock.promoApplication.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        visitStartDate: { lte: "2026-08-28" },
        visitEndDate: { gte: "2026-08-29" },
      }),
    }))
  })

  test("特典自体の掲載期間と、選択した申込IDもサーバーで検証する", async () => {
    txMock.promoApplication.findMany.mockResolvedValue([])
    await expect(startSession({ ...baseInput, promoApplicationId: "expired-app" }))
      .resolves.toMatchObject({ success: false })

    expect(txMock.promoApplication.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: "expired-app",
        promotion: {
          status: "active",
          AND: [
            { OR: [{ displayStart: null }, { displayStart: { lte: new Date("2026-08-28T00:00:00.000Z") } }] },
            { OR: [{ displayEnd: null }, { displayEnd: { gte: new Date("2026-08-28T00:00:00.000Z") } }] },
          ],
        },
      }),
    }))
    expect(txMock.session.create).not.toHaveBeenCalled()
  })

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
        status: { not: "voided" },
        endedAt: { gt: serverNow },
      },
      select: { id: true },
    })
  })
})

describe("startSession player backdate (startedMinutesAgo)", () => {
  const minutesBefore = (minutes: number) => new Date(serverNow.getTime() - minutes * 60 * 1000)

  test("playerは申告した分数だけサーバ時刻から遡って開始し、タイムラインに申告を残す", async () => {
    await expect(
      startSession({ ...baseInput, startedMinutesAgo: 10 }),
    ).resolves.toEqual({ success: true, data: { sessionId: "session-1" } })

    expect(txMock.session.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ startedAt: minutesBefore(10) }) }),
    )
    expect(txMock.sessionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          occurredAt: minutesBefore(10),
          note: "プレイヤーが開始時刻を申告（開始操作の10分前）",
        }),
      }),
    )
  })

  test("端末時計のstartedAtではなく分数だけを使う", async () => {
    await startSession({
      ...baseInput,
      startedAt: minutesBefore(45).toISOString(),
      startedMinutesAgo: 5,
    })

    expect(txMock.session.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ startedAt: minutesBefore(5) }) }),
    )
  })

  test("60分ちょうどまでは遡れる", async () => {
    await expect(
      startSession({ ...baseInput, startedMinutesAgo: 60 }),
    ).resolves.toEqual({ success: true, data: { sessionId: "session-1" } })
    expect(txMock.session.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ startedAt: minutesBefore(60) }) }),
    )
  })

  test.each([61, -1, 1.5])("範囲外や整数でない分数は拒否する: %s", async (startedMinutesAgo) => {
    await expect(
      startSession({ ...baseInput, startedMinutesAgo }),
    ).resolves.toEqual({ success: false, error: "入力内容を確認してください" })
    expect(dbMock.$transaction).not.toHaveBeenCalled()
  })

  test("0分（今すぐ）は申告メモを残さない", async () => {
    await startSession({ ...baseInput, startedMinutesAgo: 0 })

    const eventData = txMock.sessionEvent.create.mock.calls[0][0].data
    expect(eventData.occurredAt).toEqual(serverNow)
    expect(eventData).not.toHaveProperty("note")
  })

  test("遡った時間帯に同じ席を別のplayerが使っていたら拒否する（席移動で離れた場合も含む）", async () => {
    txMock.session.findMany.mockResolvedValue([
      {
        endedAt: null,
        events: [
          { eventType: "start", occurredAt: minutesBefore(40), tableId: "table-1", seatNo: 3 },
          { eventType: "seat_change", occurredAt: minutesBefore(5), tableId: "table-1", seatNo: 5 },
        ],
      },
    ])

    await expect(
      startSession({ ...baseInput, startedMinutesAgo: 20 }),
    ).resolves.toEqual({
      success: false,
      error: "指定した開始時刻以降に、この席は別のプレイヤーが使用していました。開始時刻を見直してください",
    })
    expect(txMock.session.create).not.toHaveBeenCalled()
    expect(txMock.session.findMany).toHaveBeenCalledWith({
      where: {
        roomId: "room-1",
        playerId: { not: "player-1" },
        status: { not: "voided" },
        OR: [{ endedAt: null }, { endedAt: { gt: minutesBefore(20) } }],
        events: { some: { tableId: "table-1" } },
      },
      select: {
        endedAt: true,
        events: {
          select: { eventType: true, occurredAt: true, tableId: true, seatNo: true },
          orderBy: { occurredAt: "asc" },
        },
      },
    })
  })

  test("遡る前に別のplayerが同じ席を離れていれば開始できる", async () => {
    txMock.session.findMany.mockResolvedValue([
      {
        endedAt: minutesBefore(25),
        events: [
          { eventType: "start", occurredAt: minutesBefore(50), tableId: "table-1", seatNo: 3 },
          { eventType: "end", occurredAt: minutesBefore(25), tableId: null, seatNo: null },
        ],
      },
    ])

    await expect(
      startSession({ ...baseInput, startedMinutesAgo: 20 }),
    ).resolves.toEqual({ success: true, data: { sessionId: "session-1" } })
  })

  test("今すぐ開始では席の履歴検査をしない", async () => {
    await startSession(baseInput)

    expect(txMock.session.findMany).not.toHaveBeenCalled()
  })

  test("遡った開始時刻で自分の過去の稼働との重複を検査する", async () => {
    await startSession({ ...baseInput, startedMinutesAgo: 30 })

    expect(txMock.session.findFirst).toHaveBeenCalledWith({
      where: { playerId: "player-1", status: { not: "voided" }, endedAt: { gt: minutesBefore(30) } },
      select: { id: true },
    })
  })

  test("adminにはstartedMinutesAgoを適用しない", async () => {
    requireAuthMock.mockResolvedValue(admin)

    await startSession({ ...baseInput, playerId: "player-1", startedMinutesAgo: 30 })

    expect(txMock.session.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ startedAt: serverNow }) }),
    )
  })
})

describe("startSession のレート選択", () => {
  test("選んだレートで開始し、テーブルの既定レートで上書きしない", async () => {
    await expect(startSession({ ...baseInput, rateOptionId: "rate-high" })).resolves.toEqual({
      success: true,
      data: { sessionId: "session-1" },
    })
    expect(txMock.session.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ currentRateLabel: "5/10", currentRateAmountMinor: 1000, currentCurrencyCode: "JPY" }),
    })
  })

  test("レートを指定しなければテーブルの既定レートで開始する", async () => {
    await startSession(baseInput)
    expect(txMock.session.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ currentRateLabel: "1/2", currentRateAmountMinor: 200 }),
    })
  })

  test("このテーブルに無いレートでは開始できない", async () => {
    await expect(startSession({ ...baseInput, rateOptionId: "rate-other-table" })).resolves.toEqual({
      success: false,
      error: "選択したレートはこのテーブルで使えません。レートを選び直してください",
    })
    expect(txMock.session.create).not.toHaveBeenCalled()
  })
})

describe("startSession の1回目のバイイン", () => {
  const buyinPromoApplication = {
    id: "app-1",
    countryId: "JP",
    promotion: {
      id: "promo-1",
      kind: "promo",
      title: "時限式キャッシュ",
      status: "active",
      targetAllRooms: true,
      targetRoomIds: [],
      pointCampaign: {
        status: "active",
        startDate: "2026-08-01",
        endDate: "2026-12-31",
        rules: [{ id: "rule-high", type: "per_buyin", targetRateLabels: ["5/10"], params: { pointsPerBuyin: 150 } }],
      },
    },
  }

  test("バイインでポイントが付く特典の対象なら、開始と同時に選んだレートのバイイン申請を作る", async () => {
    txMock.promoApplication.findMany.mockResolvedValue([buyinPromoApplication])

    await expect(startSession({ ...baseInput, rateOptionId: "rate-high" })).resolves.toEqual({
      success: true,
      data: { sessionId: "session-1" },
    })
    expect(txMock.sessionBuyin.create).toHaveBeenCalledTimes(1)
    expect(txMock.sessionBuyin.create).toHaveBeenCalledWith({
      data: {
        sessionId: "session-1",
        playerId: "player-1",
        occurredAt: serverNow,
        rateLabel: "5/10",
        rateAmountMinor: 1000,
        currencyCode: "JPY",
        status: "pending",
      },
    })
  })

  test("選んだレートにバイインの設定が無ければ、申請を作らない", async () => {
    txMock.promoApplication.findMany.mockResolvedValue([buyinPromoApplication])

    await startSession({ ...baseInput, rateOptionId: "rate-default" })
    expect(txMock.session.create).toHaveBeenCalled()
    expect(txMock.sessionBuyin.create).not.toHaveBeenCalled()
  })

  test("バイインの特典が無い稼働では、申請を作らない", async () => {
    await startSession(baseInput)
    expect(txMock.session.create).toHaveBeenCalled()
    expect(txMock.sessionBuyin.create).not.toHaveBeenCalled()
  })
})

describe("startSession 特典の保存", () => {
  test("選んだ特典申込を稼働に保存する", async () => {
    await startSession({ ...baseInput, promoApplicationId: "app-1" })

    expect(txMock.session.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ promoApplicationId: "app-1" }),
      }),
    )
  })

  test("特典を選ばない開始は未指定のまま残す", async () => {
    await startSession(baseInput)

    expect(txMock.session.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ promoApplicationId: null }),
      }),
    )
  })
})
