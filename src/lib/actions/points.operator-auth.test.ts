import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const requireAuthMock = vi.hoisted(() => vi.fn())
const requireRoleMock = vi.hoisted(() => vi.fn())
const requireAdminMock = vi.hoisted(() => vi.fn())
const requirePlayerMock = vi.hoisted(() => vi.fn())
const calculatePlayerBalanceMock = vi.hoisted(() => vi.fn())
const lockPlayerBalanceMock = vi.hoisted(() => vi.fn())
const txMock = vi.hoisted(() => ({
  admin: { findFirst: vi.fn() },
  shopStaff: { findFirst: vi.fn() },
  pointLedgerEntry: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    updateMany: vi.fn(),
  },
}))
const dbMock = vi.hoisted(() => ({
  shopStaff: { findFirst: vi.fn() },
  pointLedgerEntry: {
    findMany: vi.fn(),
    updateMany: vi.fn(),
  },
  $transaction: vi.fn(),
}))

vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: requireAuthMock,
  requireRole: requireRoleMock,
  requireAdmin: requireAdminMock,
  requirePlayer: requirePlayerMock,
}))
vi.mock("@/lib/db", () => ({ db: dbMock }))
vi.mock("@/lib/points/balance", () => ({
  calculatePlayerBalance: calculatePlayerBalanceMock,
  lockPlayerBalance: lockPlayerBalanceMock,
}))
vi.mock("@/lib/points/admin-point-page", () => ({
  loadAdminPointPage: vi.fn(),
  loadAdminPointSummary: vi.fn(),
}))

import {
  approvePoints,
  getApprovedPointHistory,
  getPendingPoints,
  getPlayerBalance,
  rejectPoints,
} from "@/lib/actions/points"

const admin = {
  id: "admin-1",
  email: "admin@example.com",
  name: "Admin",
  role: "admin" as const,
}
const shopStaff = {
  id: "staff-1",
  email: "staff@example.com",
  name: "Staff",
  role: "shop_staff" as const,
  scopeId: "room-live",
}
const approvalAsOf = new Date("2026-08-28T12:00:00.000Z")
const loadedEntry = {
  id: "entry-1",
  playerId: "player-1",
  pointsDelta: 25,
  balanceAfter: 0,
  status: "pending",
  entryType: "grant_bonus",
  effectiveAt: new Date("2026-08-28T10:00:00.000Z"),
  expiresAt: new Date("2026-08-29T12:00:00.000Z"),
  createdAt: new Date("2026-08-28T10:00:00.000Z"),
  note: "[application:app-1] [reward:milestone:60] [session:session-1] original",
  relatedSession: { roomId: "room-live" },
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(approvalAsOf)
  requireRoleMock.mockResolvedValue(admin)
  requireAuthMock.mockResolvedValue(admin)
  dbMock.pointLedgerEntry.findMany.mockResolvedValue([loadedEntry])
  dbMock.pointLedgerEntry.updateMany.mockResolvedValue({ count: 1 })
  dbMock.shopStaff.findFirst.mockResolvedValue({ id: shopStaff.id })
  txMock.admin.findFirst.mockResolvedValue({ id: admin.id })
  txMock.shopStaff.findFirst.mockResolvedValue({ id: shopStaff.id })
  txMock.pointLedgerEntry.findMany.mockResolvedValue([loadedEntry])
  txMock.pointLedgerEntry.findUnique.mockResolvedValue(loadedEntry)
  txMock.pointLedgerEntry.updateMany.mockResolvedValue({ count: 1 })
  calculatePlayerBalanceMock.mockResolvedValue(100)
  lockPlayerBalanceMock.mockResolvedValue(undefined)
  dbMock.$transaction.mockImplementation(
    async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock),
  )
})

afterEach(() => {
  vi.useRealTimers()
})

describe("shared live operator authorization", () => {
  test.each([
    ["pending", () => getPendingPoints("room-requested")],
    ["history", () => getApprovedPointHistory("room-requested")],
    ["approve", () => approvePoints(["entry-1"])],
    ["reject", () => rejectPoints(["entry-1"], "reason")],
  ])("%s actionはadminとshop_staffの共通helperを1回使う", async (_name, call) => {
    await call()

    expect(requireRoleMock).toHaveBeenCalledTimes(1)
    expect(requireRoleMock).toHaveBeenCalledWith("admin", "shop_staff")
    expect(requireAuthMock).not.toHaveBeenCalled()
  })

  test.each([
    ["pending", () => getPendingPoints("room-requested")],
    ["history", () => getApprovedPointHistory("room-requested")],
    ["approve", () => approvePoints(["entry-1"])],
    ["reject", () => rejectPoints(["entry-1"], "reason")],
  ])("%s actionはlive helper拒否時にledgerへ触れない", async (_name, call) => {
    const revokedError = new Error("店舗アカウントが無効です")
    requireRoleMock.mockRejectedValue(revokedError)

    await expect(call()).rejects.toBe(revokedError)
    expect(dbMock.pointLedgerEntry.findMany).not.toHaveBeenCalled()
    expect(dbMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
    expect(dbMock.$transaction).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.findMany).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
  })
})

describe("operator read scope", () => {
  test("pendingはshopのauthoritative scopeでrelated sessionを絞る", async () => {
    requireRoleMock.mockResolvedValue(shopStaff)

    await getPendingPoints("room-untrusted")

    expect(dbMock.pointLedgerEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: "pending",
          entryType: { in: ["grant", "grant_bonus", "point2_activate"] },
          relatedSession: { roomId: "room-live" },
        },
      }),
    )
    expect(dbMock.shopStaff.findFirst).not.toHaveBeenCalled()
  })

  test("historyはshopのauthoritative scopeでsessionまたはsource roomを絞る", async () => {
    requireRoleMock.mockResolvedValue(shopStaff)

    await getApprovedPointHistory("room-untrusted")

    expect(dbMock.pointLedgerEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: { in: ["approved", "applied", "rejected"] },
          entryType: { in: ["grant", "grant_bonus", "point2_activate"] },
          OR: [
            { relatedSession: { roomId: "room-live" } },
            { sourceRoomId: "room-live" },
          ],
        },
      }),
    )
    expect(dbMock.shopStaff.findFirst).not.toHaveBeenCalled()
  })

  test("adminのpendingはrequested roomを使いshop lookupを行わない", async () => {
    await getPendingPoints("room-requested")

    expect(dbMock.pointLedgerEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          relatedSession: { roomId: "room-requested" },
        }),
      }),
    )
    expect(dbMock.shopStaff.findFirst).not.toHaveBeenCalled()
  })

  test("adminのhistoryはrequested roomを使いshop lookupを行わない", async () => {
    await getApprovedPointHistory("room-requested")

    expect(dbMock.pointLedgerEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { relatedSession: { roomId: "room-requested" } },
            { sourceRoomId: "room-requested" },
          ],
        }),
      }),
    )
    expect(dbMock.shopStaff.findFirst).not.toHaveBeenCalled()
  })
})

describe("signed balance display boundary", () => {
  test("player本人へはsigned debtを0へclampして表示する", async () => {
    requireAuthMock.mockResolvedValue({
      id: "player-1",
      email: "player@example.com",
      name: "Player",
      role: "player",
    })
    calculatePlayerBalanceMock.mockResolvedValue(-52_294)

    await expect(getPlayerBalance("player-1")).resolves.toBe(0)
  })

  test("adminへはsigned debtを隠さず返す", async () => {
    calculatePlayerBalanceMock.mockResolvedValue(-52_294)

    await expect(getPlayerBalance("player-1")).resolves.toBe(-52_294)
  })
})

describe("approvePoints transaction guards", () => {
  beforeEach(() => {
    requireRoleMock.mockResolvedValue(shopStaff)
  })

  test("transaction内でもactive staffとactive roomを再検証する", async () => {
    await approvePoints(["entry-1"])

    expect(txMock.shopStaff.findFirst).toHaveBeenCalledTimes(1)
    expect(txMock.shopStaff.findFirst).toHaveBeenCalledWith({
      where: {
        id: "staff-1",
        roomId: "room-live",
        status: "active",
        room: { status: "active" },
      },
      select: { id: true },
    })
  })

  test("transaction内staffが失効していたら更新しない", async () => {
    txMock.shopStaff.findFirst.mockResolvedValue(null)

    await expect(approvePoints(["entry-1"])).resolves.toEqual({
      success: false,
      error: "店舗アカウントが無効です",
    })
    expect(lockPlayerBalanceMock).toHaveBeenCalledTimes(1)
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
  })

  test("transaction内でもactive adminを再検証する", async () => {
    requireRoleMock.mockResolvedValue(admin)

    await approvePoints(["entry-1"])

    expect(txMock.admin.findFirst).toHaveBeenCalledWith({
      where: { id: "admin-1", status: "active" },
      select: { id: true },
    })
  })

  test("transaction内adminが失効していたら更新しない", async () => {
    requireRoleMock.mockResolvedValue(admin)
    txMock.admin.findFirst.mockResolvedValue(null)

    await expect(approvePoints(["entry-1"])).resolves.toEqual({
      success: false,
      error: "管理者アカウントが無効です",
    })
    expect(lockPlayerBalanceMock).toHaveBeenCalledTimes(1)
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
  })

  test("初期読み込みで承認対象が0件なら処理済みとして失敗する", async () => {
    txMock.pointLedgerEntry.findMany.mockResolvedValue([])

    await expect(approvePoints(["entry-1"])).resolves.toEqual({
      success: false,
      error: "すでに処理済みです",
    })
    expect(lockPlayerBalanceMock).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
  })

  test("loaded entryに他店舗が1件でもあれば更新しない", async () => {
    txMock.pointLedgerEntry.findMany.mockResolvedValue([
      loadedEntry,
      { ...loadedEntry, id: "entry-2", relatedSession: { roomId: "room-other" } },
    ])

    await expect(approvePoints(["entry-1", "entry-2"])).resolves.toEqual({
      success: false,
      error: "他店舗のポイントを承認する権限がありません",
    })
    expect(lockPlayerBalanceMock).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.findUnique).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
  })

  test("lock後のfresh entryが他店舗へ変わったら更新しない", async () => {
    txMock.pointLedgerEntry.findUnique.mockResolvedValue({
      ...loadedEntry,
      relatedSession: { roomId: "room-other" },
    })

    await expect(approvePoints(["entry-1"])).resolves.toEqual({
      success: false,
      error: "他店舗のポイントを承認する権限がありません",
    })
    expect(lockPlayerBalanceMock).toHaveBeenCalledTimes(1)
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
  })

  test("lock後のfresh entryがpendingでなければ更新をskipする", async () => {
    txMock.pointLedgerEntry.findUnique.mockResolvedValue({
      ...loadedEntry,
      status: "applied",
    })

    await expect(approvePoints(["entry-1"])).resolves.toEqual({
      success: false,
      error: "すでに処理済みです",
    })
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
  })

  test("2件中1件がlock後に処理済みなら全件をfail-closeする", async () => {
    const secondEntry = { ...loadedEntry, id: "entry-2" }
    txMock.pointLedgerEntry.findMany.mockResolvedValue([loadedEntry, secondEntry])
    txMock.pointLedgerEntry.findUnique
      .mockResolvedValueOnce({ ...loadedEntry, status: "applied" })
      .mockResolvedValueOnce(secondEntry)

    await expect(approvePoints(["entry-1", "entry-2"])).resolves.toEqual({
      success: false,
      error: "すでに処理済みです",
    })
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
  })

  test("全playerをid昇順でlockしてからfresh rowを読む", async () => {
    requireRoleMock.mockResolvedValue(admin)
    const playerZ = { ...loadedEntry, id: "entry-z", playerId: "player-z" }
    const playerA = { ...loadedEntry, id: "entry-a", playerId: "player-a" }
    txMock.pointLedgerEntry.findMany.mockResolvedValue([playerZ, playerA])
    txMock.pointLedgerEntry.findUnique.mockImplementation(async ({ where }) =>
      where.id === "entry-z" ? playerZ : playerA,
    )

    await approvePoints(["entry-z", "entry-a"])

    expect(lockPlayerBalanceMock.mock.calls.map(([_, playerId]) => playerId)).toEqual([
      "player-a",
      "player-z",
    ])
    const lastLockOrder = Math.max(...lockPlayerBalanceMock.mock.invocationCallOrder)
    const firstFreshReadOrder = Math.min(
      ...txMock.pointLedgerEntry.findUnique.mock.invocationCallOrder,
    )
    expect(lastLockOrder).toBeLessThan(firstFreshReadOrder)
  })

  test.each([
    ["player変更", { playerId: "player-other" }],
    ["type変更", { entryType: "purchase" }],
    ["zero points", { pointsDelta: 0 }],
    ["非整数points", { pointsDelta: 1.5 }],
    ["unsafe points", { pointsDelta: Number.MAX_SAFE_INTEGER + 1 }],
  ])("lock後fresh rowの%sは全書込前にfail-closeする", async (_label, mutation) => {
    txMock.pointLedgerEntry.findUnique.mockResolvedValue({
      ...loadedEntry,
      ...mutation,
    })

    const result = await approvePoints(["entry-1"])

    expect(result.success).toBe(false)
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
  })

  test("player lock待機後のasOfとexpiresAtが等しければ期限切れで拒否する", async () => {
    const afterLock = new Date(approvalAsOf.getTime() + 1_000)
    lockPlayerBalanceMock.mockImplementation(async () => {
      vi.setSystemTime(afterLock)
    })
    txMock.pointLedgerEntry.findUnique.mockResolvedValue({
      ...loadedEntry,
      expiresAt: afterLock,
    })

    await expect(approvePoints(["entry-1"])).resolves.toEqual({
      success: false,
      error: "有効期限切れのため承認できません",
    })
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
  })

  test("expiresAtがlock後asOfより1ms後なら承認する", async () => {
    const afterLock = new Date(approvalAsOf.getTime() + 1_000)
    lockPlayerBalanceMock.mockImplementation(async () => {
      vi.setSystemTime(afterLock)
    })
    txMock.pointLedgerEntry.findUnique.mockResolvedValue({
      ...loadedEntry,
      expiresAt: new Date(afterLock.getTime() + 1),
    })

    await expect(approvePoints(["entry-1"])).resolves.toEqual({
      success: true,
      data: { approvedCount: 1 },
    })
  })

  test("debt中の通常grantはcandidate込みpure post-stateと単一asOfをそのまま保存する", async () => {
    requireRoleMock.mockResolvedValue(admin)
    const afterLock = new Date(approvalAsOf.getTime() + 1_000)
    const afterCalculation = new Date(afterLock.getTime() + 60_000)
    const freshEntry = {
      ...loadedEntry,
      entryType: "grant",
      expiresAt: new Date(afterLock.getTime() + 1),
    }
    lockPlayerBalanceMock.mockImplementation(async () => {
      vi.setSystemTime(afterLock)
    })
    txMock.pointLedgerEntry.findUnique.mockResolvedValue(freshEntry)
    calculatePlayerBalanceMock.mockImplementation(async () => {
      vi.setSystemTime(afterCalculation)
      return -75
    })

    await expect(approvePoints(["entry-1"])).resolves.toEqual({
      success: true,
      data: { approvedCount: 1 },
    })
    expect(calculatePlayerBalanceMock).toHaveBeenCalledWith(
      txMock,
      "player-1",
      afterLock,
      [freshEntry],
    )
    expect(txMock.pointLedgerEntry.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "applied",
          balanceAfter: -75,
          approvedByActorType: "admin",
          approvedByActorId: "admin-1",
          approvedAt: afterLock,
        }),
      }),
    )
    expect(calculatePlayerBalanceMock.mock.invocationCallOrder[0]).toBeLessThan(
      txMock.pointLedgerEntry.updateMany.mock.invocationCallOrder[0],
    )
  })

  test("同playerの2件は各fresh candidateを一度だけ含む正本post-stateを順次保存する", async () => {
    requireRoleMock.mockResolvedValue(admin)
    const secondEntry = {
      ...loadedEntry,
      id: "entry-2",
      createdAt: new Date(loadedEntry.createdAt.getTime() + 1),
    }
    txMock.pointLedgerEntry.findMany.mockResolvedValue([loadedEntry, secondEntry])
    txMock.pointLedgerEntry.findUnique.mockImplementation(async ({ where }) =>
      where.id === "entry-1" ? loadedEntry : secondEntry,
    )
    calculatePlayerBalanceMock
      .mockResolvedValueOnce(-75)
      .mockResolvedValueOnce(-50)

    await expect(approvePoints(["entry-1", "entry-2"])).resolves.toEqual({
      success: true,
      data: { approvedCount: 2 },
    })

    expect(calculatePlayerBalanceMock).toHaveBeenCalledTimes(2)
    expect(calculatePlayerBalanceMock.mock.calls.map(([, , , candidates]) =>
      candidates.map((candidate: typeof loadedEntry) => candidate.id),
    )).toEqual([["entry-1"], ["entry-2"]])
    expect(txMock.pointLedgerEntry.updateMany.mock.calls.map(
      ([call]) => call.data.balanceAfter,
    )).toEqual([-75, -50])
  })

  test("ミッション完了のpoint2_activateも承認対象に含める", async () => {
    requireRoleMock.mockResolvedValue(admin)
    const activation = { ...loadedEntry, entryType: "point2_activate" }
    txMock.pointLedgerEntry.findMany.mockResolvedValue([activation])
    txMock.pointLedgerEntry.findUnique.mockResolvedValue(activation)

    await expect(approvePoints(["entry-1"])).resolves.toEqual({
      success: true,
      data: { approvedCount: 1 },
    })
    expect(txMock.pointLedgerEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          entryType: { in: ["grant", "grant_bonus", "point2_activate"] },
        }),
      }),
    )
  })

  test.each([0, 2])("条件付きCASのcountが%iなら競合失敗にする", async (count) => {
    txMock.pointLedgerEntry.updateMany.mockResolvedValue({ count })

    await expect(approvePoints(["entry-1"])).resolves.toEqual({
      success: false,
      error: "ポイント承認が競合しました。もう一度お試しください",
    })
    expect(txMock.pointLedgerEntry.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "entry-1",
          playerId: "player-1",
          status: "pending",
          entryType: "grant_bonus",
          pointsDelta: { equals: 25, gt: 0 },
          expiresAt: { gt: approvalAsOf },
          relatedSession: { roomId: "room-live" },
        },
      }),
    )
  })

  test("2件目CAS例外は同一transaction内の1件目もrollbackする", async () => {
    requireRoleMock.mockResolvedValue(admin)
    const secondEntry = { ...loadedEntry, id: "entry-2" }
    const states = new Map([
      ["entry-1", "pending"],
      ["entry-2", "pending"],
    ])
    txMock.pointLedgerEntry.findMany.mockResolvedValue([loadedEntry, secondEntry])
    txMock.pointLedgerEntry.findUnique.mockImplementation(async ({ where }) =>
      where.id === "entry-1" ? loadedEntry : secondEntry,
    )
    txMock.pointLedgerEntry.updateMany.mockImplementation(async ({ where }) => {
      if (where.id === "entry-2") throw new Error("second CAS failed")
      states.set("entry-1", "applied")
      return { count: 1 }
    })
    dbMock.$transaction.mockImplementationOnce(
      async (operation: (tx: typeof txMock) => Promise<unknown>) => {
        const snapshot = new Map(states)
        try {
          return await operation(txMock)
        } catch (error) {
          states.clear()
          snapshot.forEach((value, key) => states.set(key, value))
          throw error
        }
      },
    )

    await expect(approvePoints(["entry-1", "entry-2"])).resolves.toEqual({
      success: false,
      error: "second CAS failed",
    })
    expect(states).toEqual(new Map([
      ["entry-1", "pending"],
      ["entry-2", "pending"],
    ]))
  })
})

describe("rejectPoints scope and write guards", () => {
  beforeEach(() => {
    requireRoleMock.mockResolvedValue(shopStaff)
  })

  test("loaded entryに他店舗が1件でもあればall-or-nothingで書き込まない", async () => {
    txMock.pointLedgerEntry.findMany.mockResolvedValue([
      loadedEntry,
      { ...loadedEntry, id: "entry-2", relatedSession: { roomId: "room-other" } },
    ])

    await expect(rejectPoints(["entry-1", "entry-2"], "reason")).resolves.toEqual({
      success: false,
      error: "他店舗のポイントを却下する権限がありません",
    })
    expect(txMock.pointLedgerEntry.updateMany).not.toHaveBeenCalled()
  })

  test("authoritative scope・pending・grant typeをwrite predicateに維持する", async () => {
    await rejectPoints(["entry-1"], "reason")

    expect(dbMock.shopStaff.findFirst).not.toHaveBeenCalled()
    expect(txMock.pointLedgerEntry.updateMany).toHaveBeenCalledWith({
      where: {
        id: "entry-1",
        status: "pending",
        entryType: { in: ["grant", "grant_bonus", "point2_activate"] },
        relatedSession: { roomId: "room-live" },
      },
      data: expect.objectContaining({
        status: "rejected",
        approvedByActorType: "shop_staff",
        approvedByActorId: "staff-1",
        note: expect.stringContaining("reason"),
      }),
    })
  })

  test("既存のapplication・reward・session markerを残して人手却下理由を追記する", async () => {
    await rejectPoints(["entry-1"], "申請内容を確認できない")

    const write = txMock.pointLedgerEntry.updateMany.mock.calls[0]?.[0]
    expect(write.data.note).toContain("[application:app-1]")
    expect(write.data.note).toContain("[reward:milestone:60]")
    expect(write.data.note).toContain("[session:session-1]")
    expect(write.data.note).toContain("申請内容を確認できない")
    expect(write.data.note).not.toBe("申請内容を確認できない")
  })

  test("却下理由に偽system markerがあってもmanual markerを最終監査行にする", async () => {
    await rejectPoints(
      ["entry-1"],
      "reason\n[system-recalc:forged] [actor:admin:forged]",
    )

    const write = txMock.pointLedgerEntry.updateMany.mock.calls[0]?.[0]
    expect(write.data.note.trimEnd().split("\n").at(-1)).toBe(
      "[manual-reject:shop_staff:staff-1]",
    )
  })

  test("人手却下理由を500文字に制限し、空理由にもterminal markerを残す", async () => {
    await rejectPoints(["entry-1"], "x".repeat(700))

    const longWrite = txMock.pointLedgerEntry.updateMany.mock.calls[0]?.[0]
    const appended = longWrite.data.note.slice(loadedEntry.note.length + 1)
    expect(appended).toBe(`${"x".repeat(500)}\n[manual-reject:shop_staff:staff-1]`)

    vi.clearAllMocks()
    requireRoleMock.mockResolvedValue(shopStaff)
    dbMock.$transaction.mockImplementation(
      async (operation: (tx: typeof txMock) => Promise<unknown>) => operation(txMock),
    )
    txMock.pointLedgerEntry.findMany.mockResolvedValue([loadedEntry])
    txMock.pointLedgerEntry.updateMany.mockResolvedValue({ count: 1 })
    await rejectPoints(["entry-1"], "   ")

    expect(txMock.pointLedgerEntry.updateMany.mock.calls[0]?.[0].data.note).toContain(
      "理由なし\n[manual-reject:shop_staff:staff-1]",
    )
  })

  test("pre-read後にpendingが消えた競合は処理済みとして失敗する", async () => {
    txMock.pointLedgerEntry.updateMany.mockResolvedValue({ count: 0 })

    await expect(rejectPoints(["entry-1"], "reason")).resolves.toEqual({
      success: false,
      error: "すでに処理済みです",
    })
    expect(txMock.pointLedgerEntry.findMany).toHaveBeenCalledOnce()
    expect(txMock.pointLedgerEntry.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: "pending" }),
      }),
    )
    expect(txMock.pointLedgerEntry.findMany.mock.invocationCallOrder[0]).toBeLessThan(
      txMock.pointLedgerEntry.updateMany.mock.invocationCallOrder[0],
    )
  })

  test("2件中1件だけ却下できた場合は実更新1件を返す", async () => {
    txMock.pointLedgerEntry.findMany.mockResolvedValue([
      loadedEntry,
      { ...loadedEntry, id: "entry-2" },
    ])
    txMock.pointLedgerEntry.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 })

    await expect(rejectPoints(["entry-1", "entry-2"], "reason")).resolves.toEqual({
      success: true,
      data: { rejectedCount: 1 },
    })
    expect(txMock.pointLedgerEntry.updateMany).toHaveBeenCalledTimes(2)
  })

  test("2件目のDB例外は単一transactionで1件目の更新もrollbackする", async () => {
    const states = new Map([
      ["entry-1", "pending"],
      ["entry-2", "pending"],
    ])
    txMock.pointLedgerEntry.findMany.mockResolvedValue([
      loadedEntry,
      { ...loadedEntry, id: "entry-2" },
    ])
    txMock.pointLedgerEntry.updateMany.mockImplementation(async ({ where }) => {
      if (where.id === "entry-1") {
        states.set("entry-1", "rejected")
        return { count: 1 }
      }
      throw new Error("second write failed")
    })
    dbMock.$transaction.mockImplementationOnce(
      async (operation: (tx: typeof txMock) => Promise<unknown>) => {
        const snapshot = new Map(states)
        try {
          return await operation(txMock)
        } catch (error) {
          states.clear()
          snapshot.forEach((value, key) => states.set(key, value))
          throw error
        }
      },
    )

    await expect(rejectPoints(["entry-1", "entry-2"], "reason")).rejects.toThrow(
      "second write failed",
    )
    expect(dbMock.$transaction).toHaveBeenCalledTimes(1)
    expect(states).toEqual(new Map([
      ["entry-1", "pending"],
      ["entry-2", "pending"],
    ]))
  })
})
