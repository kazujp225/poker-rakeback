import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import * as React from "react"
import type { ReactElement, ReactNode } from "react"
import { readFileSync, readdirSync } from "node:fs"
import { join, resolve } from "node:path"

type ElementProps = {
  children?: ReactNode
  onClick?: () => void
  onConfirm?: () => Promise<void>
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
    useState<T>(initial: T) {
      const index = cursor++
      if (!(index in states)) states[index] = initial
      const setState = (next: T) => { states[index] = next }
      return [states[index] as T, setState] as const
    },
  }
})
const unifiedSignOutMock = vi.hoisted(() => vi.fn())
const confirmModalMock = vi.hoisted(() => vi.fn(() => null))

vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react")
  return { ...actual, useState: hookHarness.useState }
})
vi.mock("@/lib/hooks/use-auth", () => ({
  useAuth: () => ({ signOut: unifiedSignOutMock }),
}))
vi.mock("./ui/button", () => ({ Button: "button" }))
vi.mock("./ui/modal", () => ({ ConfirmModal: confirmModalMock }))

let MockResetButton: typeof import("./mock-reset-button")["MockResetButton"]

beforeAll(async () => {
  ;(globalThis as typeof globalThis & { React?: typeof React }).React = React
  ;({ MockResetButton } = await import("./mock-reset-button"))
})

afterAll(() => {
  Reflect.deleteProperty(globalThis, "React")
})

beforeEach(() => {
  vi.clearAllMocks()
  hookHarness.reset()
  unifiedSignOutMock.mockResolvedValue(true)
})

function visit(node: ReactNode): ReactElement<ElementProps>[] {
  if (Array.isArray(node)) return node.flatMap(visit)
  if (!node || typeof node !== "object" || !("props" in node)) return []
  const element = node as ReactElement<ElementProps>
  return [element, ...visit(element.props.children)]
}

function renderButton() {
  hookHarness.beginRender()
  return MockResetButton() as ReactElement
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.(?:ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts") ? [path] : []
  })
}

describe("MockResetButton", () => {
  test("uses the unified logout operation", async () => {
    let tree = renderButton()
    visit(tree).find((element) => element.type === "button")?.props.onClick?.()
    tree = renderButton()

    const modal = visit(tree).find((element) => element.type === confirmModalMock)
    await modal?.props.onConfirm?.()

    expect(unifiedSignOutMock).toHaveBeenCalledTimes(1)
  })

  test("has no direct NextAuth or legacy localStorage logout bypass", () => {
    const component = readFileSync(resolve("src/components/mock-reset-button.tsx"), "utf8")
    const roleSwitcher = readFileSync(resolve("src/components/nav/role-switcher.tsx"), "utf8")
    const provider = readFileSync(resolve("src/lib/mock-store/provider.tsx"), "utf8")
    const directNextAuthSignOutImports = sourceFiles("src").filter((path) =>
      /import\s*\{[^}]*\bsignOut\b[^}]*\}\s*from\s*["']next-auth\/react["']/s.test(
        readFileSync(path, "utf8"),
      )
    )

    expect(component).not.toContain('from "next-auth/react"')
    expect(component).not.toContain("poker-rakeback-mock-store")
    expect(roleSwitcher).toContain('from "@/lib/hooks/use-auth"')
    expect(roleSwitcher).not.toMatch(/<Link\s+href="\/"[^>]*>\s*<Button[^>]*signOut/s)
    expect(roleSwitcher).toContain("void signOut()")
    expect(provider).not.toMatch(/\bsignOut:\s*\(\)\s*=>/)
    expect(directNextAuthSignOutImports).toEqual(["src/lib/hooks/use-auth.ts"])
  })
})
