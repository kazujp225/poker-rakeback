import { describe, expect, test, vi } from "vitest"

import { calculatePlayerBalance } from "./balance"

function balanceClient(expiresAt: Date) {
  return {
    pointLedgerEntry: {
      findMany: vi.fn().mockResolvedValue([
        {
          id: "credit-1",
          entryType: "grant",
          pointsDelta: 100,
          effectiveAt: new Date("2026-08-28T00:00:00.000Z"),
          expiresAt,
          createdAt: new Date("2026-08-28T00:00:00.000Z"),
        },
      ]),
    },
  }
}

describe("calculatePlayerBalance as-of boundary", () => {
  test("explicit asOf is shared by the database cutoff and exact expiry boundary", async () => {
    const asOf = new Date("2030-01-01T00:00:00.000Z")
    const client = balanceClient(asOf)

    await expect(
      calculatePlayerBalance(client as never, "player-1", asOf),
    ).resolves.toBe(0)
    expect(client.pointLedgerEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ effectiveAt: { lte: asOf } }),
      }),
    )
  })

  test("credit expiring one millisecond after explicit asOf remains available", async () => {
    const asOf = new Date("2030-01-01T00:00:00.000Z")
    const client = balanceClient(new Date(asOf.getTime() + 1))

    await expect(
      calculatePlayerBalance(client as never, "player-1", asOf),
    ).resolves.toBe(100)
  })

  test("pending candidateをconfirmed集合へ一度だけ加えたsigned post-stateを返す", async () => {
    const asOf = new Date("2030-01-01T00:00:00.000Z")
    const debt = {
      id: "debt-1",
      entryType: "purchase",
      pointsDelta: -100,
      effectiveAt: new Date("2029-12-01T00:00:00.000Z"),
      expiresAt: null,
      createdAt: new Date("2029-12-01T00:00:00.000Z"),
    }
    const candidate = {
      id: "pending-grant",
      entryType: "grant",
      pointsDelta: 25,
      effectiveAt: new Date("2029-12-02T00:00:00.000Z"),
      expiresAt: new Date("2030-02-01T00:00:00.000Z"),
      createdAt: new Date("2029-12-02T00:00:00.000Z"),
    }
    const client = {
      pointLedgerEntry: {
        findMany: vi.fn().mockResolvedValue([debt]),
      },
    }

    await expect(calculatePlayerBalance(
      client as never,
      "player-1",
      asOf,
      [candidate],
    )).resolves.toBe(-75)
  })
})
