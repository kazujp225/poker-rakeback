import { readFileSync } from "node:fs"
import { beforeEach, describe, expect, test, vi } from "vitest"

const requirePlayerMock = vi.hoisted(() => vi.fn())
const dbMock = vi.hoisted(() => ({
  playerAvailability: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    deleteMany: vi.fn(),
    updateMany: vi.fn(),
  },
}))

vi.mock("@/lib/auth/require-role", () => ({ requirePlayer: requirePlayerMock }))
vi.mock("@/lib/db", () => ({ db: dbMock }))

import {
  addAvailability,
  deleteAvailability,
  getMyAvailabilities,
  updateAvailabilityEndDate,
} from "@/lib/actions/availability"

const player = {
  id: "player-own",
  email: "player@example.test",
  name: "Player",
  role: "player" as const,
}
const validInput = {
  countryId: "country-1",
  startDate: "2026-09-01",
  endDate: "2026-09-03",
  timeSlots: ["morning" as const],
}

function expectNoAvailabilityDatabaseAccess() {
  expect(dbMock.playerAvailability.findMany).not.toHaveBeenCalled()
  expect(dbMock.playerAvailability.create).not.toHaveBeenCalled()
  expect(dbMock.playerAvailability.deleteMany).not.toHaveBeenCalled()
  expect(dbMock.playerAvailability.updateMany).not.toHaveBeenCalled()
}

beforeEach(() => {
  vi.clearAllMocks()
  requirePlayerMock.mockResolvedValue(player)
  dbMock.playerAvailability.findMany.mockResolvedValue([])
  dbMock.playerAvailability.findFirst.mockResolvedValue({ startDate: new Date("2026-09-01") })
  dbMock.playerAvailability.create.mockResolvedValue({ id: "availability-1" })
  dbMock.playerAvailability.deleteMany.mockResolvedValue({ count: 1 })
  dbMock.playerAvailability.updateMany.mockResolvedValue({ count: 1 })
})

describe("availability live player boundary", () => {
  test.each([
    ["get", () => (getMyAvailabilities as unknown as (victimId: string) => Promise<unknown>)("player-victim")],
    ["add", () => addAvailability(validInput)],
    ["delete", () => deleteAvailability("availability-victim")],
    ["update", () => updateAvailabilityEndDate("availability-victim", "2026-09-04")],
  ] as const)("%sはlive helper拒否を伝播しDBへ触れない", async (_name, call) => {
    const denied = new Error("player account revoked")
    requirePlayerMock.mockRejectedValue(denied)

    await expect(call()).rejects.toBe(denied)
    expectNoAvailabilityDatabaseAccess()
  })
})

describe("getMyAvailabilities ownership", () => {
  test("旧clientのextra victim IDを無視しlive player本人だけをquery/mapする", async () => {
    const rows = [{
      id: "availability-own",
      playerId: "player-own",
      countryId: "country-1",
      startDate: new Date("2026-09-01T00:00:00.000Z"),
      endDate: new Date("2026-09-03T00:00:00.000Z"),
      timeSlots: ["morning"],
      createdAt: new Date("2026-08-01T01:02:03.000Z"),
      updatedAt: new Date("2026-08-02T04:05:06.000Z"),
    }]
    dbMock.playerAvailability.findMany.mockResolvedValue(rows)

    const result = await (
      getMyAvailabilities as unknown as (victimId: string) => ReturnType<typeof getMyAvailabilities>
    )("player-victim")

    expect(requirePlayerMock).toHaveBeenCalledOnce()
    expect(dbMock.playerAvailability.findMany).toHaveBeenCalledWith({
      where: { playerId: "player-own" },
      orderBy: { endDate: "desc" },
    })
    expect(result).toEqual([{
      id: "availability-own",
      playerId: "player-own",
      countryId: "country-1",
      startDate: "2026-09-01",
      endDate: "2026-09-03",
      timeSlots: ["morning"],
      createdAt: "2026-08-01T01:02:03.000Z",
      updatedAt: "2026-08-02T04:05:06.000Z",
    }])
  })
})

describe("availability owner writes", () => {
  test("addはnon-schema ownership materialを無視しuser.idで作成する", async () => {
    await addAvailability({ ...validInput, playerId: "player-victim" } as typeof validInput)

    expect(dbMock.playerAvailability.create).toHaveBeenCalledWith({
      data: {
        playerId: "player-own",
        countryId: "country-1",
        startDate: new Date("2026-09-01"),
        endDate: new Date("2026-09-03"),
        timeSlots: ["morning"],
      },
    })
  })

  test("deleteはrow idとuser.idの複合owner predicateを維持する", async () => {
    await deleteAvailability("availability-victim")

    expect(dbMock.playerAvailability.deleteMany).toHaveBeenCalledWith({
      where: { id: "availability-victim", playerId: "player-own" },
    })
  })

  test("updateはrow idとuser.idの複合owner predicateを維持する", async () => {
    await updateAvailabilityEndDate("availability-victim", "2026-09-04")

    expect(dbMock.playerAvailability.findFirst).toHaveBeenCalledWith({
      where: { id: "availability-victim", playerId: "player-own" },
      select: { startDate: true },
    })
    expect(dbMock.playerAvailability.updateMany).toHaveBeenCalledWith({
      where: { id: "availability-victim", playerId: "player-own" },
      data: { endDate: new Date("2026-09-04") },
    })
  })

  test("updateは新しい終了日が開始日以前だと拒否する", async () => {
    dbMock.playerAvailability.findFirst.mockResolvedValue({ startDate: new Date("2026-09-10") })

    await expect(updateAvailabilityEndDate("availability-1", "2026-09-01")).resolves.toEqual({
      success: false,
      error: "終了日は開始日より後にしてください",
    })
    expect(dbMock.playerAvailability.updateMany).not.toHaveBeenCalled()
  })

  test("invalid add inputはwriteしない", async () => {
    await expect(addAvailability({ ...validInput, countryId: "" })).resolves.toEqual({
      success: false,
      error: "入力内容を確認してください",
    })
    expect(dbMock.playerAvailability.create).not.toHaveBeenCalled()
  })

  test("invalid update dateはwriteしない", async () => {
    await expect(updateAvailabilityEndDate("availability-own", "09/04/2026")).resolves.toEqual({
      success: false,
      error: "日付の形式が正しくありません",
    })
    expect(dbMock.playerAvailability.updateMany).not.toHaveBeenCalled()
  })
})

describe("mock-store availability caller", () => {
  test("getMyAvailabilitiesをzero argsで呼ぶ", () => {
    const source = readFileSync(
      `${process.cwd()}/src/lib/mock-store/provider.tsx`,
      "utf8",
    )

    expect(source).toContain("getMyAvailabilities().then")
    expect(source).not.toContain("getMyAvailabilities(profile.id)")
  })
})
