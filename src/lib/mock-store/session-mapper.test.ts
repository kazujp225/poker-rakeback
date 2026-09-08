import { describe, expect, test } from "vitest"
import { mapSessionToStore } from "./session-mapper"

const timestamps = {
  startedAt: new Date("2026-09-08T09:15:30.123+09:00"),
  createdAt: new Date("2026-09-08T00:15:30.000Z"),
  updatedAt: new Date("2026-09-08T01:30:00.000Z"),
}

describe("mapSessionToStore", () => {
  test("serializes all synchronized fields without changing the input", () => {
    const input = Object.freeze({
      id: "session-1",
      playerId: "player-1",
      roomId: "room-1",
      status: "completed",
      ...timestamps,
      endedAt: new Date("2026-09-08T01:15:30.123Z"),
      totalPlayMinutes: 55,
      totalBreakMinutes: 5,
      endedByActorType: "shop_staff",
      endedByActorId: "staff-1",
      currentTableId: "table-1",
      currentRateLabel: "1/2 NL",
      currentRateAmountMinor: 200,
      currentCurrencyCode: "PHP",
      currentSeatNo: 3,
    })

    expect(mapSessionToStore(input)).toEqual({
      id: "session-1",
      playerId: "player-1",
      roomId: "room-1",
      status: "completed",
      startedAt: "2026-09-08T00:15:30.123Z",
      endedAt: "2026-09-08T01:15:30.123Z",
      totalPlayMinutes: 55,
      totalBreakMinutes: 5,
      endedByActorType: "shop_staff",
      endedByActorId: "staff-1",
      currentTableId: "table-1",
      currentRateLabel: "1/2 NL",
      currentRateAmountMinor: 200,
      currentCurrencyCode: "PHP",
      currentSeatNo: 3,
      createdAt: "2026-09-08T00:15:30.000Z",
      updatedAt: "2026-09-08T01:30:00.000Z",
    })
    expect(input.startedAt).toBe(timestamps.startedAt)
    expect(input.endedAt.toISOString()).toBe("2026-09-08T01:15:30.123Z")
  })

  test.each([null, undefined])("keeps the stored null representation for absent fields (%s)", (absent) => {
    const output = mapSessionToStore({
      id: "session-1",
      playerId: "player-1",
      roomId: "room-1",
      status: "active",
      ...timestamps,
      endedAt: absent,
      totalPlayMinutes: absent,
      totalBreakMinutes: absent,
      endedByActorType: absent,
      endedByActorId: absent,
      currentTableId: absent,
      currentRateLabel: absent,
      currentRateAmountMinor: absent,
      currentCurrencyCode: absent,
      currentSeatNo: absent,
    })

    expect(output).toMatchObject({
      endedAt: null,
      totalPlayMinutes: null,
      totalBreakMinutes: null,
      endedByActorType: null,
      endedByActorId: null,
      currentTableId: null,
      currentRateLabel: null,
      currentRateAmountMinor: null,
      currentCurrencyCode: null,
      currentSeatNo: null,
    })
  })

  test("preserves zero, empty strings, and DB string values without normalization", () => {
    expect(mapSessionToStore({
      id: "session-1",
      playerId: "player-1",
      roomId: "room-1",
      status: "legacy-status",
      ...timestamps,
      totalPlayMinutes: 0,
      totalBreakMinutes: 0,
      currentRateAmountMinor: 0,
      currentSeatNo: 0,
      currentRateLabel: "",
      endedByActorType: "legacy-actor",
      endedByActorId: "",
    })).toMatchObject({
      status: "legacy-status",
      totalPlayMinutes: 0,
      totalBreakMinutes: 0,
      currentRateAmountMinor: 0,
      currentSeatNo: 0,
      currentRateLabel: "",
      endedByActorType: "legacy-actor",
      endedByActorId: "",
    })
  })
})
