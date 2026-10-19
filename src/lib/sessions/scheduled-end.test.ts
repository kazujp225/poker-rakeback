import { describe, expect, test } from "vitest"
import { boundedEndTime, parseStoreEndTime, scheduledEnd, validateScheduledEnd } from "./scheduled-end"

describe("scheduled session end", () => {
  const start = new Date("2026-10-19T10:00:00Z")
  test("store timezone is independent of the player's device timezone", () => {
    expect(parseStoreEndTime("2026-10-20T01:30", "Asia/Taipei")?.toISOString()).toBe("2026-10-19T17:30:00.000Z")
    expect(parseStoreEndTime("2026-10-20T01:30", "Asia/Tokyo")?.toISOString()).toBe("2026-10-19T16:30:00.000Z")
  })
  test.each(["", "2026-02-30T12:00", "2026-10-20T24:30", "bad", "2026-13-01T12:00"])("rejects invalid datetime %s", value => {
    expect(parseStoreEndTime(value, "Asia/Taipei")).toBeNull()
  })
  test("requires a future end and accounts for backdated start in the 24 hour cap", () => {
    expect(validateScheduledEnd(start, start, start)).not.toBeNull()
    expect(validateScheduledEnd(new Date(start.getTime() + 24 * 3600_000), start, start)).toBeNull()
    expect(validateScheduledEnd(new Date(start.getTime() + 24 * 3600_000 + 1), start, start)).not.toBeNull()
  })
  test("legacy sessions remain manual; scheduled sessions cannot accrue time beyond the deadline", () => {
    expect(scheduledEnd([{ eventType: "start", occurredAt: start }])).toBeNull()
    const deadline = new Date(start.getTime() + 3600_000)
    const events = [{ eventType: "scheduled_end", occurredAt: deadline }]
    expect(boundedEndTime(events, start)).toEqual(start)
    expect(boundedEndTime(events, new Date(deadline.getTime() + 3600_000))).toEqual(deadline)
  })
})
