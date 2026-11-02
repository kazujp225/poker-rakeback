import { expect, test } from "vitest"
import { loadAdminPointSummary, type AdminPointSummaryQueries } from "./admin-point-page"

test("本日付与予定は稼働の店舗の国の現地日付で数える", async () => {
  const aggregateArgs: unknown[] = []
  const queries: AdminPointSummaryQueries = {
    countPendingEntries: async () => 3,
    aggregateTodayPendingPoints: async (args) => {
      aggregateArgs.push(args)
      return { _sum: { pointsDelta: 30 } }
    },
  }

  // マニラ 2026-11-01 23:30 / 日本 2026-11-02 00:30
  const summary = await loadAdminPointSummary(new Date("2026-11-01T15:30:00.000Z"), queries, [
    "Asia/Manila",
    "Asia/Manila",
    "Asia/Tokyo",
  ])

  expect(summary).toEqual({ pendingCount: 3, todayPendingPoints: 30 })
  expect(aggregateArgs).toEqual([
    {
      where: {
        status: "pending",
        entryType: { in: ["grant", "grant_bonus", "point2_activate"] },
        OR: [
          {
            relatedSession: { room: { country: { timezone: "Asia/Manila" } } },
            createdAt: { gte: new Date("2026-10-31T16:00:00.000Z"), lt: new Date("2026-11-01T16:00:00.000Z") },
          },
          {
            relatedSession: { room: { country: { timezone: "Asia/Tokyo" } } },
            createdAt: { gte: new Date("2026-11-01T15:00:00.000Z"), lt: new Date("2026-11-02T15:00:00.000Z") },
          },
          {
            relatedSessionId: null,
            createdAt: { gte: new Date("2026-11-01T15:00:00.000Z"), lt: new Date("2026-11-02T15:00:00.000Z") },
          },
        ],
      },
      _sum: { pointsDelta: true },
    },
  ])
})
