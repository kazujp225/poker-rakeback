import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import * as React from "react"
import { type ReactElement, type ReactNode } from "react"
import type { PlayerPlayTimeSummary, PlayTimePromoSummary } from "@/lib/sessions/play-time-summary"

type Effect = () => void | (() => void)
type EffectRecord = { deps?: readonly unknown[]; cleanup?: () => void }
type MemoRecord = { deps?: readonly unknown[]; value: unknown }
type ElementProps = { children?: ReactNode; disabled?: boolean; onClick?: () => void }

const hookHarness = vi.hoisted(() => {
  let states: unknown[] = []
  let refs: Array<{ current: unknown }> = []
  let memos: MemoRecord[] = []
  let effects: EffectRecord[] = []
  let pending: Array<{ index: number; effect: Effect }> = []
  let stateCursor = 0
  let refCursor = 0
  let memoCursor = 0
  let effectCursor = 0
  const depsEqual = (left?: readonly unknown[], right?: readonly unknown[]) =>
    left?.length === right?.length && left?.every((value, index) => Object.is(value, right?.[index]))

  return {
    reset() {
      for (const record of effects) record.cleanup?.()
      states = []
      refs = []
      memos = []
      effects = []
      pending = []
    },
    beginRender() {
      stateCursor = 0
      refCursor = 0
      memoCursor = 0
      effectCursor = 0
      pending = []
    },
    useState<T>(initial: T | (() => T)) {
      const index = stateCursor++
      if (!(index in states)) states[index] = typeof initial === "function" ? (initial as () => T)() : initial
      const setState = (next: T | ((current: T) => T)) => {
        states[index] = typeof next === "function"
          ? (next as (current: T) => T)(states[index] as T)
          : next
      }
      return [states[index] as T, setState] as const
    },
    useRef<T>(initial: T) {
      const index = refCursor++
      if (!(index in refs)) refs[index] = { current: initial }
      return refs[index] as { current: T }
    },
    useCallback<T>(callback: T, deps?: readonly unknown[]) {
      const index = memoCursor++
      const previous = memos[index]
      if (!previous || !depsEqual(previous.deps, deps)) memos[index] = { deps, value: callback }
      return memos[index].value as T
    },
    useEffect(effect: Effect, deps?: readonly unknown[]) {
      const index = effectCursor++
      const previous = effects[index]
      if (depsEqual(previous?.deps, deps)) return
      effects[index] = { deps, cleanup: previous?.cleanup }
      pending.push({ index, effect })
    },
    async flushEffects() {
      const next = pending
      pending = []
      for (const { index, effect } of next) {
        effects[index]?.cleanup?.()
        const cleanup = effect()
        effects[index] = { ...effects[index], cleanup: typeof cleanup === "function" ? cleanup : undefined }
      }
      await settle()
    },
    unmount() {
      for (const record of effects) record.cleanup?.()
      effects = []
      pending = []
    },
  }
})

const fetchMock = vi.hoisted(() => vi.fn())
const pointsSummaryMock = vi.hoisted(() => vi.fn())
const approvedRoomsMock = vi.hoisted(() => vi.fn(async (_playerId: string) => [] as Array<{ id: string }>))
const setIntervalMock = vi.hoisted(() => vi.fn((_callback: () => void, _delay: number) => 1))
const clearIntervalMock = vi.hoisted(() => vi.fn())
const storeState = vi.hoisted(() => ({
  current: {
    auth: { role: "player", playerId: "player-1" },
    players: [{ id: "player-1", screenName: "Alice", registrationStage: "tier1", lastActiveAt: null }],
    promoApplications: [] as Array<{ id: string; playerId: string; adminStatus: string }>,
  },
}))

vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react")
  return {
    ...actual,
    useState: hookHarness.useState,
    useRef: hookHarness.useRef,
    useCallback: hookHarness.useCallback,
    useEffect: hookHarness.useEffect,
  }
})
vi.mock("next/link", () => ({ default: "a" }))
vi.mock("@/lib/actions/points", () => ({ getPlayerPointsSummary: pointsSummaryMock }))
vi.mock("@/lib/actions/sessions", () => ({ getApprovedRoomsForPlayer: approvedRoomsMock }))
vi.mock("@/lib/mock-store/provider", () => ({ useMockStore: () => ({ state: storeState.current }) }))
vi.mock("@/lib/mock-store/selectors", () => ({
  formatJst: () => "-",
  getActiveSessionOfPlayer: () => undefined,
  getPendingPointsOfPlayer: () => 4321,
  getPlayerBalance: () => 987654,
  getRoomById: () => undefined,
}))
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ locale: "ja", t: (key: string) => key }) }))
vi.mock("@/components/player/player-active-promotions", () => ({ PlayerActivePromotions: () => null }))

let PlayerPlayTimeSummary: typeof import("./player-play-time-summary")["PlayerPlayTimeSummary"]
let ActivePromotionProgress: typeof import("./active-promotion-progress")["ActivePromotionProgress"]
let PlayerAccountOverview: typeof import("./player-account-overview")["PlayerAccountOverview"]

beforeAll(async () => {
  ;(globalThis as typeof globalThis & { React?: typeof React }).React = React
  Object.defineProperty(globalThis, "fetch", { value: fetchMock, configurable: true })
  Object.defineProperty(globalThis, "window", {
    value: { setInterval: setIntervalMock, clearInterval: clearIntervalMock },
    configurable: true,
  })
  ;({ PlayerPlayTimeSummary } = await import("./player-play-time-summary"))
  ;({ ActivePromotionProgress } = await import("./active-promotion-progress"))
  ;({ PlayerAccountOverview } = await import("./player-account-overview"))
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, "React")
  Reflect.deleteProperty(globalThis, "fetch")
  Reflect.deleteProperty(globalThis, "window")
})

beforeEach(() => {
  vi.clearAllMocks()
  hookHarness.reset()
  storeState.current = {
    auth: { role: "player", playerId: "player-1" },
    players: [{ id: "player-1", screenName: "Alice", registrationStage: "tier1", lastActiveAt: null }],
    promoApplications: [],
  }
})

async function settle() {
  for (let index = 0; index < 10; index += 1) await Promise.resolve()
}

async function render(renderComponent: () => ReactElement | null) {
  hookHarness.beginRender()
  const tree = renderComponent()
  await hookHarness.flushEffects()
  return tree
}

function renderWithoutEffects(renderComponent: () => ReactElement | null) {
  hookHarness.beginRender()
  return renderComponent()
}

function textContent(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(textContent).join("")
  if (!node || typeof node !== "object" || !("props" in node)) return ""
  return textContent((node as ReactElement<ElementProps>).props.children)
}

function findElement(node: ReactNode, text: string): ReactElement<ElementProps> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, text)
      if (found) return found
    }
    return null
  }
  if (!node || typeof node !== "object" || !("props" in node)) return null
  const element = node as ReactElement<ElementProps>
  const child = findElement(element.props.children, text)
  if (child) return child
  return textContent(element.props.children).trim() === text ? element : null
}

function renderedPromotionMinutes(node: ReactNode): number[] {
  if (Array.isArray(node)) return node.flatMap(renderedPromotionMinutes)
  if (!node || typeof node !== "object" || !("props" in node)) return []
  const element = node as ReactElement<ElementProps & { promotion?: PlayTimePromoSummary }>
  const own = element.props.promotion ? [element.props.promotion.totalMinutes] : []
  return [...own, ...renderedPromotionMinutes(element.props.children)]
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, reject, resolve }
}

function response(data: PlayerPlayTimeSummary) {
  return { ok: true, json: async () => data }
}

function promotion(applicationId: string, title: string, totalMinutes: number): PlayTimePromoSummary {
  return {
    applicationId,
    promotionId: `promotion-${applicationId}`,
    promotionTitle: title,
    venue: "Known Room",
    visitStartDate: "2026-08-01",
    visitEndDate: "2026-08-31",
    totalMinutes,
    includesActive: true,
    monthly: [],
    daily: [],
  }
}

function playTimeSummary(
  playerId: string,
  totalMinutes: number,
  promotions: PlayTimePromoSummary[] = [],
): PlayerPlayTimeSummary {
  return {
    playerId,
    scope: "all_target_rooms",
    scopeRoomName: null,
    generatedAt: "2026-08-28T00:00:00.000Z",
    overall: { totalMinutes, includesActive: false, monthly: [], daily: [] },
    promotions,
  }
}

function intervalCallback(delay: number) {
  return setIntervalMock.mock.calls.find((call) => call[1] === delay)?.[0]
}

function latestIntervalCallback(delay: number) {
  const matching = setIntervalMock.mock.calls.filter((call) => call[1] === delay)
  return matching[matching.length - 1]?.[0]
}

describe("player data fetch errors", () => {
  test("play-time first failure shows a retryable error instead of forged zero data", async () => {
    fetchMock.mockRejectedValue(new Error("raw network detail"))
    await render(() => PlayerPlayTimeSummary({ playerId: "player-1" }))

    const tree = await render(() => PlayerPlayTimeSummary({ playerId: "player-1" }))
    const text = textContent(tree)

    expect(text).toContain("稼働時間を取得できませんでした")
    expect(text).not.toContain("0分")
    expect(text).not.toContain("raw network detail")
  })

  test("promotion first failure is visible and retryable instead of looking like an empty success", async () => {
    fetchMock.mockRejectedValue(new Error("offline"))
    await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))

    const tree = await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))
    const text = textContent(tree)

    expect(text).toContain("プロモーション情報を取得できませんでした")
    expect(text).toContain("再試行")
  })

  test("account first failure never falls back to mock point numbers", async () => {
    pointsSummaryMock.mockRejectedValue(new Error("db unavailable"))
    await render(() => PlayerAccountOverview())

    const tree = await render(() => PlayerAccountOverview())
    const text = textContent(tree)

    expect(text).toContain("取得できませんでした")
    expect(text).toContain("再読み込み")
    expect(text).not.toContain("987,654")
    expect(text).not.toContain("4,321")
  })

  test("account next action counts admin-approved target rooms, not shop approvals", async () => {
    storeState.current = {
      ...storeState.current,
      players: [{ id: "player-1", screenName: "Alice", registrationStage: "tier2_approved", lastActiveAt: null }],
    }
    pointsSummaryMock.mockResolvedValue(null)

    approvedRoomsMock.mockResolvedValue([{ id: "room-1" }])
    await render(() => PlayerAccountOverview())
    const ready = textContent(await render(() => PlayerAccountOverview()))
    expect(approvedRoomsMock).toHaveBeenCalledWith("player-1")
    expect(ready).toContain("稼働開始できます")
    expect(ready).not.toContain("認証待ち")

    hookHarness.reset()
    approvedRoomsMock.mockResolvedValue([])
    await render(() => PlayerAccountOverview())
    const none = textContent(await render(() => PlayerAccountOverview()))
    expect(none).toContain("稼働できるポーカールームがありません")
  })

  test("account next action prefers startable rooms over another pending application", async () => {
    storeState.current = {
      ...storeState.current,
      players: [{ id: "player-1", screenName: "Alice", registrationStage: "tier2_approved", lastActiveAt: null }],
      promoApplications: [{ id: "app-pending", playerId: "player-1", adminStatus: "pending" }],
    }
    pointsSummaryMock.mockResolvedValue(null)
    approvedRoomsMock.mockResolvedValue([{ id: "room-1" }, { id: "room-2" }])

    await render(() => PlayerAccountOverview())
    const text = textContent(await render(() => PlayerAccountOverview()))
    expect(text).toContain("稼働開始できます")
    expect(text).not.toContain("管理者が書類を確認中")
  })

  test("account room lookup failure is not shown as ready or as zero rooms", async () => {
    storeState.current = {
      ...storeState.current,
      players: [{ id: "player-1", screenName: "Alice", registrationStage: "tier2_approved", lastActiveAt: null }],
      promoApplications: [],
    }
    pointsSummaryMock.mockResolvedValue(null)
    approvedRoomsMock.mockRejectedValue(new Error("db unavailable"))

    await render(() => PlayerAccountOverview())
    const text = textContent(await render(() => PlayerAccountOverview()))
    expect(text).toContain("稼働できる店舗を取得できませんでした")
    expect(text).toContain("再試行")
    expect(text).not.toContain("稼働開始できます")
    expect(text).not.toContain("稼働できるポーカールームがありません")
    expect(text).not.toContain("db unavailable")
  })

  test("play-time treats a successful zero as real data", async () => {
    fetchMock.mockResolvedValue(response(playTimeSummary("player-1", 0)))
    await render(() => PlayerPlayTimeSummary({ playerId: "player-1" }))

    const tree = await render(() => PlayerPlayTimeSummary({ playerId: "player-1" }))

    expect(renderedPromotionMinutes(tree)).toContain(0)
    expect(textContent(tree)).not.toContain("稼働時間を取得できませんでした")
  })

  test("play-time keeps last-known-good data when a poll fails", async () => {
    fetchMock.mockResolvedValueOnce(response(playTimeSummary("player-1", 120)))
    await render(() => PlayerPlayTimeSummary({ playerId: "player-1" }))
    await render(() => PlayerPlayTimeSummary({ playerId: "player-1" }))
    fetchMock.mockRejectedValueOnce(new Error("offline"))

    intervalCallback(60_000)?.()
    await settle()
    const tree = await render(() => PlayerPlayTimeSummary({ playerId: "player-1" }))
    const text = textContent(tree)

    expect(renderedPromotionMinutes(tree)).toContain(120)
    expect(text).toContain("稼働時間を取得できませんでした")
  })

  test("play-time retry recovers from an initial failure", async () => {
    fetchMock
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(response(playTimeSummary("player-1", 30)))
    await render(() => PlayerPlayTimeSummary({ playerId: "player-1" }))
    const failed = await render(() => PlayerPlayTimeSummary({ playerId: "player-1" }))

    findElement(failed, "↻ 更新")?.props.onClick?.()
    await settle()
    const recovered = await render(() => PlayerPlayTimeSummary({ playerId: "player-1" }))

    expect(renderedPromotionMinutes(recovered)).toContain(30)
    expect(textContent(recovered)).not.toContain("稼働時間を取得できませんでした")
  })

  test("play-time hides the previous owner before the new effect runs", async () => {
    fetchMock.mockResolvedValueOnce(response(playTimeSummary("player-1", 120)))
    await render(() => PlayerPlayTimeSummary({ playerId: "player-1" }))
    await render(() => PlayerPlayTimeSummary({ playerId: "player-1" }))
    fetchMock.mockReturnValueOnce(new Promise(() => undefined))

    const beforeEffect = renderWithoutEffects(() => PlayerPlayTimeSummary({ playerId: "player-2" }))

    expect(renderedPromotionMinutes(beforeEffect)).not.toContain(120)
    await hookHarness.flushEffects()
  })

  test("play-time ignores an older overlapping response and an unmounted response", async () => {
    const older = deferred<ReturnType<typeof response>>()
    const latest = deferred<ReturnType<typeof response>>()
    fetchMock.mockReturnValueOnce(older.promise).mockReturnValueOnce(latest.promise)
    await render(() => PlayerPlayTimeSummary({ playerId: "player-1" }))

    intervalCallback(60_000)?.()
    latest.resolve(response(playTimeSummary("player-1", 45)))
    await settle()
    older.resolve(response(playTimeSummary("player-1", 999)))
    await settle()
    const latestTree = await render(() => PlayerPlayTimeSummary({ playerId: "player-1" }))

    expect(renderedPromotionMinutes(latestTree)).toContain(45)
    expect(renderedPromotionMinutes(latestTree)).not.toContain(999)

    const afterUnmount = deferred<ReturnType<typeof response>>()
    fetchMock.mockReturnValueOnce(afterUnmount.promise)
    intervalCallback(60_000)?.()
    hookHarness.unmount()
    afterUnmount.resolve(response(playTimeSummary("player-1", 888)))
    await settle()
    const unmountedTree = renderWithoutEffects(() => PlayerPlayTimeSummary({ playerId: "player-1" }))
    expect(renderedPromotionMinutes(unmountedTree)).toContain(45)
    expect(renderedPromotionMinutes(unmountedTree)).not.toContain(888)
  })

  test("promotion distinguishes a real empty success from an error", async () => {
    fetchMock.mockResolvedValue(response(playTimeSummary("player-1", 0, [])))
    await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))

    const tree = await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))

    expect(tree).toBeNull()
  })

  test("promotion shows a poll error even when last-known-good is an empty list", async () => {
    fetchMock.mockResolvedValueOnce(response(playTimeSummary("player-1", 0, [])))
    await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))
    await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))
    fetchMock.mockRejectedValueOnce(new Error("offline"))

    intervalCallback(60_000)?.()
    await settle()
    const tree = await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))

    expect(textContent(tree)).toContain("プロモーション情報を取得できませんでした")
    expect(textContent(tree)).toContain("再試行")
  })

  test("promotion preserves known data on poll failure and retry recovers", async () => {
    fetchMock.mockResolvedValueOnce(response(playTimeSummary("player-1", 20, [promotion("a", "Known Promo", 20)])))
    await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))
    await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))
    fetchMock.mockRejectedValueOnce(new Error("offline"))

    intervalCallback(60_000)?.()
    await settle()
    const failed = await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))
    expect(textContent(failed)).toContain("Known Promo")
    expect(textContent(failed)).toContain("プロモーション情報を取得できませんでした")

    fetchMock.mockResolvedValueOnce(response(playTimeSummary("player-1", 30, [promotion("b", "Recovered Promo", 30)])))
    findElement(failed, "再試行")?.props.onClick?.()
    await settle()
    const recovered = await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))
    expect(textContent(recovered)).toContain("Recovered Promo")
    expect(textContent(recovered)).not.toContain("プロモーション情報を取得できませんでした")
  })

  test("promotion retry is synchronously single-flight and disabled while pending", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"))
    await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))
    const failed = await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))
    const retry = findElement(failed, "再試行")
    const pending = deferred<ReturnType<typeof response>>()
    fetchMock.mockReturnValueOnce(pending.promise)

    retry?.props.onClick?.()
    retry?.props.onClick?.()
    const whilePending = await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(findElement(whilePending, "再試行中...")?.props.disabled).toBe(true)

    pending.resolve(response(playTimeSummary("player-1", 30, [promotion("recovered", "Recovered", 30)])))
    await settle()
  })

  test("promotion poll does not overlap an in-flight request", async () => {
    const pending = deferred<ReturnType<typeof response>>()
    fetchMock.mockReturnValueOnce(pending.promise)
    await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))

    intervalCallback(60_000)?.()
    intervalCallback(60_000)?.()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    pending.resolve(response(playTimeSummary("player-1", 0, [])))
    await settle()
  })

  test("promotion owner switch hides old data before the new effect runs", async () => {
    fetchMock.mockResolvedValueOnce(response(playTimeSummary(
      "player-1",
      20,
      [promotion("player-a", "Player A Promo", 20)],
    )))
    await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))
    const playerA = await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))
    expect(textContent(playerA)).toContain("Player A Promo")
    fetchMock.mockReturnValueOnce(new Promise(() => undefined))

    const beforeEffect = renderWithoutEffects(() => ActivePromotionProgress({ playerId: "player-2", currentPlayMinutes: 10 }))

    expect(textContent(beforeEffect)).not.toContain("Player A Promo")
    await hookHarness.flushEffects()
  })

  test("promotion owner switch accepts B and ignores A resolving later", async () => {
    const playerA = deferred<ReturnType<typeof response>>()
    const playerB = deferred<ReturnType<typeof response>>()
    fetchMock.mockReturnValueOnce(playerA.promise).mockReturnValueOnce(playerB.promise)
    await render(() => ActivePromotionProgress({ playerId: "player-a", currentPlayMinutes: 10 }))
    await render(() => ActivePromotionProgress({ playerId: "player-b", currentPlayMinutes: 10 }))

    playerB.resolve(response(playTimeSummary(
      "player-b",
      30,
      [promotion("player-b", "Player B Promo", 30)],
    )))
    await settle()
    playerA.resolve(response(playTimeSummary(
      "player-a",
      90,
      [promotion("player-a", "Late Player A Promo", 90)],
    )))
    await settle()
    const tree = await render(() => ActivePromotionProgress({ playerId: "player-b", currentPlayMinutes: 10 }))

    expect(textContent(tree)).toContain("Player B Promo")
    expect(textContent(tree)).not.toContain("Late Player A Promo")
  })

  test("promotion old finally cannot unlock B, but B completion unlocks its next poll", async () => {
    const playerA = deferred<ReturnType<typeof response>>()
    const playerB = deferred<ReturnType<typeof response>>()
    const nextPlayerB = deferred<ReturnType<typeof response>>()
    fetchMock
      .mockReturnValueOnce(playerA.promise)
      .mockReturnValueOnce(playerB.promise)
      .mockReturnValueOnce(nextPlayerB.promise)
    await render(() => ActivePromotionProgress({ playerId: "player-a", currentPlayMinutes: 10 }))
    await render(() => ActivePromotionProgress({ playerId: "player-b", currentPlayMinutes: 10 }))
    expect(fetchMock).toHaveBeenCalledTimes(2)

    playerA.resolve(response(playTimeSummary("player-a", 10)))
    await settle()
    latestIntervalCallback(60_000)?.()
    expect(fetchMock).toHaveBeenCalledTimes(2)

    playerB.resolve(response(playTimeSummary("player-b", 20)))
    await settle()
    latestIntervalCallback(60_000)?.()
    expect(fetchMock).toHaveBeenCalledTimes(3)

    nextPlayerB.resolve(response(playTimeSummary("player-b", 30)))
    await settle()
  })

  test("promotion ignores an old owner's late rejection without exposing its raw error", async () => {
    const playerA = deferred<ReturnType<typeof response>>()
    fetchMock
      .mockReturnValueOnce(playerA.promise)
      .mockResolvedValueOnce(response(playTimeSummary(
        "player-b",
        30,
        [promotion("player-b", "Player B Promo", 30)],
      )))
    await render(() => ActivePromotionProgress({ playerId: "player-a", currentPlayMinutes: 10 }))
    await render(() => ActivePromotionProgress({ playerId: "player-b", currentPlayMinutes: 10 }))

    playerA.reject(new Error("private player A detail"))
    await settle()
    const tree = await render(() => ActivePromotionProgress({ playerId: "player-b", currentPlayMinutes: 10 }))

    expect(textContent(tree)).toContain("Player B Promo")
    expect(textContent(tree)).not.toContain("プロモーション情報を取得できませんでした")
    expect(textContent(tree)).not.toContain("private player A detail")
  })

  test("promotion unmount aborts the fetch and ignores its late rejection", async () => {
    const pending = deferred<ReturnType<typeof response>>()
    let signal: AbortSignal | undefined
    fetchMock.mockImplementationOnce((_url: string, init: RequestInit) => {
      signal = init.signal as AbortSignal
      return pending.promise
    })
    await render(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))
    expect(signal?.aborted).toBe(false)

    hookHarness.unmount()
    expect(signal?.aborted).toBe(true)
    pending.reject(new Error("private unmounted detail"))
    await settle()
    const tree = renderWithoutEffects(() => ActivePromotionProgress({ playerId: "player-1", currentPlayMinutes: 10 }))

    expect(textContent(tree)).not.toContain("プロモーション情報を取得できませんでした")
    expect(textContent(tree)).not.toContain("private unmounted detail")
  })

  test("account renders real database zero and retry recovery", async () => {
    pointsSummaryMock.mockResolvedValueOnce({ currentBalance: 0, pendingPoints: 0 })
    await render(() => PlayerAccountOverview())
    const zero = await render(() => PlayerAccountOverview())
    expect(textContent(zero)).toContain("0pt")

    const savedReload = findElement(zero, "再読み込み")
    expect(savedReload).toBeNull()
  })

  test("account retry recovers without exposing raw errors", async () => {
    pointsSummaryMock
      .mockRejectedValueOnce(new Error("secret database detail"))
      .mockResolvedValueOnce({ currentBalance: 25, pendingPoints: 0 })
    await render(() => PlayerAccountOverview())
    const failed = await render(() => PlayerAccountOverview())
    const retry = findElement(failed, "再読み込み")?.props.onClick

    retry?.()
    await settle()
    const recovered = await render(() => PlayerAccountOverview())

    expect(textContent(recovered)).toContain("25pt")
    expect(textContent(recovered)).not.toContain("secret database detail")

    pointsSummaryMock.mockRejectedValueOnce(new Error("second raw failure"))
    retry?.()
    await settle()
    const lastKnownGood = await render(() => PlayerAccountOverview())
    expect(textContent(lastKnownGood)).toContain("25pt")
    expect(textContent(lastKnownGood)).toContain("取得できませんでした")
    expect(textContent(lastKnownGood)).not.toContain("second raw failure")
  })

  test("account hides a previous player's database points before effects", async () => {
    pointsSummaryMock.mockResolvedValueOnce({ currentBalance: 111, pendingPoints: 0 })
    await render(() => PlayerAccountOverview())
    await render(() => PlayerAccountOverview())
    storeState.current = {
      auth: { role: "player", playerId: "player-2" },
      players: [{ id: "player-2", screenName: "Bob", registrationStage: "tier1", lastActiveAt: null }],
      promoApplications: [],
    }

    const beforeEffect = renderWithoutEffects(() => PlayerAccountOverview())

    expect(textContent(beforeEffect)).not.toContain("111pt")
    expect(textContent(beforeEffect)).toContain("取得中")
  })

  test("account ignores a previous player's late server-action result", async () => {
    const playerA = deferred<{ currentBalance: number; pendingPoints: number }>()
    pointsSummaryMock
      .mockReturnValueOnce(playerA.promise)
      .mockResolvedValueOnce({ currentBalance: 222, pendingPoints: 0 })
    await render(() => PlayerAccountOverview())
    storeState.current = {
      auth: { role: "player", playerId: "player-2" },
      players: [{ id: "player-2", screenName: "Bob", registrationStage: "tier1", lastActiveAt: null }],
      promoApplications: [],
    }
    await render(() => PlayerAccountOverview())

    playerA.resolve({ currentBalance: 999, pendingPoints: 0 })
    await settle()
    const tree = await render(() => PlayerAccountOverview())

    expect(textContent(tree)).toContain("222pt")
    expect(textContent(tree)).not.toContain("999pt")
  })
})
