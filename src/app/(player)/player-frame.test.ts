import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import * as React from "react"
import { createElement, type ReactElement, type ReactNode } from "react"

type Effect = () => void | (() => void)
type EffectRecord = { deps?: readonly unknown[]; cleanup?: () => void }
type MemoRecord = { deps?: readonly unknown[]; value: unknown }
type ElementProps = { children?: ReactNode; disabled?: boolean; navStatus?: ReactNode; message?: string; onClick?: () => void }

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
  }
})

const authState = vi.hoisted(() => ({
  current: {
    user: null as null | { id: string; name: string; role: "player" | "admin" | "shop_staff" },
    isAuthenticated: false,
    isLoading: true,
    signOut: vi.fn(),
  },
}))
const getActiveSessionMock = vi.hoisted(() => vi.fn())
const appFrameMock = vi.hoisted(() => vi.fn())
const unauthenticatedMessageMock = vi.hoisted(() => vi.fn())
const setIntervalMock = vi.hoisted(() => vi.fn((_callback: () => void, _delay: number) => 1))
const clearIntervalMock = vi.hoisted(() => vi.fn())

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
vi.mock("@/lib/hooks/use-auth", () => ({ useAuth: () => authState.current }))
vi.mock("@/lib/actions/sessions", () => ({ getActiveSession: getActiveSessionMock }))
vi.mock("@/components/app-frame", () => ({
  AppFrame: appFrameMock,
  UnauthenticatedMessage: unauthenticatedMessageMock,
}))
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({ locale: "ja", t: (key: string) => key }),
}))
vi.mock("next/link", () => ({ default: "a" }))

let PlayerFrame: typeof import("./player-frame")["PlayerFrame"]
const protectedChild = createElement("section", { "data-protected": true })

beforeAll(async () => {
  ;(globalThis as typeof globalThis & { React?: typeof React }).React = React
  Object.defineProperty(globalThis, "window", {
    value: { setInterval: setIntervalMock, clearInterval: clearIntervalMock },
    configurable: true,
  })
  ;({ PlayerFrame } = await import("./player-frame"))
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, "React")
  Reflect.deleteProperty(globalThis, "window")
})

beforeEach(() => {
  vi.clearAllMocks()
  hookHarness.reset()
  authState.current = {
    user: null,
    isAuthenticated: false,
    isLoading: true,
    signOut: vi.fn(),
  }
  getActiveSessionMock.mockResolvedValue(null)
  // 初回と30秒ポーリングは GET /api/player/active-session を使う。同じモックに委譲して既存シナリオを保つ。
  if (typeof document === "undefined") vi.stubGlobal("document", { hidden: false })
  vi.stubGlobal("fetch", vi.fn(async () => {
    try {
      const owner = (authState.current as { user?: { id?: string } | null }).user?.id
      const session = await getActiveSessionMock(owner)
      return { ok: true, status: 200, json: async () => ({ session }) }
    } catch {
      return { ok: false, status: 500, json: async () => ({}) }
    }
  }))
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, reject, resolve }
}

async function settle() {
  for (let index = 0; index < 8; index += 1) await Promise.resolve()
}

async function renderFrame() {
  hookHarness.beginRender()
  const tree = PlayerFrame({ children: protectedChild }) as ReactElement<ElementProps>
  await hookHarness.flushEffects()
  return tree
}

function containsNode(node: ReactNode, target: ReactNode): boolean {
  if (node === target) return true
  if (Array.isArray(node)) return node.some((child) => containsNode(child, target))
  if (!node || typeof node !== "object" || !("props" in node)) return false
  return containsNode((node as ReactElement<ElementProps>).props.children, target)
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

function activeSession(id: string, roomName: string) {
  return {
    id,
    status: "active",
    startedAt: new Date(),
    room: { name: roomName },
    currentSeatNo: 4,
  }
}

function latestIntervalCallback(delay: number) {
  const matching = setIntervalMock.mock.calls.filter((call) => call[1] === delay)
  return matching[matching.length - 1]?.[0]
}

async function renderMounted() {
  await renderFrame()
  return renderFrame()
}

describe("PlayerFrame client authorization boundary", () => {
  test.each([
    ["loading", true, false, { id: "player-1", name: "Player", role: "player" as const }],
    ["unauthenticated", false, false, null],
    ["unauthenticated stale player", false, false, { id: "player-1", name: "Player", role: "player" as const }],
    ["wrong role", false, true, { id: "admin-1", name: "Admin", role: "admin" as const }],
  ])("%s state renders no protected child or player fetch", async (_label, isLoading, isAuthenticated, user) => {
    authState.current = { user, isLoading, isAuthenticated, signOut: vi.fn() }

    const tree = await renderMounted()

    expect(tree.type).not.toBe(appFrameMock)
    expect(containsNode(tree, protectedChild)).toBe(false)
    expect(getActiveSessionMock).not.toHaveBeenCalled()
  })

  test("authenticated player renders children only after loading ends", async () => {
    authState.current = {
      user: { id: "player-1", name: "Player", role: "player" },
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    }

    const tree = await renderMounted()

    expect(tree.type).toBe(appFrameMock)
    expect(containsNode(tree, protectedChild)).toBe(true)
    expect(getActiveSessionMock).toHaveBeenCalledWith("player-1")
    expect(fetch).toHaveBeenCalledWith("/api/player/active-session", { cache: "no-store" })
  })

  test("session loss denies immediately and a deferred session cannot resurrect nav state", async () => {
    const pending = deferred<Record<string, unknown>>()
    getActiveSessionMock.mockReturnValue(pending.promise)
    authState.current = {
      user: { id: "player-1", name: "Player", role: "player" },
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    }
    await renderMounted()

    authState.current = { user: null, isLoading: false, isAuthenticated: false, signOut: vi.fn() }
    const denied = await renderFrame()
    pending.resolve({
      id: "session-private",
      status: "active",
      startedAt: new Date(),
      room: { name: "Private Room" },
      currentSeatNo: 7,
    })
    await settle()
    const afterLateResult = await renderFrame()

    expect(denied.type).toBe(unauthenticatedMessageMock)
    expect(afterLateResult.type).toBe(unauthenticatedMessageMock)
    expect(denied.props.navStatus).toBeUndefined()
    expect(clearIntervalMock).toHaveBeenCalled()
  })

  test("poll failure preserves a known active session and exposes a retry status", async () => {
    getActiveSessionMock.mockResolvedValueOnce(activeSession("session-1", "Known Room"))
    authState.current = {
      user: { id: "player-1", name: "Player", role: "player" },
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    }
    await renderMounted()
    getActiveSessionMock.mockRejectedValueOnce(new Error("raw failure"))
    const refresh = setIntervalMock.mock.calls.find((call) => call[1] === 30_000)?.[0]

    await refresh?.()
    await settle()
    const tree = await renderFrame()
    const navText = textContent(tree.props.navStatus)

    expect(containsNode(tree.props.navStatus, "Known Room")).toBe(true)
    expect(containsNode(tree.props.navStatus, "稼働状況を取得できませんでした")).toBe(true)
    expect(navText).not.toContain("raw failure")
  })

  test("a successful null session is not rendered as an error", async () => {
    authState.current = {
      user: { id: "player-1", name: "Player", role: "player" },
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    }
    getActiveSessionMock.mockResolvedValueOnce(null)

    const tree = await renderMounted()

    expect(tree.props.navStatus).toBeFalsy()
  })

  test("initial failure renders retry status and retry recovers", async () => {
    authState.current = {
      user: { id: "player-1", name: "Player", role: "player" },
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    }
    getActiveSessionMock
      .mockRejectedValueOnce(new Error("private raw failure"))
      .mockResolvedValueOnce(activeSession("session-recovered", "Recovered Room"))
    const failed = await renderMounted()

    expect(textContent(failed.props.navStatus)).toContain("稼働状況を取得できませんでした")
    expect(textContent(failed.props.navStatus)).not.toContain("private raw failure")
    findElement(failed.props.navStatus, "再試行")?.props.onClick?.()
    await settle()
    const recovered = await renderFrame()

    expect(textContent(recovered.props.navStatus)).toContain("Recovered Room")
    expect(textContent(recovered.props.navStatus)).not.toContain("稼働状況を取得できませんでした")
  })

  test("retry is synchronously single-flight and disabled while the action is pending", async () => {
    authState.current = {
      user: { id: "player-1", name: "Player", role: "player" },
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    }
    getActiveSessionMock.mockRejectedValueOnce(new Error("offline"))
    const failed = await renderMounted()
    const retry = findElement(failed.props.navStatus, "再試行")
    const pending = deferred<ReturnType<typeof activeSession>>()
    getActiveSessionMock.mockReturnValueOnce(pending.promise)

    retry?.props.onClick?.()
    retry?.props.onClick?.()
    const whilePending = await renderFrame()

    expect(getActiveSessionMock).toHaveBeenCalledTimes(2)
    expect(findElement(whilePending.props.navStatus, "再試行中...")?.props.disabled).toBe(true)

    pending.resolve(activeSession("session-recovered", "Recovered Room"))
    await settle()
  })

  test("poll does not overlap an in-flight session action", async () => {
    authState.current = {
      user: { id: "player-1", name: "Player", role: "player" },
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    }
    const pending = deferred<ReturnType<typeof activeSession>>()
    getActiveSessionMock.mockReturnValueOnce(pending.promise)
    await renderMounted()
    const refresh = setIntervalMock.mock.calls.find((call) => call[1] === 30_000)?.[0]

    refresh?.()
    refresh?.()

    expect(getActiveSessionMock).toHaveBeenCalledTimes(1)
    pending.resolve(activeSession("session-1", "Known Room"))
    await settle()
  })

  test("owner switch hides the previous session before effects and ignores its late response", async () => {
    const playerA = deferred<ReturnType<typeof activeSession>>()
    getActiveSessionMock
      .mockReturnValueOnce(playerA.promise)
      .mockResolvedValueOnce(activeSession("session-b", "Player B Room"))
    authState.current = {
      user: { id: "player-a", name: "Player A", role: "player" },
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    }
    await renderMounted()
    authState.current = {
      user: { id: "player-b", name: "Player B", role: "player" },
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    }

    hookHarness.beginRender()
    const beforeEffect = PlayerFrame({ children: protectedChild }) as ReactElement<ElementProps>
    expect(textContent(beforeEffect.props.navStatus)).not.toContain("Player A Room")
    await hookHarness.flushEffects()

    playerA.resolve(activeSession("session-a", "Player A Room"))
    await settle()
    const afterLate = await renderFrame()
    expect(textContent(afterLate.props.navStatus)).toContain("Player B Room")
    expect(textContent(afterLate.props.navStatus)).not.toContain("Player A Room")
  })

  test("old action finally cannot unlock B, but B completion unlocks its next poll", async () => {
    const playerA = deferred<ReturnType<typeof activeSession>>()
    const playerB = deferred<ReturnType<typeof activeSession>>()
    const nextPlayerB = deferred<ReturnType<typeof activeSession>>()
    getActiveSessionMock
      .mockReturnValueOnce(playerA.promise)
      .mockReturnValueOnce(playerB.promise)
      .mockReturnValueOnce(nextPlayerB.promise)
    authState.current = {
      user: { id: "player-a", name: "Player A", role: "player" },
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    }
    await renderMounted()
    authState.current = {
      user: { id: "player-b", name: "Player B", role: "player" },
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    }
    await renderFrame()
    expect(getActiveSessionMock).toHaveBeenCalledTimes(2)

    playerA.resolve(activeSession("session-a", "Player A Room"))
    await settle()
    latestIntervalCallback(30_000)?.()
    expect(getActiveSessionMock).toHaveBeenCalledTimes(2)

    playerB.resolve(activeSession("session-b", "Player B Room"))
    await settle()
    latestIntervalCallback(30_000)?.()
    expect(getActiveSessionMock).toHaveBeenCalledTimes(3)

    nextPlayerB.resolve(activeSession("session-b-next", "Player B Room"))
    await settle()
  })

  test("owner switch does not flash a known previous session before effects", async () => {
    getActiveSessionMock
      .mockResolvedValueOnce(activeSession("session-a", "Player A Known Room"))
      .mockReturnValueOnce(new Promise(() => undefined))
    authState.current = {
      user: { id: "player-a", name: "Player A", role: "player" },
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    }
    const playerA = await renderMounted()
    expect(textContent(playerA.props.navStatus)).toContain("Player A Known Room")

    authState.current = {
      user: { id: "player-b", name: "Player B", role: "player" },
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    }
    hookHarness.beginRender()
    const beforeEffect = PlayerFrame({ children: protectedChild }) as ReactElement<ElementProps>

    expect(textContent(beforeEffect.props.navStatus)).not.toContain("Player A Known Room")
    await hookHarness.flushEffects()
  })

  test("auth cleanup releases the guard and a late old action cannot replace the reacquired session", async () => {
    const beforeLogout = deferred<ReturnType<typeof activeSession>>()
    getActiveSessionMock
      .mockReturnValueOnce(beforeLogout.promise)
      .mockResolvedValueOnce(activeSession("session-reacquired", "Reacquired Room"))
    authState.current = {
      user: { id: "player-1", name: "Player", role: "player" },
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    }
    await renderMounted()

    authState.current = { user: null, isLoading: false, isAuthenticated: false, signOut: vi.fn() }
    await renderFrame()
    authState.current = {
      user: { id: "player-1", name: "Player", role: "player" },
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    }
    await renderFrame()
    beforeLogout.resolve(activeSession("session-old", "Old Room"))
    await settle()
    const tree = await renderFrame()

    expect(getActiveSessionMock).toHaveBeenCalledTimes(2)
    expect(textContent(tree.props.navStatus)).toContain("Reacquired Room")
    expect(textContent(tree.props.navStatus)).not.toContain("Old Room")
  })
})
