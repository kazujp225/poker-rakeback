import { beforeEach, describe, expect, test, vi } from "vitest"

const requireAuthMock = vi.hoisted(() => vi.fn())
const requireRoleMock = vi.hoisted(() => vi.fn())
const txMock = vi.hoisted(() => ({
  playerCard: { upsert: vi.fn() },
  player: {
    update: vi.fn(),
    updateMany: vi.fn(),
  },
}))
const dbMock = vi.hoisted(() => ({
  pokerRoom: { findFirst: vi.fn() },
  $transaction: vi.fn(),
}))

vi.mock("@/lib/auth/require-role", () => {
  class AuthError extends Error {
    constructor(message: string, public readonly statusCode = 401) {
      super(message)
      this.name = "AuthError"
    }
  }
  return {
    AuthError,
    requireAuth: requireAuthMock,
    requireRole: requireRoleMock,
  }
})
vi.mock("@/lib/db", () => ({ db: dbMock }))

import { AuthError } from "@/lib/auth/require-role"
import { registerPlayerCard } from "@/lib/actions/player-cards"

const player = {
  id: "player-own",
  email: "player@example.test",
  name: "Player",
  role: "player" as const,
}
const staff = {
  id: "staff-1",
  email: "staff@example.test",
  name: "Staff",
  role: "shop_staff" as const,
  scopeId: "room-own",
}
const admin = {
  id: "admin-1",
  email: "admin@example.test",
  name: "Admin",
  role: "admin" as const,
}
type RegistrationStage = "tier1" | "tier2_applied" | "tier2_approved" | "tier3"
let storedStage: RegistrationStage

function expectNoCardWrites() {
  expect(dbMock.$transaction).not.toHaveBeenCalled()
  expect(txMock.playerCard.upsert).not.toHaveBeenCalled()
  expect(txMock.player.update).not.toHaveBeenCalled()
  expect(txMock.player.updateMany).not.toHaveBeenCalled()
}

beforeEach(() => {
  vi.clearAllMocks()
  requireAuthMock.mockResolvedValue(player)
  requireRoleMock.mockResolvedValue(player)
  dbMock.pokerRoom.findFirst.mockResolvedValue({ id: "room-own" })
  dbMock.$transaction.mockImplementation(
    async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock),
  )
  txMock.playerCard.upsert.mockResolvedValue({ id: "card-1" })
  storedStage = "tier2_approved"
  txMock.player.updateMany.mockImplementation(async (args: {
    where: { registrationStage: RegistrationStage }
    data: { registrationStage: RegistrationStage }
  }) => {
    if (storedStage !== args.where.registrationStage) return { count: 0 }
    storedStage = args.data.registrationStage
    return { count: 1 }
  })
})

describe("registerPlayerCard input boundary", () => {
  test.each([
    ["empty", "   "],
    ["too-short", "abc"],
    ["too-long", "A".repeat(33)],
    ["whitespace-wrapped-invalid", "  AB$12  "],
    ["disallowed-character", "AB_12"],
  ])("%s card numberは認証・room照会・writeより前に拒否する", async (_name, cardNumber) => {
    await expect(
      registerPlayerCard("player-own", "room-own", cardNumber),
    ).resolves.toEqual({ success: false, error: "カード番号を確認してください" })

    expect(requireRoleMock).not.toHaveBeenCalled()
    expect(dbMock.pokerRoom.findFirst).not.toHaveBeenCalled()
    expectNoCardWrites()
  })

  test("trim済みの英数字ハイフン値を保存する", async () => {
    await expect(
      registerPlayerCard("player-own", "room-own", "  AB-12  "),
    ).resolves.toEqual({ success: true, data: { cardId: "card-1" } })

    expect(txMock.playerCard.upsert).toHaveBeenCalledWith({
      where: {
        playerId_roomId: { playerId: "player-own", roomId: "room-own" },
      },
      update: {
        cardNumber: "AB-12",
        registeredByActorType: "player",
        registeredByActorId: "player-own",
      },
      create: {
        playerId: "player-own",
        roomId: "room-own",
        cardNumber: "AB-12",
        registeredByActorType: "player",
        registeredByActorId: "player-own",
      },
    })
  })
})

describe("registerPlayerCard live authorization and room boundary", () => {
  test("3roleをlive helperへ要求しsession-only helperを使わない", async () => {
    await registerPlayerCard("player-own", "room-own", "AB-12")

    expect(requireRoleMock).toHaveBeenCalledOnce()
    expect(requireRoleMock).toHaveBeenCalledWith("admin", "shop_staff", "player")
    expect(requireAuthMock).not.toHaveBeenCalled()
  })

  test("live helper拒否をfailure shapeへ変換しDBへ触れない", async () => {
    requireRoleMock.mockRejectedValue(new AuthError("account revoked", 403))

    await expect(
      registerPlayerCard("player-own", "room-own", "AB-12"),
    ).resolves.toEqual({ success: false, error: "account revoked" })

    expect(dbMock.pokerRoom.findFirst).not.toHaveBeenCalled()
    expectNoCardWrites()
  })

  test("未知のdatabase error detailをaction resultへ露出しない", async () => {
    dbMock.pokerRoom.findFirst.mockRejectedValue(new Error("private database detail"))

    await expect(
      registerPlayerCard("player-own", "room-own", "AB-12"),
    ).resolves.toEqual({
      success: false,
      error: "カード番号の登録に失敗しました",
    })
    expectNoCardWrites()
  })

  test("playerは他playerのカードを登録できない", async () => {
    await expect(
      registerPlayerCard("player-victim", "room-own", "AB-12"),
    ).resolves.toEqual({
      success: false,
      error: "他のプレイヤーのデータは編集できません",
    })

    expect(dbMock.pokerRoom.findFirst).not.toHaveBeenCalled()
    expectNoCardWrites()
  })

  test("shop staffは別roomを指定できない", async () => {
    requireRoleMock.mockResolvedValue(staff)

    await expect(
      registerPlayerCard("player-1", "room-other", "AB-12"),
    ).resolves.toEqual({
      success: false,
      error: "自店舗以外のデータは編集できません",
    })

    expect(dbMock.pokerRoom.findFirst).not.toHaveBeenCalled()
    expectNoCardWrites()
  })

  test("未知roleはfail closedでroom/card/playerへ触れない", async () => {
    requireRoleMock.mockResolvedValue({ ...player, role: "unknown" })

    await expect(
      registerPlayerCard("player-own", "room-own", "AB-12"),
    ).resolves.toMatchObject({ success: false })

    expect(dbMock.pokerRoom.findFirst).not.toHaveBeenCalled()
    expectNoCardWrites()
  })

  test.each(["missing", "archived"])("%s roomはtransaction前に拒否する", async () => {
    dbMock.pokerRoom.findFirst.mockResolvedValue(null)

    await expect(
      registerPlayerCard("player-own", "room-own", "AB-12"),
    ).resolves.toEqual({ success: false, error: "店舗が見つかりません" })

    expect(dbMock.pokerRoom.findFirst).toHaveBeenCalledWith({
      where: { id: "room-own", status: "active" },
      select: { id: true },
    })
    expectNoCardWrites()
  })

  test("shop room lookupはlive scopeに固定する", async () => {
    requireRoleMock.mockResolvedValue(staff)

    await registerPlayerCard("player-1", "room-own", "AB-12")

    expect(dbMock.pokerRoom.findFirst).toHaveBeenCalledWith({
      where: { id: "room-own", status: "active" },
      select: { id: true },
    })
  })
})

describe("registerPlayerCard monotonic stage", () => {
  test("player本人はカードを保存してもstageを書き換えない", async () => {
    await expect(
      registerPlayerCard("player-own", "room-own", "AB-12"),
    ).resolves.toEqual({ success: true, data: { cardId: "card-1" } })

    expect(txMock.playerCard.upsert).toHaveBeenCalledOnce()
    expect(txMock.player.update).not.toHaveBeenCalled()
    expect(txMock.player.updateMany).not.toHaveBeenCalled()
  })

  test.each([
    ["shop", staff],
    ["admin", admin],
  ] as const)("%sだけがtier2_approvedを条件にtier3へ1回進める", async (_name, actor) => {
    requireRoleMock.mockResolvedValue(actor)

    await expect(
      registerPlayerCard("player-1", "room-own", "AB-12"),
    ).resolves.toEqual({ success: true, data: { cardId: "card-1" } })

    expect(txMock.player.update).not.toHaveBeenCalled()
    expect(txMock.player.updateMany).toHaveBeenCalledOnce()
    expect(txMock.player.updateMany).toHaveBeenCalledWith({
      where: { id: "player-1", registrationStage: "tier2_approved" },
      data: { registrationStage: "tier3" },
    })
  })

  test.each(["tier1", "tier2_applied", "tier3"])(
    "staffの対象が%sなら条件不一致でもcard保存をrollbackしない",
    async (stage) => {
      requireRoleMock.mockResolvedValue(staff)
      storedStage = stage as RegistrationStage

      await expect(
        registerPlayerCard("player-1", "room-own", "AB-12"),
      ).resolves.toEqual({ success: true, data: { cardId: "card-1" } })

      expect(txMock.playerCard.upsert).toHaveBeenCalledOnce()
      expect(txMock.player.updateMany).toHaveBeenCalledOnce()
      expect(storedStage).toBe(stage)
    },
  )
})
