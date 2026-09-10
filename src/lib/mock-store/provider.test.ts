import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import * as React from "react"
import type { ReactElement, ReactNode } from "react"
import { buildSeed } from "./seed"
import type { AuthState, MockState } from "./types"

type Effect = () => void | (() => void)
type EffectRecord = { deps?: readonly unknown[]; cleanup?: () => void }
type FakeWindowEvent = { key: string | null; newValue: string | null; persisted?: boolean }
type StoreValue = {
  state: MockState
  resetAll: () => void
  prepareForNavigation: () => void
}

const hookHarness = vi.hoisted(() => {
  let states: unknown[] = []
  let refs: Array<{ current: unknown }> = []
  let callbacks: Array<{ value: unknown; deps?: readonly unknown[] }> = []
  let effects: EffectRecord[] = []
  let pending: Array<{ index: number; effect: Effect }> = []
  let stateCursor = 0
  let refCursor = 0
  let callbackCursor = 0
  let effectCursor = 0

  const depsEqual = (left?: readonly unknown[], right?: readonly unknown[]) =>
    left?.length === right?.length && left?.every((value, index) => Object.is(value, right?.[index]))

  return {
    reset() {
      for (const record of effects) record.cleanup?.()
      states = []
      refs = []
      callbacks = []
      effects = []
      pending = []
    },
    beginRender() {
      stateCursor = 0
      refCursor = 0
      callbackCursor = 0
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
      const index = callbackCursor++
      const previous = callbacks[index]
      if (!previous || !depsEqual(previous.deps, deps)) {
        callbacks[index] = { value: callback, deps }
      }
      return callbacks[index].value as T
    },
    stateAt<T>(index: number) {
      return states[index] as T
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
    replayEffects() {
      for (const record of effects) {
        record.cleanup?.()
        record.cleanup = undefined
        record.deps = undefined
      }
    },
  }
})

const sessionState = vi.hoisted(() => ({
  current: { data: null as null | { user: Record<string, unknown> }, status: "loading" as string },
}))
const getMyPlayerProfileMock = vi.hoisted(() => vi.fn())
const getPointHistoryMock = vi.hoisted(() => vi.fn())
const getMyUnapprovedAllocationsMock = vi.hoisted(() => vi.fn())
const getMyPlayerCardsMock = vi.hoisted(() => vi.fn())
const getMyAvailabilitiesMock = vi.hoisted(() => vi.fn())
const getActiveSessionWithDetailsMock = vi.hoisted(() => vi.fn())
const getPlayerSessionHistoryMock = vi.hoisted(() => vi.fn())
const getExchangeMenusMock = vi.hoisted(() => vi.fn())
const getMyExchangeRequestsMock = vi.hoisted(() => vi.fn())
const requirePlayerFallbackMock = vi.hoisted(() => vi.fn())
const requireAuthFallbackMock = vi.hoisted(() => vi.fn())
const dbFallbackMock = vi.hoisted(() => ({
  pointExchangeRequest: { findMany: vi.fn() },
  unapprovedPointAllocation: { findMany: vi.fn() },
}))

vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react")
  return {
    ...actual,
    useState: hookHarness.useState,
    useRef: hookHarness.useRef,
    useEffect: hookHarness.useEffect,
    useCallback: hookHarness.useCallback,
    useMemo: <T>(factory: () => T) => factory(),
  }
})
vi.mock("next-auth/react", () => ({ useSession: () => sessionState.current }))
vi.mock("@/lib/actions/players", () => ({ getMyPlayerProfile: getMyPlayerProfileMock }))
vi.mock("@/lib/actions/points", () => ({
  getPointHistory: getPointHistoryMock,
  getMyUnapprovedAllocations: getMyUnapprovedAllocationsMock,
}))
vi.mock("@/lib/actions/player-cards", () => ({ getMyPlayerCards: getMyPlayerCardsMock }))
vi.mock("@/lib/actions/availability", () => ({ getMyAvailabilities: getMyAvailabilitiesMock }))
vi.mock("@/lib/actions/sessions", () => ({
  getActiveSessionWithDetails: getActiveSessionWithDetailsMock,
  getPlayerSessionHistory: getPlayerSessionHistoryMock,
}))
vi.mock("@/lib/actions/exchange", () => ({
  getExchangeMenus: getExchangeMenusMock,
  getMyExchangeRequests: getMyExchangeRequestsMock,
}))
vi.mock("@/lib/auth/require-role", () => ({
  requireAdmin: vi.fn(),
  requireAuth: requireAuthFallbackMock,
  requirePlayer: requirePlayerFallbackMock,
  requireRole: vi.fn(),
}))
vi.mock("@/lib/db", () => ({ db: dbFallbackMock }))

const STORAGE_KEY = "poker-rakeback-mock-v3"

class FakeWindow {
  readonly values = new Map<string, string>()
  readonly getItem = vi.fn((key: string) => this.values.get(key) ?? null)
  readonly setItem = vi.fn((key: string, value: string) => this.values.set(key, value))
  readonly removeItem = vi.fn((key: string) => this.values.delete(key))
  private readonly listeners = new Map<string, Set<(event: FakeWindowEvent) => void>>()
  readonly localStorage = {
    getItem: this.getItem,
    setItem: this.setItem,
    removeItem: this.removeItem,
  }
  addEventListener(type: string, listener: (event: FakeWindowEvent) => void) {
    const listeners = this.listeners.get(type) ?? new Set()
    listeners.add(listener)
    this.listeners.set(type, listeners)
  }
  removeEventListener(type: string, listener: (event: FakeWindowEvent) => void) {
    this.listeners.get(type)?.delete(listener)
  }
  dispatchStorage(key: string, newValue: string | null) {
    for (const listener of this.listeners.get("storage") ?? []) listener({ key, newValue })
  }
  dispatchPageShow(persisted: boolean) {
    for (const listener of this.listeners.get("pageshow") ?? []) listener({ key: null, newValue: null, persisted })
  }
  listenerCount(type: string) {
    return this.listeners.get(type)?.size ?? 0
  }
}

let fakeWindow: FakeWindow
let MockStoreProvider: typeof import("./provider")["MockStoreProvider"]
let loadPlayerBootstrap: typeof import("@/lib/player/bootstrap-data")["loadPlayerBootstrap"]
let promoResponse: () => Promise<Response>

beforeAll(async () => {
  ;(globalThis as typeof globalThis & { React?: typeof React }).React = React
  ;({ MockStoreProvider } = await import("./provider"))
  ;({ loadPlayerBootstrap } = await import("@/lib/player/bootstrap-data"))
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, "React")
  Reflect.deleteProperty(globalThis, "window")
  Reflect.deleteProperty(globalThis, "fetch")
})

beforeEach(() => {
  vi.clearAllMocks()
  hookHarness.reset()
  fakeWindow = new FakeWindow()
  Object.defineProperty(globalThis, "window", { value: fakeWindow, configurable: true })
  promoResponse = async () => Response.json({ application: null })
  Object.defineProperty(globalThis, "fetch", {
    value: vi.fn(async (input: RequestInfo) => {
      if (input === "/api/player/bootstrap?section=profile") {
        return Response.json(await getMyPlayerProfileMock())
      }
      if (input === "/api/player/bootstrap") {
        const playerId = String(sessionState.current.data?.user.id ?? "")
        return Response.json(await loadPlayerBootstrap(playerId))
      }
      return promoResponse()
    }),
    configurable: true,
  })
  sessionState.current = { data: null, status: "loading" }
  getMyPlayerProfileMock.mockResolvedValue(null)
  getPointHistoryMock.mockResolvedValue([])
  getMyUnapprovedAllocationsMock.mockResolvedValue([])
  getMyPlayerCardsMock.mockResolvedValue([])
  getMyAvailabilitiesMock.mockResolvedValue([])
  getActiveSessionWithDetailsMock.mockResolvedValue(null)
  getPlayerSessionHistoryMock.mockResolvedValue([])
  getExchangeMenusMock.mockResolvedValue([])
  getMyExchangeRequestsMock.mockResolvedValue([])
  requirePlayerFallbackMock.mockResolvedValue({ id: "player-a", role: "player" })
  requireAuthFallbackMock.mockResolvedValue({ id: "player-a", role: "player" })
  dbFallbackMock.pointExchangeRequest.findMany.mockResolvedValue([])
  dbFallbackMock.unapprovedPointAllocation.findMany.mockResolvedValue([])
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

async function settle() {
  for (let index = 0; index < 12; index += 1) await Promise.resolve()
}

async function settleAsyncWork() {
  for (let index = 0; index < 12; index += 1) {
    await new Promise<void>((resolvePromise) => setImmediate(resolvePromise))
  }
}

function renderProvider(): StoreValue {
  hookHarness.beginRender()
  const tree = MockStoreProvider({ children: null }) as ReactElement<{ value: StoreValue; children?: ReactNode }>
  return tree.props.value
}

async function renderAndFlush() {
  const value = renderProvider()
  await hookHarness.flushEffects()
  return value
}

function session(role: string, id: string, scopeId?: string) {
  sessionState.current = {
    data: { user: { id, email: `${id}@example.com`, name: id, role, scopeId } },
    status: "authenticated",
  }
}

function storedState(auth: AuthState, marker: string) {
  const state = buildSeed()
  state.auth = auth
  state.admins = [...state.admins, {
    id: marker,
    email: `${marker}@example.com`,
    name: marker,
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
  }]
  return state
}

describe("MockStoreProvider principal lifecycle", () => {
  test("does not read or mutate storage while loading, then erases without recreating on logout", async () => {
    fakeWindow.values.set(STORAGE_KEY, JSON.stringify(storedState({ role: "admin", adminId: "old" }, "private-old")))

    const loading = await renderAndFlush()
    expect(JSON.stringify(loading.state)).not.toContain("private-old")
    expect(fakeWindow.getItem).not.toHaveBeenCalled()
    expect(fakeWindow.removeItem).not.toHaveBeenCalled()
    expect(fakeWindow.setItem).not.toHaveBeenCalled()

    sessionState.current = { data: null, status: "unauthenticated" }
    await renderAndFlush()
    const loggedOut = await renderAndFlush()
    expect(loggedOut.state.auth).toEqual({ role: null })
    expect(fakeWindow.values.has(STORAGE_KEY)).toBe(false)
    expect(fakeWindow.setItem).not.toHaveBeenCalled()
  })

  test("hydrates only an exact principal and rejects mismatched or malformed identities", async () => {
    fakeWindow.values.set(STORAGE_KEY, JSON.stringify(storedState({ role: "admin", adminId: "admin-a" }, "exact-marker")))
    session("admin", "admin-a")
    await renderAndFlush()
    expect(JSON.stringify(renderProvider().state)).toContain("exact-marker")

    hookHarness.reset()
    fakeWindow.values.set(STORAGE_KEY, JSON.stringify(storedState({ role: "admin", adminId: "admin-a" }, "wrong-marker")))
    session("admin", "admin-b")
    await renderAndFlush()
    expect(JSON.stringify(renderProvider().state)).not.toContain("wrong-marker")
    expect(renderProvider().state.auth).toEqual({ role: "admin", adminId: "admin-b" })

    hookHarness.reset()
    fakeWindow.values.set(STORAGE_KEY, JSON.stringify(storedState({
      role: "shop_staff",
      staffId: "staff-a",
      roomId: "room-a",
    }, "wrong-room-marker")))
    session("shop_staff", "staff-a", "room-b")
    await renderAndFlush()
    expect(JSON.stringify(renderProvider().state)).not.toContain("wrong-room-marker")
    expect(renderProvider().state.auth).toEqual({
      role: "shop_staff",
      staffId: "staff-a",
      roomId: "room-b",
    })

    hookHarness.reset()
    fakeWindow.values.set(STORAGE_KEY, JSON.stringify({ ...buildSeed(), auth: { role: "unknown", id: "x" } }))
    session("admin", "admin-c")
    await renderAndFlush()
    expect(fakeWindow.removeItem).toHaveBeenCalledWith(STORAGE_KEY)
    expect(renderProvider().state.auth).toEqual({ role: "admin", adminId: "admin-c" })
  })

  test.each([true, false])("session sync preserves history order and other players (active=%s)", async (hasActive) => {
    const payload = storedState({ role: "player", playerId: "player-a" }, "marker")
    const otherSessions = payload.sessions.filter((row) => row.playerId !== "player-a")
    payload.sessions.push({
      ...payload.sessions[0],
      id: "stale-player-a-session",
      playerId: "player-a",
    })
    fakeWindow.values.set(STORAGE_KEY, JSON.stringify(payload))
    const startedAt = new Date("2026-09-08T00:00:00.000Z")
    const endedAt = new Date("2026-09-08T01:00:00.000Z")
    const active = {
      id: "active-session",
      playerId: "player-a",
      roomId: "room-a",
      status: "active",
      startedAt,
      endedAt: null,
      totalPlayMinutes: 0,
      createdAt: startedAt,
      updatedAt: endedAt,
    }
    const history = { ...active, id: "history-session", status: "completed", endedAt }
    const earlierHistory = {
      ...history,
      id: "earlier-history-session",
      startedAt: new Date("2026-09-07T00:00:00.000Z"),
      endedAt: new Date("2026-09-07T01:00:00.000Z"),
    }
    getMyPlayerProfileMock.mockResolvedValue({
      id: "player-a",
      email: "player-a@example.com",
      realNameAlpha: "PLAYER A",
      screenName: "player-a",
      dateOfBirth: "1990-01-01",
      status: "active",
      registrationStage: "tier3",
      createdAt: startedAt,
    })
    getActiveSessionWithDetailsMock.mockResolvedValue(hasActive ? active : null)
    getPlayerSessionHistoryMock.mockResolvedValue(hasActive ? [history, active, earlierHistory] : [history, earlierHistory])

    session("player", "player-a")
    await renderAndFlush()
    await vi.dynamicImportSettled()
    await settleAsyncWork()
    const current = renderProvider().state
    await hookHarness.flushEffects()

    expect(getPlayerSessionHistoryMock).toHaveBeenCalledWith("player-a", 30)
    expect(current.sessions.map((row) => row.id)).toEqual([
      ...otherSessions.map((row) => row.id),
      ...(hasActive ? ["active-session"] : []),
      "history-session",
      "earlier-history-session",
    ])
    expect(current.sessions.filter((row) => row.playerId !== "player-a")).toEqual(otherSessions)
    expect(current.sessions.find((row) => row.id === "history-session")).toMatchObject({
      startedAt: "2026-09-08T00:00:00.000Z",
      endedAt: "2026-09-08T01:00:00.000Z",
      updatedAt: "2026-09-08T01:00:00.000Z",
      totalPlayMinutes: 0,
      totalBreakMinutes: null,
      currentTableId: null,
    })
    if (hasActive) {
      expect(current.sessions.find((row) => row.id === "active-session")).toMatchObject({ endedAt: null })
    }
    const stored = JSON.parse(fakeWindow.values.get(STORAGE_KEY)!) as MockState
    expect(stored.sessions).toEqual(current.sessions)
  })

  test("hides the previous principal before the next session effect can run", async () => {
    const payload = storedState({ role: "admin", adminId: "admin-a" }, "private-admin-a")
    payload.admins.push({
      id: "private-admin-b",
      email: "private-admin-b@example.com",
      name: "private-admin-b",
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
    })
    fakeWindow.values.set(STORAGE_KEY, JSON.stringify(payload))
    session("admin", "admin-a")
    await renderAndFlush()

    const hydrated = renderProvider().state
    expect(JSON.stringify(hydrated)).toContain("private-admin-a")
    expect(JSON.stringify(hydrated)).toContain("private-admin-b")

    session("admin", "admin-b")
    const beforeSessionEffect = renderProvider().state

    expect(beforeSessionEffect.auth).toEqual({ role: null })
    expect(JSON.stringify(beforeSessionEffect)).not.toContain("private-admin-a")
    expect(JSON.stringify(beforeSessionEffect)).not.toContain("private-admin-b")
  })

  test("principal change prevents a deferred previous-player profile from entering memory or storage", async () => {
    const oldProfile = deferred<Record<string, unknown>>()
    getMyPlayerProfileMock.mockReturnValueOnce(oldProfile.promise).mockResolvedValue(null)
    session("player", "player-a")
    await renderAndFlush()

    session("player", "player-b")
    await renderAndFlush()
    oldProfile.resolve({
      id: "player-a",
      email: "private-a@example.com",
      realNameAlpha: "PRIVATE A",
      dateOfBirth: "1990-01-01",
      screenName: "private-a",
      phone: "secret-phone",
      status: "active",
      registrationStage: "tier3",
      createdAt: new Date(),
    })
    await settle()

    const current = renderProvider().state
    expect(current.auth).toEqual({ role: "player", playerId: "player-b" })
    expect(JSON.stringify(current)).not.toContain("private-a@example.com")
    expect(fakeWindow.values.get(STORAGE_KEY) ?? "").not.toContain("private-a@example.com")
  })

  test("explicit reset and exact-key storage removal invalidate deferred work while unrelated keys are ignored", async () => {
    const oldProfile = deferred<Record<string, unknown>>()
    getMyPlayerProfileMock.mockReturnValue(oldProfile.promise)
    session("player", "player-a")
    await renderAndFlush()
    const store = await renderAndFlush()
    expect(fakeWindow.values.has(STORAGE_KEY)).toBe(true)
    const writesBeforeReset = fakeWindow.setItem.mock.calls.length

    fakeWindow.values.set("locale", "ja")
    fakeWindow.values.set(STORAGE_KEY, "principal-payload")
    fakeWindow.dispatchStorage("locale", null)
    expect(renderProvider().state.auth).toEqual({ role: "player", playerId: "player-a" })
    expect(fakeWindow.values.get(STORAGE_KEY)).toBe("principal-payload")

    store.resetAll()
    oldProfile.resolve({
      id: "player-a",
      email: "late-private@example.com",
      realNameAlpha: "LATE",
      dateOfBirth: "1990-01-01",
      screenName: "late",
      status: "active",
      registrationStage: "tier3",
      createdAt: new Date(),
    })
    await settle()
    await renderAndFlush()
    await renderAndFlush()
    expect(fakeWindow.values.has(STORAGE_KEY)).toBe(false)
    expect(fakeWindow.setItem).toHaveBeenCalledTimes(writesBeforeReset)
    expect(fakeWindow.values.get("locale")).toBe("ja")
    expect(JSON.stringify(renderProvider().state)).not.toContain("late-private@example.com")

    session("admin", "admin-a")
    await renderAndFlush()
    fakeWindow.dispatchStorage(STORAGE_KEY, null)
    expect(renderProvider().state.auth).toEqual({ role: null })
    expect(fakeWindow.values.get("locale")).toBe("ja")
  })

  test.each([
    ["unknown role", { id: "user-a", role: "owner" }],
    ["missing shop scope", { id: "staff-a", role: "shop_staff" }],
    ["missing id", { role: "player" }],
  ])("%s live identity fails closed and erases stale storage", async (_label, user) => {
    fakeWindow.values.set(STORAGE_KEY, JSON.stringify(storedState(
      { role: "admin", adminId: "old-admin" },
      "stale-private",
    )))
    sessionState.current = { data: { user }, status: "authenticated" }

    await renderAndFlush()
    const denied = await renderAndFlush()

    expect(JSON.stringify(denied.state)).not.toContain("stale-private")
    expect(denied.state.auth).toEqual({ role: null })
    expect(fakeWindow.removeItem).toHaveBeenCalledWith(STORAGE_KEY)
    expect(fakeWindow.setItem).not.toHaveBeenCalled()
  })

  test("nested sync rejections are contained and cannot restore state after reset", async () => {
    const availability = deferred<never>()
    getMyPlayerProfileMock.mockResolvedValue({
      id: "player-a",
      email: "private-sync@example.com",
      realNameAlpha: "PRIVATE",
      dateOfBirth: "1990-01-01",
      screenName: "private",
      status: "active",
      registrationStage: "tier3",
      createdAt: new Date(),
    })
    getPointHistoryMock.mockRejectedValue(new Error("points rejected"))
    getMyUnapprovedAllocationsMock.mockRejectedValue(new Error("allocations rejected"))
    getMyPlayerCardsMock.mockRejectedValue(new Error("cards rejected"))
    getMyAvailabilitiesMock.mockReturnValue(availability.promise)
    getActiveSessionWithDetailsMock.mockRejectedValue(new Error("session rejected"))
    getPlayerSessionHistoryMock.mockRejectedValue(new Error("history rejected"))
    getExchangeMenusMock.mockRejectedValue(new Error("menus rejected"))
    getMyExchangeRequestsMock.mockRejectedValue(new Error("requests rejected"))
    promoResponse = () => Promise.reject(new Error("promo rejected"))
    session("player", "player-a")

    await renderAndFlush()
    await vi.dynamicImportSettled()
    await settleAsyncWork()
    expect(getMyAvailabilitiesMock).toHaveBeenCalledTimes(1)

    renderProvider().resetAll()
    availability.reject(new Error("availability rejected"))
    await settleAsyncWork()
    await renderAndFlush()
    await renderAndFlush()

    expect(fakeWindow.values.has(STORAGE_KEY)).toBe(false)
    expect(JSON.stringify(renderProvider().state)).not.toContain("private-sync@example.com")
  })

  test("successful nested sync results stay out of memory and storage after reset", async () => {
    const points = deferred<Record<string, unknown>[]>()
    const promo = deferred<Record<string, unknown>>()
    const cards = deferred<Record<string, unknown>[]>()
    const availability = deferred<Record<string, unknown>[]>()
    const activeSession = deferred<Record<string, unknown> | null>()
    const sessionHistory = deferred<Record<string, unknown>[]>()
    const menus = deferred<Record<string, unknown>[]>()
    const requests = deferred<Record<string, unknown>[]>()
    const allocations = deferred<Record<string, unknown>[]>()
    const promoJson = vi.fn(() => promo.promise)

    getMyPlayerProfileMock.mockResolvedValue({
      id: "player-a",
      email: "private-profile@example.com",
      realNameAlpha: "PRIVATE PROFILE",
      dateOfBirth: "1990-01-01",
      screenName: "private-profile",
      status: "active",
      registrationStage: "tier3",
      createdAt: new Date(),
    })
    getPointHistoryMock.mockReturnValue(points.promise)
    getMyPlayerCardsMock.mockReturnValue(cards.promise)
    getMyAvailabilitiesMock.mockReturnValue(availability.promise)
    getActiveSessionWithDetailsMock.mockReturnValue(activeSession.promise)
    getPlayerSessionHistoryMock.mockReturnValue(sessionHistory.promise)
    getExchangeMenusMock.mockReturnValue(menus.promise)
    getMyExchangeRequestsMock.mockReturnValue(requests.promise)
    getMyUnapprovedAllocationsMock.mockReturnValue(allocations.promise)
    dbFallbackMock.pointExchangeRequest.findMany.mockReturnValue(requests.promise)
    dbFallbackMock.unapprovedPointAllocation.findMany.mockReturnValue(allocations.promise)
    promoResponse = async () => ({ ok: true, json: promoJson } as unknown as Response)
    session("player", "player-a")

    await renderAndFlush()
    await vi.dynamicImportSettled()
    await settleAsyncWork()
    // API内の独立した読み込みは、ポイント取得の完了を待たずに開始する。
    // プロフィールとプロモAPIも、背景同期の完了に関係なく反映を進める。
    expect({
      points: getPointHistoryMock.mock.calls.length,
      promo: promoJson.mock.calls.length,
      cards: getMyPlayerCardsMock.mock.calls.length,
      availability: getMyAvailabilitiesMock.mock.calls.length,
      activeSession: getActiveSessionWithDetailsMock.mock.calls.length,
      sessionHistory: getPlayerSessionHistoryMock.mock.calls.length,
      menus: getExchangeMenusMock.mock.calls.length,
      requests: getMyExchangeRequestsMock.mock.calls.length +
        dbFallbackMock.pointExchangeRequest.findMany.mock.calls.length,
      allocations: getMyUnapprovedAllocationsMock.mock.calls.length +
        dbFallbackMock.unapprovedPointAllocation.findMany.mock.calls.length,
    }).toEqual({
      points: 1,
      promo: 1,
      cards: 1,
      availability: 1,
      activeSession: 1,
      sessionHistory: 1,
      menus: 1,
      requests: 1,
      allocations: 1,
    })

    expect(renderProvider().state.players.find((player) => player.id === "player-a")?.email)
      .toBe("private-profile@example.com")
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
      "/api/player/bootstrap",
      "/api/player/bootstrap?section=profile",
      "/api/promo/me",
    ])

    renderProvider().resetAll()
    const writesAfterReset = fakeWindow.setItem.mock.calls.length
    points.resolve([{
      id: "private-points",
      playerId: "player-a",
      entryType: "grant",
      pointsDelta: 1,
      balanceAfter: 1,
      status: "applied",
      createdAt: new Date(),
      effectiveAt: new Date(),
    }])
    promo.resolve({
      application: {
        id: "private-promo",
        promotionId: "private-promotion",
        countryId: "private-country",
        visitStartDate: "2026-01-01",
        visitEndDate: "2026-01-02",
        adminStatus: "approved",
        shopApprovals: [],
      },
    })
    cards.resolve([{
      id: "private-card",
      playerId: "player-a",
      roomId: "private-card-room",
      cardNumber: "private-card-number",
      registeredByActorType: "player",
      registeredByActorId: "player-a",
      createdAt: new Date(),
    }])
    availability.resolve([{
      id: "private-availability",
      playerId: "player-a",
      countryId: "private-availability-country",
      startDate: "2026-01-01",
      endDate: "2026-01-02",
      timeSlots: ["morning"],
      createdAt: "2026-01-01T00:00:00.000Z",
    }])
    activeSession.resolve({
      id: "private-session",
      playerId: "player-a",
      roomId: "private-session-room",
      status: "active",
      startedAt: new Date(),
      endedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    sessionHistory.resolve([{
      id: "private-session-history",
      playerId: "player-a",
      roomId: "private-session-history-room",
      status: "ended",
      startedAt: new Date(),
      endedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    }])
    menus.resolve([{
      id: "private-menu",
      name: "private-menu-name",
      pricePoints: 1,
      category: "meal",
      status: "active",
      sortOrder: 1,
      updatedAt: new Date(),
    }])
    requests.resolve([{
      id: "private-request",
      playerId: "player-a",
      menuId: "private-menu",
      pointsUsed: 1,
      status: "pending",
      verificationCode: "private-verification",
      requestedAt: new Date(),
    }])
    allocations.resolve([{
      id: "private-allocation",
      playerId: "player-a",
      promotionId: "private-promotion",
      totalPoints: 1,
      remainingPoints: 1,
      pointsPerHour: 1,
      requiredHours: 1,
      completedHours: 0,
      status: "active",
      createdAt: new Date(),
    }])
    await settleAsyncWork()
    await renderAndFlush()
    await renderAndFlush()

    const rawMemory = JSON.stringify(hookHarness.stateAt<MockState>(0))
    const visibleMemory = JSON.stringify(renderProvider().state)
    for (const marker of [
      "private-profile@example.com",
      "private-points",
      "private-promo",
      "private-card",
      "private-availability",
      "private-session",
      "private-session-history",
      "private-menu",
      "private-request",
      "private-allocation",
    ]) {
      expect(rawMemory).not.toContain(marker)
      expect(visibleMemory).not.toContain(marker)
    }
    expect(fakeWindow.values.has(STORAGE_KEY)).toBe(false)
    expect(fakeWindow.setItem).toHaveBeenCalledTimes(writesAfterReset)
  })

  test("StrictMode cleanup and replay leave only the newest generation authoritative", async () => {
    const first = deferred<Record<string, unknown>>()
    const second = deferred<Record<string, unknown> | null>()
    getMyPlayerProfileMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    session("player", "player-a")
    await renderAndFlush()

    hookHarness.replayEffects()
    await renderAndFlush()
    first.resolve({
      id: "player-a-old",
      email: "obsolete@example.com",
      realNameAlpha: "OBSOLETE",
      dateOfBirth: "1990-01-01",
      screenName: "obsolete",
      status: "active",
      registrationStage: "tier3",
      createdAt: new Date(),
    })
    second.resolve(null)
    await settle()

    const current = renderProvider().state
    const serialized = JSON.stringify(current)
    expect(serialized).not.toContain("obsolete@example.com")
    expect(current.auth).toEqual({ role: "player", playerId: "player-a" })
  })
})


describe("MockStoreProvider document navigation", () => {
  test("preparing navigation aborts in-flight reads before expected transport rejection", async () => {
    const signals: AbortSignal[] = []
    vi.mocked(fetch).mockImplementation((_input, init) => new Promise((_resolve, reject) => {
      const signal = init!.signal!
      signals.push(signal)
      signal.addEventListener("abort", () => reject(new TypeError("Load failed")), { once: true })
    }))
    const errors = vi.spyOn(console, "error").mockImplementation(() => {})
    try {
      session("player", "player-a")
      await renderAndFlush()
      expect(signals).toHaveLength(2)
      renderProvider().prepareForNavigation()
      expect(signals.every(signal => signal.aborted)).toBe(true)
      await settleAsyncWork()
      expect(errors).not.toHaveBeenCalled()
    } finally {
      hookHarness.reset()
      await settle()
      errors.mockRestore()
    }
  })

  test("a late successful profile cannot update memory or storage after navigation starts", async () => {
    const profile = deferred<Record<string, unknown>>()
    getMyPlayerProfileMock.mockReturnValueOnce(profile.promise)
    session("player", "player-a")
    await renderAndFlush()
    renderProvider().prepareForNavigation()
    const writes = fakeWindow.setItem.mock.calls.length
    profile.resolve({
      id: "player-a", email: "late-navigation@example.invalid", realNameAlpha: "LATE",
      dateOfBirth: "1990-01-01", screenName: "late", status: "active", registrationStage: "tier3", createdAt: new Date(),
    })
    await settleAsyncWork()
    await renderAndFlush()
    expect(JSON.stringify(renderProvider().state)).not.toContain("late-navigation@example.invalid")
    expect(fakeWindow.setItem).toHaveBeenCalledTimes(writes)
  })

  test("queued synchronization stays paused until a persisted document is restored", async () => {
    await renderAndFlush()
    renderProvider().prepareForNavigation()
    session("player", "player-a")
    await renderAndFlush()
    expect(fetch).not.toHaveBeenCalled()
    fakeWindow.dispatchPageShow(false)
    await renderAndFlush()
    expect(fetch).not.toHaveBeenCalled()
    fakeWindow.dispatchPageShow(true)
    await renderAndFlush()
    await settleAsyncWork()
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
      "/api/player/bootstrap", "/api/player/bootstrap?section=profile",
    ])
    expect(renderProvider().state.auth).toEqual({ role: "player", playerId: "player-a" })
    expect(fakeWindow.listenerCount("pageshow")).toBe(1)
    hookHarness.reset()
    expect(fakeWindow.listenerCount("pageshow")).toBe(0)
  })

  test("a restored document fetches again with a fresh non-aborted signal", async () => {
    session("player", "player-a")
    await renderAndFlush()
    const firstSignal = vi.mocked(fetch).mock.calls[0][1]!.signal!
    fakeWindow.dispatchPageShow(true)
    await renderAndFlush()
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/player/bootstrap")).toHaveLength(1)
    renderProvider().prepareForNavigation()
    expect(firstSignal.aborted).toBe(true)
    fakeWindow.dispatchPageShow(true)
    await renderAndFlush()
    await settleAsyncWork()
    const bootstrapCalls = vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/player/bootstrap")
    expect(bootstrapCalls).toHaveLength(2)
    expect(bootstrapCalls[1][1]!.signal).not.toBe(firstSignal)
    expect(bootstrapCalls[1][1]!.signal!.aborted).toBe(false)
  })

  test("ordinary transport failures still report both failed reads", async () => {
    const failure = new TypeError("Load failed")
    vi.mocked(fetch).mockRejectedValue(failure)
    const errors = vi.spyOn(console, "error").mockImplementation(() => {})
    try {
      session("player", "player-a")
      await renderAndFlush()
      await settleAsyncWork()
      expect(errors).toHaveBeenCalledWith("[mock-store] background sync", failure)
      expect(errors).toHaveBeenCalledWith("[mock-store] provider sync", failure)
    } finally {
      errors.mockRestore()
    }
  })
})
