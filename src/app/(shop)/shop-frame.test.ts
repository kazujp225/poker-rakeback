import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import * as React from "react"
import { createElement, type ReactElement, type ReactNode } from "react"

type Effect = () => void | (() => void)
type EffectRecord = {
  deps?: readonly unknown[]
  cleanup?: () => void
}
type FrameElementProps = {
  children?: ReactNode
  message?: string
  tabs?: unknown[]
}

const hookHarness = vi.hoisted(() => {
  let states: unknown[] = []
  let refs: Array<{ current: unknown }> = []
  let effects: EffectRecord[] = []
  let pendingEffects: Array<{ index: number; effect: Effect }> = []
  let stateCursor = 0
  let refCursor = 0
  let effectCursor = 0

  function depsEqual(
    previous: readonly unknown[] | undefined,
    next: readonly unknown[] | undefined,
  ) {
    return previous?.length === next?.length &&
      previous?.every((value, index) => Object.is(value, next?.[index]))
  }

  return {
    reset() {
      for (const record of effects) record.cleanup?.()
      states = []
      refs = []
      effects = []
      pendingEffects = []
    },
    beginRender() {
      stateCursor = 0
      refCursor = 0
      effectCursor = 0
      pendingEffects = []
    },
    useState<T>(initial: T | (() => T)) {
      const index = stateCursor++
      if (!(index in states)) {
        states[index] = typeof initial === "function"
          ? (initial as () => T)()
          : initial
      }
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
    useEffect(effect: Effect, deps?: readonly unknown[]) {
      const index = effectCursor++
      const previous = effects[index]
      if (depsEqual(previous?.deps, deps)) return
      effects[index] = { deps, cleanup: previous?.cleanup }
      pendingEffects.push({ index, effect })
    },
    async flushEffects() {
      const pending = pendingEffects
      pendingEffects = []
      for (const { index, effect } of pending) {
        effects[index]?.cleanup?.()
        const cleanup = effect()
        effects[index] = {
          ...effects[index],
          cleanup: typeof cleanup === "function" ? cleanup : undefined,
        }
      }
      await Promise.resolve()
      await Promise.resolve()
    },
  }
})

const authState = vi.hoisted(() => ({
  current: {
    user: {
      id: "staff-1",
      email: "staff@example.com",
      name: "Staff",
      role: "shop_staff" as const,
      scopeId: "room-1",
      isDemo: false,
    },
    isAuthenticated: true,
    isLoading: false,
    signOut: vi.fn(),
  },
}))
const pathnameState = vi.hoisted(() => ({ current: "/shop/dashboard" }))
const mockStoreMustChange = vi.hoisted(() => ({ current: false }))
const getPasswordStateMock = vi.hoisted(() => vi.fn())
const appFrameMock = vi.hoisted(() => vi.fn())
const unauthenticatedMessageMock = vi.hoisted(() => vi.fn())

vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react")
  return {
    ...actual,
    useState: hookHarness.useState,
    useRef: hookHarness.useRef,
    useEffect: hookHarness.useEffect,
    useTransition: () => [false, (callback: () => void) => callback()],
  }
})
vi.mock("next/navigation", () => ({
  usePathname: () => pathnameState.current,
  useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
}))
vi.mock("@/lib/hooks/use-auth", () => ({ useAuth: () => authState.current }))
vi.mock("@/components/app-frame", () => ({
  AppFrame: appFrameMock,
  UnauthenticatedMessage: unauthenticatedMessageMock,
}))
vi.mock("@/lib/actions/auth", () => ({
  changeShopStaffPassword: vi.fn(),
  getShopStaffPasswordState: getPasswordStateMock,
}))
vi.mock("@/components/ui/toaster", () => ({ toast: vi.fn() }))
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({ locale: "ja", t: (key: string) => key }),
}))
vi.mock("@/lib/mock-store/provider", () => ({
  useMockStore: () => ({
    state: {
      shopStaffs: [{
        id: authState.current.user.id,
        mustChangePassword: mockStoreMustChange.current,
      }],
    },
    setState: vi.fn(),
  }),
}))

let ShopFrame: typeof import("@/app/(shop)/shop-frame")["ShopFrame"]

const protectedChild = createElement("section", { "data-protected": true })

beforeAll(async () => {
  ;(globalThis as typeof globalThis & { React?: typeof React }).React = React
  ;({ ShopFrame } = await import("@/app/(shop)/shop-frame"))
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, "React")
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

async function renderFrame(children: ReactNode = protectedChild) {
  hookHarness.beginRender()
  const tree = ShopFrame({ children }) as ReactElement<FrameElementProps>
  await hookHarness.flushEffects()
  return tree
}

async function settlePromise() {
  await Promise.resolve()
  await Promise.resolve()
}

function containsNode(node: ReactNode, target: ReactNode): boolean {
  if (node === target) return true
  if (Array.isArray(node)) return node.some((child) => containsNode(child, target))
  if (!node || typeof node !== "object" || !("props" in node)) return false
  return containsNode((node as ReactElement<{ children?: ReactNode }>).props.children, target)
}

function expectLoading(tree: ReactElement) {
  expect(tree.type).toBe("div")
  expect(containsNode(tree, protectedChild)).toBe(false)
}

async function renderThroughLiveGate() {
  expectLoading(await renderFrame())
  expectLoading(await renderFrame())
  return renderFrame()
}

beforeEach(() => {
  vi.clearAllMocks()
  hookHarness.reset()
  pathnameState.current = "/shop/dashboard"
  mockStoreMustChange.current = false
  authState.current = {
    user: {
      id: "staff-1",
      email: "staff@example.com",
      name: "Staff",
      role: "shop_staff",
      scopeId: "room-1",
      isDemo: false,
    },
    isAuthenticated: true,
    isLoading: false,
    signOut: vi.fn(),
  }
})

describe("ShopFrame live password wiring", () => {
  test("server actionを呼びlive未判定中はprotected childrenを描画しない", async () => {
    const pending = deferred<{ mustChangePassword: boolean }>()
    getPasswordStateMock.mockReturnValue(pending.promise)

    expectLoading(await renderFrame())
    const waitingTree = await renderFrame()

    expectLoading(waitingTree)
    expect(getPasswordStateMock).toHaveBeenCalledTimes(1)
  })

  test("live action拒否時はprotected childrenを描画しない", async () => {
    getPasswordStateMock.mockRejectedValue(new Error("revoked"))

    const tree = await renderThroughLiveGate()

    expect(tree.type).toBe(unauthenticatedMessageMock)
    expect(tree.props).toMatchObject({ message: "店舗アカウントが無効です。" })
    expect(containsNode(tree, protectedChild)).toBe(false)
  })

  test("live flagがtrueなら初回パスワード変更formだけを描画する", async () => {
    getPasswordStateMock.mockResolvedValue({ mustChangePassword: true })

    const tree = await renderThroughLiveGate()
    const form = tree.props.children as ReactElement

    expect(tree.type).toBe(appFrameMock)
    expect(tree.props.tabs).toEqual([])
    expect(form.type).toHaveProperty("name", "ForceChangePasswordForm")
    expect(containsNode(tree, protectedChild)).toBe(false)
  })

  test("live flagがfalseならprotected childrenを描画する", async () => {
    getPasswordStateMock.mockResolvedValue({ mustChangePassword: false })

    const tree = await renderThroughLiveGate()

    expect(tree.type).toBe(appFrameMock)
    expect(containsNode(tree, protectedChild)).toBe(true)
  })

  test("staff切替後に解決した古いlive結果を無視する", async () => {
    const firstStaff = deferred<{ mustChangePassword: boolean }>()
    const secondStaff = deferred<{ mustChangePassword: boolean }>()
    getPasswordStateMock
      .mockReturnValueOnce(firstStaff.promise)
      .mockReturnValueOnce(secondStaff.promise)

    expectLoading(await renderFrame())
    expectLoading(await renderFrame())
    authState.current = {
      ...authState.current,
      user: {
        ...authState.current.user,
        id: "staff-2",
        email: "staff-2@example.com",
      },
    }
    expectLoading(await renderFrame())

    secondStaff.resolve({ mustChangePassword: false })
    await settlePromise()
    expect(containsNode(await renderFrame(), protectedChild)).toBe(true)

    firstStaff.resolve({ mustChangePassword: true })
    await settlePromise()
    expect(containsNode(await renderFrame(), protectedChild)).toBe(true)
  })

  test.each([
    [true, false, true],
    [false, true, false],
  ])(
    "isDemo=%sかつmock flag=%sでもlive flag=%sだけを権威にする",
    async (isDemo, mockFlag, liveFlag) => {
      authState.current = {
        ...authState.current,
        user: { ...authState.current.user, isDemo },
      }
      mockStoreMustChange.current = mockFlag
      getPasswordStateMock.mockResolvedValue({ mustChangePassword: liveFlag })

      const tree = await renderThroughLiveGate()

      expect(containsNode(tree, protectedChild)).toBe(!liveFlag)
      if (liveFlag) {
        expect((tree.props.children as ReactElement).type).toHaveProperty(
          "name",
          "ForceChangePasswordForm",
        )
      }
    },
  )
})
