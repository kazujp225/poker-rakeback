import { afterEach, beforeEach, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({ rooms: vi.fn(), live: vi.fn(), oldLive: vi.fn() }))
vi.mock("@/lib/db", () => ({ db: {
  pokerRoom: { findMany: mocks.rooms },
  session: { groupBy: mocks.live, findMany: mocks.oldLive },
} }))
import { getPlayerHomeRoom, getPlayerHomeRooms } from "./rooms"

const room = (id: string) => ({
  id, name: `Room ${id}`, address: null, imageUrl: null,
  country: { name: "台湾", code: "TW" }, _count: { tables: 3 },
})
beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  mocks.rooms.mockResolvedValue([room("a"), room("b")])
  mocks.live.mockResolvedValue([{ roomId: "a" }])
  mocks.oldLive.mockResolvedValue([])
})
afterEach(() => { vi.restoreAllMocks() })

test("ルーム取得を待たず稼働中の店舗IDも同時に取得する", async () => {
  let release!: (rows: ReturnType<typeof room>[]) => void
  mocks.rooms.mockReturnValue(new Promise(resolve => { release = resolve }))
  const pending = getPlayerHomeRooms()
  try {
    expect(mocks.rooms).toHaveBeenCalledTimes(1)
    expect(mocks.live).toHaveBeenCalledTimes(1)
  } finally {
    release([room("a")])
    await pending
  }
})

test("必要列と有効テーブルの件数だけを取得し、公開DTOとLIVE判定を維持する", async () => {
  expect(await getPlayerHomeRooms()).toEqual([
    { id: "a", name: "Room a", address: "", imageUrl: null, countryName: "台湾", countryCode: "TW", tableCount: 3, isLive: true },
    { id: "b", name: "Room b", address: "", imageUrl: null, countryName: "台湾", countryCode: "TW", tableCount: 3, isLive: false },
  ])
  expect(mocks.rooms).toHaveBeenCalledWith({
    where: { status: "active" }, orderBy: { name: "asc" },
    select: {
      id: true, name: true, address: true, imageUrl: true,
      country: { select: { name: true, code: true } },
      _count: { select: { tables: { where: { status: "active" } } } },
    },
  })
  expect(mocks.live).toHaveBeenCalledWith({ by: ["roomId"], where: { status: { in: ["active", "on_break"] } } })
  expect(mocks.oldLive).not.toHaveBeenCalled()
})

test("詳細は該当店舗だけのルームと稼働状況を問い合わせる", async () => {
  mocks.rooms.mockResolvedValue([room("a")])
  const result = await getPlayerHomeRoom("a")
  expect(result).toMatchObject({ id: "a", tableCount: 3, isLive: true })
  expect(mocks.rooms).toHaveBeenCalledWith(expect.objectContaining({ where: { status: "active", id: "a" } }))
  expect(mocks.live).toHaveBeenCalledWith({ by: ["roomId"], where: { status: { in: ["active", "on_break"] }, roomId: "a" } })
})

test("大量の同一店舗セッションでも重複集約された店舗IDでLIVE判定が変わらない", async () => {
  const sessions = Array.from({ length: 1000 }, () => ({ roomId: "a" }))
  const grouped = [...new Set(sessions.map(session => session.roomId))].map(roomId => ({ roomId }))
  mocks.live.mockResolvedValue(grouped)
  const result = await getPlayerHomeRooms()
  expect(result.map(({ id, isLive }) => [id, isLive])).toEqual([["a", true], ["b", false]])
  expect(mocks.live).toHaveBeenCalledTimes(1)
  expect(mocks.live.mock.calls[0][0].by).toEqual(["roomId"])
})

test("存在しない店舗はnull、ルームがない一覧は空配列を維持する", async () => {
  mocks.rooms.mockResolvedValue([])
  expect(await getPlayerHomeRoom("missing")).toBeNull()
  expect(await getPlayerHomeRooms()).toEqual([])
})

test.each(["rooms", "live"] as const)("%s DB失敗の既存fallbackを維持する", async (source) => {
  mocks[source].mockRejectedValue(new Error("DB unavailable"))
  expect(await getPlayerHomeRooms()).toEqual([])
  expect(await getPlayerHomeRoom("a")).toBeNull()
})
