import { beforeEach, expect, test, vi } from "vitest"
import { Prisma } from "@/generated/prisma/client"

const mocks = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), delete: vi.fn(), transaction: vi.fn() }))
vi.mock("@/lib/auth/require-role", () => ({
  requireAuth: vi.fn(async () => ({ id: "admin-1", role: "admin" })),
  requireAdmin: vi.fn(), requireRole: vi.fn(),
  requirePlayer: vi.fn(async () => ({ id: "player-1", role: "player" })),
}))
vi.mock("@/lib/db", () => ({ db: {
  exchangeMenu: { create: mocks.create, update: mocks.update, delete: mocks.delete },
  $transaction: mocks.transaction,
} }))
import { approveExchangeRequest, createExchangeMenu, deleteExchangeMenu, markTicketAsUsed, rejectExchangeRequest, updateExchangeMenu } from "./exchange"

const menu = { name: "QA menu", pricePoints: 100, category: "meal" as const, status: "active" as const, sortOrder: 0 }
const operations = [
  { name: "create", run: () => createExchangeMenu(menu), error: "作成に失敗しました" },
  { name: "update", run: () => updateExchangeMenu("menu-1", menu), error: "更新に失敗しました" },
  { name: "delete", run: () => deleteExchangeMenu("menu-1"), error: "削除に失敗しました" },
  { name: "approve", run: () => approveExchangeRequest("request-1"), error: "承認処理に失敗しました" },
  { name: "reject", run: () => rejectExchangeRequest("request-1"), error: "却下処理に失敗しました" },
  { name: "use", run: () => markTicketAsUsed("request-1"), error: "使用済みへの変更に失敗しました" },
]

beforeEach(() => {
  vi.resetAllMocks()
  mocks.create.mockResolvedValue({ id: "menu-1" })
})

for (const failure of [
  new Error("private database host, query and account details"),
  new Prisma.PrismaClientUnknownRequestError("private database host, query and account details", { clientVersion: "7.10.0" }),
]) {
  test.each(operations)(`$name does not expose ${failure.name}`, async operation => {
    for (const mock of Object.values(mocks)) mock.mockRejectedValue(failure)
    expect(await operation.run()).toEqual({ success: false, error: operation.error })
  })
}

test.each(["pricePoints", "sortOrder"])("rejects out-of-range %s before writing", async field => {
  const input = { ...menu, [field]: 2_147_483_648 }
  expect((await createExchangeMenu(input)).success).toBe(false)
  expect((await updateExchangeMenu("menu-1", input)).success).toBe(false)
  expect(mocks.create).not.toHaveBeenCalled()
  expect(mocks.update).not.toHaveBeenCalled()
})

test("accepts the exact integer boundary", async () => {
  expect(await createExchangeMenu({ ...menu, pricePoints: 2_147_483_647, sortOrder: 2_147_483_647 })).toEqual({ success: true, data: { id: "menu-1" } })
})

test.each([
  { run: () => approveExchangeRequest("missing"), error: "申請が見つかりません" },
  { run: () => rejectExchangeRequest("missing"), error: "申請が見つかりません" },
  { run: () => markTicketAsUsed("missing"), error: "チケットが見つかりません" },
])("keeps actionable missing-record errors", async ({ run, error }) => {
  mocks.transaction.mockImplementation(async operation => operation({ pointExchangeRequest: { findUnique: vi.fn(async () => null) } }))
  expect(await run()).toEqual({ success: false, error })
})
