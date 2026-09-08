import { describe, expect, test, vi } from "vitest"
import type { PrismaClient } from "../generated/prisma/client"
import { buildWorkspace, databaseFingerprint, insertWorkspace, workspaceIdentity } from "../../scripts/provision-test-workspace"
import { calculateBalanceDetail } from "./points/balance-calculation"

const options = {
  runId: "test20260908", countryId: "c-ph", documentKey: "test-workspaces/test20260908/document.png",
  passwordHashes: { admin: "admin-hash", shop_staff: "staff-hash", player: "player-hash" },
  now: new Date("2026-09-08T06:00:00.000Z"),
}

describe("production test workspace boundaries", () => {
  test("fingerprint distinguishes tenants on a shared pooler without depending on the password", () => {
    const a = "postgresql://postgres.project-a:secret@shared.example.test:6543/postgres"
    const b = a.replace("project-a", "project-b")
    expect(databaseFingerprint(a)).not.toBe(databaseFingerprint(b))
    expect(databaseFingerprint(a)).toBe(databaseFingerprint(a.replace(":secret@", ":rotated@")))
  })

  test.each(["short", "../escape", "UPPERCASE", "a".repeat(21)])("rejects an invalid run id %s", (runId) => {
    expect(() => workspaceIdentity(runId)).toThrow()
  })

  test("creates distinct role identities, unpublished offers and only test-owned relationships", () => {
    const f = buildWorkspace(options)
    expect(new Set([f.admin.email, f.staff.email, f.player.email]).size).toBe(3)
    expect(f.staff.roomId).toBe(f.room.id)
    expect(f.promotions.every((p) => p.status === "draft" && !p.targetAllRooms && p.targetRoomIds.join() === f.room.id)).toBe(true)
    expect(f.products.every((p) => p.roomId === f.room.id && p.createdByStaffId === f.staff.id)).toBe(true)
    expect(f.ledger.every((row) => row.playerId === f.player.id && row.sourceRoomId === f.room.id)).toBe(true)
    expect(f.applications.map((row) => row.adminStatus)).toEqual(["approved", "pending"])
    expect(f.applications.every((row) => row.playerId === f.player.id && row.visitStartDate <= "2026-09-08" && row.visitEndDate >= "2026-09-08")).toBe(true)
  })

  test("session totals agree with event timestamps and leave no running session", () => {
    const f = buildWorkspace(options)
    for (const session of f.sessions) {
      const events = f.events.filter((event) => event.sessionId === session.id)
      expect(events.map((event) => event.eventType)).toEqual(["start", "end"])
      expect((events[1].occurredAt.getTime() - events[0].occurredAt.getTime()) / 60_000).toBe(session.totalPlayMinutes)
      expect(session.status).toBe("completed")
      expect(session.totalBreakMinutes).toBe(0)
    }
  })

  test("only approved points contribute to the initial spendable balance", () => {
    const f = buildWorkspace(options)
    const confirmed = f.ledger.filter((row) => row.status === "approved" || row.status === "applied")
      .map((row) => ({ ...row, createdAt: options.now, expiresAt: row.expiresAt ?? null }))
    const detail = calculateBalanceDetail(confirmed, options.now)
    expect(detail.available).toBe(5000)
    expect(detail.debt).toBe(0)
    expect(f.ledger.find((row) => row.status === "pending")?.pointsDelta).toBe(300)
  })

  test("existing workspace collision aborts before any insert or password update", async () => {
    const create = vi.fn()
    const tx = {
      pokerRoom: { findUnique: vi.fn().mockResolvedValue({ id: "existing" }), create },
      admin: { findUnique: vi.fn().mockResolvedValue(null), create },
      shopStaff: { findUnique: vi.fn().mockResolvedValue(null), create },
      player: { findUnique: vi.fn().mockResolvedValue(null), create },
    }
    const db = { $transaction: vi.fn((callback) => callback(tx)) } as unknown as PrismaClient
    await expect(insertWorkspace(db, options)).rejects.toThrow("already exists")
    expect(create).not.toHaveBeenCalled()
  })
})
