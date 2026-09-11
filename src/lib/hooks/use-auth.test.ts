import { beforeEach, describe, expect, test, vi } from "vitest"

const sessionState = vi.hoisted(() => ({
  current: {
    data: {
      user: {
        id: "player-1",
        email: "player@example.com",
        name: "Player",
        role: "player" as const,
      },
    },
    status: "authenticated" as const,
  },
}))
const nextAuthSignOutMock = vi.hoisted(() => vi.fn())
const resetAllMock = vi.hoisted(() => vi.fn())
const replaceMock = vi.hoisted(() => vi.fn())
const refreshMock = vi.hoisted(() => vi.fn())
const toastMock = vi.hoisted(() => vi.fn())

vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react")
  return { ...actual, useCallback: <T extends (...args: never[]) => unknown>(callback: T) => callback }
})
vi.mock("next-auth/react", () => ({
  useSession: () => sessionState.current,
  signOut: nextAuthSignOutMock,
}))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, refresh: refreshMock }),
}))
vi.mock("@/lib/mock-store/provider", () => ({
  useMockStore: () => ({ resetAll: resetAllMock }),
}))
vi.mock("@/components/ui/toaster", () => ({ toast: toastMock }))

import { useAuth } from "./use-auth"

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("useAuth unified logout", () => {
  test("erases local state before NextAuth settles, then navigates once without refreshing the old route", async () => {
    const pending = deferred<void>()
    nextAuthSignOutMock.mockReturnValue(pending.promise)

    const logout = useAuth().signOut()

    expect(resetAllMock).toHaveBeenCalledTimes(1)
    expect(nextAuthSignOutMock).toHaveBeenCalledWith({ redirect: false })
    expect(replaceMock).not.toHaveBeenCalled()
    expect(refreshMock).not.toHaveBeenCalled()

    pending.resolve()
    await expect(logout).resolves.toBe(true)
    expect(replaceMock).toHaveBeenCalledWith("/")
    expect(replaceMock).toHaveBeenCalledTimes(1)
    expect(refreshMock).not.toHaveBeenCalled()
  })

  test("keeps local state erased and exposes a generic failure without navigating", async () => {
    nextAuthSignOutMock.mockRejectedValue(new Error("secret upstream response"))

    await expect(useAuth().signOut()).resolves.toBe(false)

    expect(resetAllMock).toHaveBeenCalledTimes(1)
    expect(replaceMock).not.toHaveBeenCalled()
    expect(refreshMock).not.toHaveBeenCalled()
    expect(toastMock).toHaveBeenCalledWith(
      expect.not.stringContaining("secret upstream response"),
      "danger",
    )
  })
})
