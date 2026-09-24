import { beforeEach, describe, expect, test, vi } from "vitest"

const requireShopContextMock = vi.hoisted(() => vi.fn())
const dbMock = vi.hoisted(() => ({
  $transaction: vi.fn(),
  $executeRaw: vi.fn(),
  pokerTable: {
    create: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    delete: vi.fn(),
  },
  rateOption: {
    findFirst: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
  },
  session: {
    count: vi.fn(),
  },
}))

vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: vi.fn(),
  requireShopContext: requireShopContextMock,
}))
vi.mock("@/lib/db", () => ({ db: dbMock }))

import {
  archiveTable,
  createTableWithRateLabel,
  deleteTable,
  updateTableWithRateLabel,
} from "@/lib/actions/master"

const createInput = {
  roomId: "room-a",
  name: "  Main Table  ",
  seatCount: 9,
  sortOrder: 0,
  rateLabels: [" 100/200 ", "200/400"],
  currencyCode: "PHP",
}

const updateInput = {
  name: "  Main Table  ",
  seatCount: 9,
  rateLabels: [" 100/200 ", "200/400"],
  currencyCode: "PHP",
}

function expectNoTableOrRateDatabaseAccess() {
  expect(dbMock.pokerTable.create).not.toHaveBeenCalled()
  expect(dbMock.pokerTable.findFirst).not.toHaveBeenCalled()
  expect(dbMock.pokerTable.update).not.toHaveBeenCalled()
  expect(dbMock.pokerTable.updateMany).not.toHaveBeenCalled()
  expect(dbMock.rateOption.findFirst).not.toHaveBeenCalled()
  expect(dbMock.rateOption.count).not.toHaveBeenCalled()
  expect(dbMock.rateOption.create).not.toHaveBeenCalled()
}

beforeEach(() => {
  vi.clearAllMocks()
  dbMock.$transaction.mockImplementation((callback: (tx: typeof dbMock) => unknown) => callback(dbMock))
  requireShopContextMock.mockResolvedValue({ role: "shop_staff", roomId: "room-a" })
  dbMock.pokerTable.create.mockResolvedValue({ id: "table-created" })
  dbMock.pokerTable.findFirst.mockResolvedValue({ id: "table-own" })
  dbMock.pokerTable.update.mockResolvedValue({ id: "table-own" })
  dbMock.pokerTable.updateMany.mockResolvedValue({ count: 1 })
  dbMock.pokerTable.delete.mockResolvedValue({ id: "table-own" })
  dbMock.rateOption.findFirst.mockResolvedValue({ id: "rate-existing" })
  dbMock.rateOption.count.mockResolvedValue(1)
  dbMock.rateOption.create.mockResolvedValue({ id: "rate-created" })
  dbMock.session.count.mockResolvedValue(0)
})

describe("table mutation live shop boundary", () => {
  test.each([
    ["create-with-label-invalid-input", () => createTableWithRateLabel({
      ...createInput,
      name: "   ",
    })],
    ["update-with-label", () => updateTableWithRateLabel("table-victim", "room-a", updateInput)],
    ["archive", () => archiveTable("table-victim", "room-a")],
  ] as const)("%sはlive context拒否を伝播しDBへ触れない", async (_name, call) => {
    const denied = new Error("shop account revoked")
    requireShopContextMock.mockRejectedValue(denied)

    await expect(call()).rejects.toBe(denied)
    expect(requireShopContextMock).toHaveBeenCalledOnce()
    expect(requireShopContextMock).toHaveBeenCalledWith("room-a")
    expectNoTableOrRateDatabaseAccess()
  })
})

describe("table rate-label input validation", () => {
  test.each([
    ["empty room", { ...createInput, roomId: "" }],
    ["blank name", { ...createInput, name: "   " }],
    ["long name", { ...createInput, name: "n".repeat(101) }],
    ["seat below minimum", { ...createInput, seatCount: 1 }],
    ["seat above maximum", { ...createInput, seatCount: 21 }],
    ["fractional seat", { ...createInput, seatCount: 9.5 }],
    ["negative sort", { ...createInput, sortOrder: -1 }],
    ["large sort", { ...createInput, sortOrder: 10_000 }],
    ["fractional sort", { ...createInput, sortOrder: 1.5 }],
    ["blank legacy label", { ...createInput, rateLabels: undefined, rateLabel: "   " }],
    ["long legacy label", { ...createInput, rateLabels: undefined, rateLabel: "r".repeat(31) }],
    ["empty label list wins over alias", { ...createInput, rateLabels: [], rateLabel: "fallback" }],
    ["invalid alias is still parsed with labels", { ...createInput, rateLabels: ["100/200"], rateLabel: "   " }],
    ["too many labels", { ...createInput, rateLabels: Array.from({ length: 21 }, (_, index) => `rate-${index}`) }],
    ["blank list label", { ...createInput, rateLabels: ["100/200", "   "] }],
    ["long list label", { ...createInput, rateLabels: ["r".repeat(31)] }],
    ["unsupported currency", { ...createInput, currencyCode: "USD" }],
  ])("create rejects %s after auth and before Prisma", async (_name, input) => {
    await expect(createTableWithRateLabel(input)).resolves.toEqual({
      success: false,
      error: "入力内容を確認してください",
    })
    expect(requireShopContextMock).toHaveBeenCalledOnce()
    expect(requireShopContextMock).toHaveBeenCalledWith(input.roomId)
    expectNoTableOrRateDatabaseAccess()
  })

  test.each([
    ["empty patch", {}],
    ["currency-only patch", { currencyCode: "PHP" }],
    ["blank name", { name: "   " }],
    ["long name", { name: "n".repeat(101) }],
    ["seat below minimum", { seatCount: 1 }],
    ["seat above maximum", { seatCount: 21 }],
    ["fractional seat", { seatCount: 9.5 }],
    ["blank legacy label", { rateLabel: "   " }],
    ["long legacy label", { rateLabel: "r".repeat(31) }],
    ["empty label list wins over alias", { rateLabels: [], rateLabel: "fallback" }],
    ["invalid alias is still parsed with labels", { rateLabels: ["100/200"], rateLabel: "   " }],
    ["too many labels", { rateLabels: Array.from({ length: 21 }, (_, index) => `rate-${index}`) }],
    ["blank list label", { rateLabels: ["100/200", "   "] }],
    ["long list label", { rateLabels: ["r".repeat(31)] }],
    ["unsupported currency", { name: "Valid", currencyCode: "USD" }],
    ["sortOrder is not an update field", { sortOrder: 1 }],
  ])("update rejects %s after auth and before Prisma", async (_name, input) => {
    await expect(
      updateTableWithRateLabel(
        "table-own",
        "room-a",
        input as unknown as Parameters<typeof updateTableWithRateLabel>[2],
      ),
    ).resolves.toEqual({ success: false, error: "入力内容を確認してください" })
    expect(requireShopContextMock).toHaveBeenCalledOnce()
    expect(requireShopContextMock).toHaveBeenCalledWith("room-a")
    expectNoTableOrRateDatabaseAccess()
  })

  test("create keeps the legacy error when neither rate alias is supplied", async () => {
    const inputWithoutRates = {
      roomId: createInput.roomId,
      name: createInput.name,
      seatCount: createInput.seatCount,
      sortOrder: createInput.sortOrder,
      currencyCode: createInput.currencyCode,
    }

    await expect(createTableWithRateLabel(inputWithoutRates)).resolves.toEqual({
      success: false,
      error: "レートを入力してください",
    })
    expect(requireShopContextMock).toHaveBeenCalledWith("room-a")
    expectNoTableOrRateDatabaseAccess()
  })

  test("create trims parsed data and gives rateLabels precedence over rateLabel", async () => {
    dbMock.rateOption.findFirst
      .mockResolvedValueOnce({ id: "rate-first" })
      .mockResolvedValueOnce({ id: "rate-second" })

    const inputWithExtra = {
      ...createInput,
      rateLabel: "ignored-fallback",
      unexpected: "not-for-prisma",
    }
    await expect(createTableWithRateLabel(inputWithExtra)).resolves.toEqual({
      success: true,
      data: { id: "table-created" },
    })

    expect(dbMock.rateOption.findFirst).toHaveBeenCalledTimes(2)
    expect(dbMock.rateOption.findFirst).toHaveBeenNthCalledWith(1, {
      where: { roomId: "room-a", label: "100/200", status: "active" },
      select: { id: true },
    })
    expect(dbMock.rateOption.findFirst).toHaveBeenNthCalledWith(2, {
      where: { roomId: "room-a", label: "200/400", status: "active" },
      select: { id: true },
    })
    expect(dbMock.pokerTable.create).toHaveBeenCalledWith({
      data: {
        roomId: "room-a",
        name: "Main Table",
        seatCount: 9,
        sortOrder: 0,
        rateOptionId: "rate-first",
        rateOptions: { connect: [{ id: "rate-first" }, { id: "rate-second" }] },
      },
    })
  })

  test.each([
    [2, 0],
    [20, 9_999],
  ])("create accepts seat %i and sort %i boundaries with legacy alias", async (seatCount, sortOrder) => {
    await expect(createTableWithRateLabel({
      roomId: "room-a",
      name: ` ${"n".repeat(100)} `,
      seatCount,
      sortOrder,
      rateLabel: ` ${"r".repeat(30)} `,
      currencyCode: "KRW",
    })).resolves.toEqual({ success: true, data: { id: "table-created" } })

    expect(dbMock.rateOption.findFirst).toHaveBeenCalledWith({
      where: { roomId: "room-a", label: "r".repeat(30), status: "active" },
      select: { id: true },
    })
    expect(dbMock.pokerTable.create).toHaveBeenCalledWith({
      data: {
        roomId: "room-a",
        name: "n".repeat(100),
        seatCount,
        sortOrder,
        rateOptionId: "rate-existing",
        rateOptions: { connect: [{ id: "rate-existing" }] },
      },
    })
  })
})

describe("updateTableWithRateLabel room scope", () => {
  test("別roomまたはmissing tableはrate副作用より先にnot-foundを返す", async () => {
    dbMock.pokerTable.findFirst.mockResolvedValue(null)

    await expect(
      updateTableWithRateLabel("table-victim", "room-a", updateInput),
    ).resolves.toEqual({ success: false, error: "テーブルが見つかりません" })

    expect(dbMock.pokerTable.findFirst).toHaveBeenCalledWith({
      where: { id: "table-victim", roomId: "room-a" },
      select: { id: true },
    })
    expect(dbMock.rateOption.findFirst).not.toHaveBeenCalled()
    expect(dbMock.rateOption.count).not.toHaveBeenCalled()
    expect(dbMock.rateOption.create).not.toHaveBeenCalled()
    expect(dbMock.pokerTable.update).not.toHaveBeenCalled()
    expect(dbMock.pokerTable.updateMany).not.toHaveBeenCalled()
  })

  test("own-room active rateだけを解決し最終nested updateにもroom predicateを付ける", async () => {
    dbMock.rateOption.findFirst
      .mockResolvedValueOnce({ id: "rate-existing" })
      .mockResolvedValueOnce(null)

    await expect(
      updateTableWithRateLabel("table-own", "room-a", {
        ...updateInput,
        rateLabel: "ignored-fallback",
        rateAmounts: { "200/400": 500 },
      }),
    ).resolves.toEqual({ success: true, data: undefined })

    expect(dbMock.rateOption.findFirst).toHaveBeenNthCalledWith(1, {
      where: { roomId: "room-a", label: "100/200", status: "active" },
      select: { id: true },
    })
    expect(dbMock.rateOption.findFirst).toHaveBeenNthCalledWith(2, {
      where: { roomId: "room-a", label: "200/400", status: "active" },
      select: { id: true },
    })
    expect(dbMock.rateOption.count).toHaveBeenCalledWith({ where: { roomId: "room-a" } })
    expect(dbMock.rateOption.create).toHaveBeenCalledWith({
      data: {
        roomId: "room-a",
        label: "200/400",
        amountMinor: 500,
        currencyCode: "PHP",
        sortOrder: 1,
      },
      select: { id: true },
    })
    expect(dbMock.pokerTable.update).toHaveBeenCalledWith({
      where: { id: "table-own", roomId: "room-a" },
      data: {
        name: "Main Table",
        seatCount: 9,
        rateOptionId: "rate-existing",
        rateOptions: {
          set: [{ id: "rate-existing" }, { id: "rate-created" }],
        },
      },
    })
  })

  test("金額の指定が無い新しいレートは、レート名の「/」の右側の数字を金額にして作る", async () => {
    dbMock.rateOption.findFirst
      .mockResolvedValueOnce({ id: "rate-existing" })
      .mockResolvedValueOnce(null)

    await expect(
      updateTableWithRateLabel("table-own", "room-a", updateInput),
    ).resolves.toEqual({ success: true, data: undefined })
    expect(dbMock.rateOption.create).toHaveBeenCalledWith({
      data: {
        roomId: "room-a",
        label: "200/400",
        amountMinor: 400,
        currencyCode: "PHP",
        sortOrder: 1,
      },
      select: { id: true },
    })
  })

  test("金額を決められない新しいレートは作らず、何も書き込まずにエラーを返す", async () => {
    dbMock.rateOption.findFirst.mockResolvedValue(null)

    await expect(
      updateTableWithRateLabel("table-own", "room-a", { ...updateInput, rateLabels: ["100/200", "NL Hold'em"] }),
    ).resolves.toEqual({ success: false, error: "レート「NL Hold'em」は「25/50」のように数字で入力してください" })
    expect(dbMock.rateOption.create).not.toHaveBeenCalled()
    expect(dbMock.pokerTable.update).not.toHaveBeenCalled()

    await expect(createTableWithRateLabel({ ...createInput, rateLabels: ["High Stakes"] })).resolves.toEqual({
      success: false,
      error: "レート「High Stakes」は「25/50」のように数字で入力してください",
    })
    expect(dbMock.rateOption.create).not.toHaveBeenCalled()
    expect(dbMock.pokerTable.create).not.toHaveBeenCalled()
  })

  test("legacy singular rateLabelだけでもtrim後にscoped lookupとwriteを行う", async () => {
    await expect(
      updateTableWithRateLabel("table-own", "room-a", {
        rateLabel: "  100/200  ",
        currencyCode: "JPY",
      }),
    ).resolves.toEqual({ success: true, data: undefined })

    expect(dbMock.pokerTable.findFirst).toHaveBeenCalledWith({
      where: { id: "table-own", roomId: "room-a" },
      select: { id: true },
    })
    expect(dbMock.rateOption.findFirst).toHaveBeenCalledWith({
      where: { roomId: "room-a", label: "100/200", status: "active" },
      select: { id: true },
    })
    expect(dbMock.pokerTable.update).toHaveBeenCalledWith({
      where: { id: "table-own", roomId: "room-a" },
      data: {
        rateOptionId: "rate-existing",
        rateOptions: { set: [{ id: "rate-existing" }] },
      },
    })
  })

  test("input側のroomIdを無視して引数roomIdをscopeに固定する", async () => {
    const injectedInput = { name: "  Renamed  ", roomId: "room-victim" }

    await expect(
      updateTableWithRateLabel("table-own", "room-a", injectedInput),
    ).resolves.toEqual({ success: true, data: undefined })

    expect(dbMock.pokerTable.findFirst).toHaveBeenCalledWith({
      where: { id: "table-own", roomId: "room-a" },
      select: { id: true },
    })
    expect(dbMock.pokerTable.update).toHaveBeenCalledWith({
      where: { id: "table-own", roomId: "room-a" },
      data: { name: "Renamed" },
    })
  })

  test("precheck後のP2025は成功扱いせず同じnot-found契約を返す", async () => {
    dbMock.pokerTable.update.mockRejectedValue({ code: "P2025" })

    await expect(
      updateTableWithRateLabel("table-own", "room-a", {
        name: "Table renamed",
      }),
    ).resolves.toEqual({ success: false, error: "テーブルが見つかりません" })
    expect(dbMock.pokerTable.update).toHaveBeenCalledWith({
      where: { id: "table-own", roomId: "room-a" },
      data: { name: "Table renamed" },
    })
  })

  test("P2025以外のwrite errorは既存のgeneric契約を維持する", async () => {
    dbMock.pokerTable.update.mockRejectedValue(new Error("database unavailable"))

    await expect(
      updateTableWithRateLabel("table-own", "room-a", { name: "Table renamed" }),
    ).resolves.toEqual({ success: false, error: "テーブルの更新に失敗しました" })
  })

  test("active adminも選択roomを更新できる", async () => {
    requireShopContextMock.mockResolvedValue({ role: "admin" })

    await expect(
      updateTableWithRateLabel("table-own", "room-a", { seatCount: 8 }),
    ).resolves.toEqual({ success: true, data: undefined })
    expect(requireShopContextMock).toHaveBeenCalledWith("room-a")
    expect(dbMock.pokerTable.update).toHaveBeenCalledWith({
      where: { id: "table-own", roomId: "room-a" },
      data: { seatCount: 8 },
    })
  })
})

describe("archiveTable room scope", () => {
  test("別roomまたはmissing tableはcount zeroでnot-foundを返す", async () => {
    dbMock.pokerTable.updateMany.mockResolvedValue({ count: 0 })

    await expect(archiveTable("table-victim", "room-a")).resolves.toEqual({
      success: false,
      error: "テーブルが見つかりません",
    })
    expect(dbMock.pokerTable.updateMany).toHaveBeenCalledWith({
      where: { id: "table-victim", roomId: "room-a" },
      data: { status: "archived" },
    })
    expect(dbMock.pokerTable.update).not.toHaveBeenCalled()
  })

  test("own-room count oneだけ成功する", async () => {
    await expect(archiveTable("table-own", "room-a")).resolves.toEqual({
      success: true,
      data: undefined,
    })
    expect(dbMock.pokerTable.updateMany).toHaveBeenCalledWith({
      where: { id: "table-own", roomId: "room-a" },
      data: { status: "archived" },
    })
  })

  test("active adminも選択roomをarchiveできる", async () => {
    requireShopContextMock.mockResolvedValue({ role: "admin" })

    await expect(archiveTable("table-own", "room-a")).resolves.toEqual({
      success: true,
      data: undefined,
    })
    expect(requireShopContextMock).toHaveBeenCalledWith("room-a")
    expect(dbMock.pokerTable.updateMany).toHaveBeenCalledWith({
      where: { id: "table-own", roomId: "room-a" },
      data: { status: "archived" },
    })
  })
})

describe("deleteTable room scope", () => {
  test("別roomのテーブルはactiveSessionsチェックより先にnot-foundを返す", async () => {
    dbMock.pokerTable.findFirst.mockResolvedValue(null)

    await expect(deleteTable("table-victim", "room-a")).resolves.toEqual({
      success: false,
      error: "テーブルが見つかりません",
    })
    expect(dbMock.pokerTable.findFirst).toHaveBeenCalledWith({
      where: { id: "table-victim", roomId: "room-a" },
      select: { id: true },
    })
    expect(dbMock.session.count).not.toHaveBeenCalled()
    expect(dbMock.pokerTable.delete).not.toHaveBeenCalled()
  })

  test("own-roomのテーブルはアクティブセッションが無ければ削除する", async () => {
    await expect(deleteTable("table-own", "room-a")).resolves.toEqual({
      success: true,
      data: undefined,
    })
    expect(dbMock.session.count).toHaveBeenCalledWith({
      where: { currentTableId: "table-own", status: { in: ["active", "on_break"] } },
    })
    expect(dbMock.pokerTable.delete).toHaveBeenCalledWith({ where: { id: "table-own", roomId: "room-a" } })
  })

  test("own-roomでもアクティブセッションがあれば削除しない", async () => {
    dbMock.session.count.mockResolvedValue(1)

    await expect(deleteTable("table-own", "room-a")).resolves.toEqual({
      success: false,
      error: "稼働中のセッションがあるため削除できません。先にセッションを終了してください。",
    })
    expect(dbMock.pokerTable.delete).not.toHaveBeenCalled()
  })
})
