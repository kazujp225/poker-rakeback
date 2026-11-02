import { expect, test } from "vitest"
import { loadMovementPage, type MovementRepository, type MovementTransferRow } from "./movements"

function transfer(country: { timezone: string } | null | undefined): MovementTransferRow {
  return {
    id: "transfer-1",
    sessionId: "session-1",
    eventType: "transfer",
    occurredAt: new Date("2026-11-01T15:16:00.000Z"),
    createdAt: new Date("2026-11-01T15:16:01.000Z"),
    tableId: "table-b",
    rateLabel: "10/20",
    rateAmountMinor: 10,
    currencyCode: "PHP",
    performedByActorType: "shop_staff",
    performedByActorId: "staff-1",
    session: {
      id: "session-1",
      player: { id: "player-1", screenName: "Alice", realNameAlpha: "ALICE", email: "alice@example.test" },
      room: { id: "room-1", name: "Manila Room", ...(country === undefined ? {} : { country }) },
    },
  }
}

function repository(row: MovementTransferRow, selects: Record<string, unknown>[]): MovementRepository {
  return {
    countTransfers: async () => 1,
    findTransfers: async (args) => {
      selects.push(args.select)
      return [row]
    },
    findSessionEvents: async () => [],
    findTables: async () => [{ id: "table-b", name: "Table B" }],
  }
}

test("移動履歴の各行に店舗のタイムゾーンを持たせ、店舗の国を取得する", async () => {
  const selects: Record<string, unknown>[] = []
  const page = await loadMovementPage({ page: 1, pageSize: 25 }, repository(transfer({ timezone: "Asia/Manila" }), selects))

  expect(selects[0]).toMatchObject({
    session: { select: { room: { select: { id: true, name: true, country: { select: { timezone: true } } } } } },
  })
  expect(page.items[0].roomTimezone).toBe("Asia/Manila")
  expect(page.items[0].room).toEqual({ id: "room-1", name: "Manila Room" })
})

test("店舗の国が取れない行はタイムゾーンを null にする", async () => {
  const page = await loadMovementPage({ page: 1, pageSize: 25 }, repository(transfer(undefined), []))
  expect(page.items[0].roomTimezone).toBeNull()
})
