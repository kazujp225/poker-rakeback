import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import * as React from "react"
import { type FormEvent, type ReactElement, type ReactNode } from "react"

type SessionRole = "player" | "shop_staff" | "admin"
type ElementProps = {
  children?: ReactNode
  id?: string
  onChange?: (event: { target: { value: string } }) => void
  onClick?: () => void
  onSubmit?: (event: FormEvent) => void
}

const hookHarness = vi.hoisted(() => {
  let states: unknown[] = []
  let cursor = 0

  return {
    reset() {
      states = []
      cursor = 0
    },
    beginRender() {
      cursor = 0
    },
    useState<T>(initial: T | (() => T)) {
      const index = cursor++
      if (!(index in states)) {
        states[index] = typeof initial === "function" ? (initial as () => T)() : initial
      }
      const setState = (next: T | ((current: T) => T)) => {
        states[index] = typeof next === "function"
          ? (next as (current: T) => T)(states[index] as T)
          : next
      }
      return [states[index] as T, setState] as const
    },
  }
})

const signInMock = vi.hoisted(() => vi.fn())
const getSessionMock = vi.hoisted(() => vi.fn())
const signInAsMock = vi.hoisted(() => vi.fn())
const prepareForNavigationMock = vi.hoisted(() => vi.fn())

vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react")
  return { ...actual, useState: hookHarness.useState, useEffect: (effect: () => void) => effect() }
})
vi.mock("next-auth/react", () => ({ signIn: signInMock, getSession: getSessionMock }))
vi.mock("@/lib/mock-store/provider", () => ({
  useMockStore: () => ({ state: {}, signInAs: signInAsMock, prepareForNavigation: prepareForNavigationMock }),
}))
vi.mock("@/components/ui/toaster", () => ({ toast: vi.fn() }))
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({ locale: "ja", t: (key: string) => key }),
}))
vi.mock("@/components/language-menu", () => ({ LanguageMenu: () => null }))
vi.mock("next/link", () => ({ default: "a" }))

let LoginPage: typeof import("./page")["default"]

beforeAll(async () => {
  ;(globalThis as typeof globalThis & { React?: typeof React }).React = React
  ;({ default: LoginPage } = await import("./page"))
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, "React")
  Reflect.deleteProperty(globalThis, "window")
})

beforeEach(() => {
  vi.clearAllMocks()
  hookHarness.reset()
  prepareForNavigationMock.mockReset()
  signInMock.mockResolvedValue({ ok: true, error: null })
  setLocation("about:blank")
})

function setLocation(href: string) {
  Object.defineProperty(globalThis, "window", {
    value: {
      location: {
        href,
        search: new URL(href).search,
        replace(url: string) {
          this.href = url
        },
      },
    },
    configurable: true,
    writable: true,
  })
}

function setCallback(callback: string) {
  window.location.search = `?${new URLSearchParams({ callbackUrl: callback })}`
}

function session(role: SessionRole) {
  return {
    user: {
      id: `${role}-1`,
      email: `${role}@example.com`,
      name: role,
      role,
      scopeId: role === "shop_staff" ? "room-1" : undefined,
    },
    expires: "2099-01-01T00:00:00.000Z",
  }
}

function renderLoginInner() {
  const wrapper = LoginPage() as ReactElement<{ children: ReactElement }>
  const Inner = wrapper.props.children.type as () => ReactElement
  hookHarness.beginRender()
  return Inner()
}

function visitElements(
  node: ReactNode,
  predicate: (element: ReactElement<ElementProps>) => boolean,
): ReactElement<ElementProps>[] {
  if (Array.isArray(node)) return node.flatMap((child) => visitElements(child, predicate))
  if (!node || typeof node !== "object" || !("props" in node)) return []
  const element = node as ReactElement<ElementProps>
  return [
    ...(predicate(element) ? [element] : []),
    ...visitElements(element.props.children, predicate),
  ]
}

function containsText(node: ReactNode, expected: string): boolean {
  if (typeof node === "string") return node.includes(expected)
  if (Array.isArray(node)) return node.some((child) => containsText(child, expected))
  if (!node || typeof node !== "object" || !("props" in node)) return false
  return containsText((node as ReactElement<ElementProps>).props.children, expected)
}

function findElement(
  tree: ReactNode,
  predicate: (element: ReactElement<ElementProps>) => boolean,
) {
  const element = visitElements(tree, predicate)[0]
  if (!element) throw new Error("expected element was not rendered")
  return element
}

async function settleLogin() {
  for (let index = 0; index < 8; index += 1) await Promise.resolve()
}

async function submitCredentials(email = "player@example.com", password = "secret") {
  let tree = renderLoginInner()
  findElement(tree, (element) => element.props.id === "login-email")
    .props.onChange?.({ target: { value: email } })
  findElement(tree, (element) => element.props.id === "login-password")
    .props.onChange?.({ target: { value: password } })

  tree = renderLoginInner()
  const form = findElement(tree, (element) => element.type === "form")
  form.props.onSubmit?.({ preventDefault: vi.fn() } as unknown as FormEvent)
  await settleLogin()
}

async function clickQuickLogin(email = "taro@example.com") {
  let tree = renderLoginInner()
  const devAccountsToggle = findElement(
    tree,
    (element) => element.type === "button" && containsText(element.props.children, "開発用テストログイン"),
  )
  devAccountsToggle.props.onClick?.()
  tree = renderLoginInner()
  const quickButton = findElement(
    tree,
    (element) => element.type === "button" && containsText(element.props.children, email),
  )
  quickButton.props.onClick?.()
  await settleLogin()
}

function currentLocation() {
  return (globalThis as typeof globalThis & { window: { location: { href: string } } })
    .window.location.href
}

describe("LoginPage callback navigation", () => {
  test.each([
    [
      "player",
      "/player/promotions/promo-1/apply?step=details#account",
      "/player/promotions/promo-1/apply?step=details#account",
    ],
    ["shop_staff", "/shop/sessions?status=open", "/shop/sessions?status=open"],
    ["admin", "/admin/teams/../users?page=2#latest", "/admin/users?page=2#latest"],
  ] as const)("normal login follows a valid callback for %s", async (role, callback, normalized) => {
    setCallback(callback)
    getSessionMock.mockResolvedValue(session(role))

    await submitCredentials(`${role}@example.com`, "role-password")

    expect(currentLocation()).toBe(normalized)
    expect(signInMock).toHaveBeenCalledWith("credentials", {
      email: `${role}@example.com`,
      password: "role-password",
      redirect: false,
    })
  })

  test.each([
    ["player", "/player/home"],
    ["shop_staff", "/shop/dashboard"],
    ["admin", "/admin/dashboard"],
  ] as const)("normal login rejects an external callback for %s", async (role, fallback) => {
    setCallback("https://evil.example/steal")
    getSessionMock.mockResolvedValue(session(role))

    await submitCredentials()

    expect(currentLocation()).toBe(fallback)
  })

  test.each([
    "javascript:alert(1)",
    "//evil.example/path",
    "/\\evil.example/path",
    "/\t/evil.example",
    "/..//evil.example",
    "/foo/..//evil.example",
    "/..//callback.invalid",
    "/foo/..//callback.invalid",
    "/%2e%2e//evil.example",
    "/a/..///evil.example",
    "/%",
    "/player?next=%2",
    "/player#note=%zz",
    "/player/%2fadmin",
    "/player/%5cadmin",
    "/player/%00admin",
  ])("quick login rejects an unsafe callback: %s", async (callback) => {
    setCallback(callback)
    getSessionMock.mockResolvedValue(session("player"))

    await clickQuickLogin()

    expect(currentLocation()).toBe("/player/home")
    expect(signInMock).toHaveBeenCalledWith("credentials", {
      email: "taro@example.com",
      password: "password123",
      redirect: false,
    })
  })

  test("quick login follows a valid callback", async () => {
    setCallback("/player/promotions/promo-1/apply")
    getSessionMock.mockResolvedValue(session("player"))

    await clickQuickLogin()

    expect(currentLocation()).toBe("/player/promotions/promo-1/apply")
  })

  test.each([
    { signInResult: { error: "CredentialsSignin" }, sessionResult: null },
    { signInResult: { ok: true, error: null }, sessionResult: null },
  ])("failed login never navigates", async ({ signInResult, sessionResult }) => {
    setCallback("/admin/dashboard")
    signInMock.mockResolvedValue(signInResult)
    getSessionMock.mockResolvedValue(sessionResult)

    await submitCredentials()

    expect(currentLocation()).toBe("about:blank")
    expect(prepareForNavigationMock).not.toHaveBeenCalled()
  })
})


test.each(["player", "shop_staff", "admin"] as const)("confirmed %s login stops old-page sync before navigating", async role => {
  getSessionMock.mockResolvedValue(session(role))
  prepareForNavigationMock.mockImplementation(() => {
    expect(currentLocation()).toBe("about:blank")
  })
  await submitCredentials()
  expect(prepareForNavigationMock).toHaveBeenCalledTimes(1)
  expect(currentLocation()).not.toBe("about:blank")
})

test("login form renders without reading the browser URL", () => {
  Reflect.deleteProperty(globalThis, "window")
  const tree = renderLoginInner()
  expect(findElement(tree, (element) => element.props.id === "login-email")).toBeTruthy()
  expect(findElement(tree, (element) => element.props.id === "login-password")).toBeTruthy()
})
