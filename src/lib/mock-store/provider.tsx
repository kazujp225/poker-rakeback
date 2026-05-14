"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useSession } from "next-auth/react";
import type { AuthState, MockState } from "./types";
import { buildSeed } from "./seed";

const STORAGE_KEY = "poker-rakeback-mock-v3";

type MockStoreContextValue = {
  state: MockState;
  setState: (updater: (prev: MockState) => MockState) => void;
  resetAll: () => void;
  signInAs: (auth: AuthState) => void;
  signOut: () => void;
};

const MockStoreContext = createContext<MockStoreContextValue | null>(null);

function loadFromStorage(): MockState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as MockState;
  } catch {
    return null;
  }
}

function saveToStorage(state: MockState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // quota exceeded等は無視
  }
}

export function MockStoreProvider({ children }: { children: React.ReactNode }) {
  // SSRとのhydrationズレを防ぐため、初期はseedで同じ値にする
  const [state, setStateRaw] = useState<MockState>(() => buildSeed());
  const [hydrated, setHydrated] = useState(false);

  // Sync NextAuth session → mock store auth + ensure user exists in mock data
  const { data: session } = useSession();

  useEffect(() => {
    if (!session?.user) return;
    const user = session.user as { id: string; email?: string; name?: string; role?: string; scopeId?: string };
    const role = user.role as AuthState["role"] | undefined;
    if (!role) return;

    setStateRaw((prev) => {
      let next = prev;

      // Ensure the DB user exists in mock data so pages can find them
      if (role === "player" && !prev.players.some((p) => p.id === user.id)) {
        next = {
          ...next,
          players: [
            ...next.players,
            {
              id: user.id,
              email: user.email ?? "",
              realNameAlpha: (user.name ?? "").toUpperCase(),
              dateOfBirth: "1990-01-01",
              screenName: user.name ?? "",
              status: "active" as const,
              registrationStage: "tier3" as const,
              createdAt: new Date().toISOString(),
            },
          ],
        };
      }
      if (role === "admin" && !prev.admins.some((a) => a.id === user.id)) {
        next = {
          ...next,
          admins: [
            ...next.admins,
            {
              id: user.id,
              email: user.email ?? "",
              name: user.name ?? "",
              status: "active" as const,
              createdAt: new Date().toISOString(),
            },
          ],
        };
      }
      if (role === "shop_staff" && !prev.shopStaffs.some((s) => s.id === user.id)) {
        next = {
          ...next,
          shopStaffs: [
            ...next.shopStaffs,
            {
              id: user.id,
              email: user.email ?? "",
              name: user.name ?? "",
              roomId: user.scopeId ?? "",
              mustChangePassword: false,
              status: "active" as const,
              createdAt: new Date().toISOString(),
            },
          ],
        };
      }

      // Set auth state
      if (role === "player") return { ...next, auth: { role: "player", playerId: user.id } };
      if (role === "admin") return { ...next, auth: { role: "admin", adminId: user.id } };
      if (role === "shop_staff") return { ...next, auth: { role: "shop_staff", staffId: user.id, roomId: user.scopeId ?? "" } };
      return next;
    });
  }, [session]);

  useEffect(() => {
    const loaded = loadFromStorage();
    if (loaded) setStateRaw(loaded);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) saveToStorage(state);
  }, [state, hydrated]);

  // 関数は useCallback で参照安定化（H-1）
  const setState = useCallback<MockStoreContextValue["setState"]>((updater) => {
    setStateRaw((prev) => updater(prev));
  }, []);

  const resetAll = useCallback(() => {
    setStateRaw(buildSeed());
    if (typeof window !== "undefined") window.localStorage.removeItem(STORAGE_KEY);
  }, []);

  const signInAs = useCallback<MockStoreContextValue["signInAs"]>((auth) => {
    setStateRaw((prev) => ({ ...prev, auth }));
  }, []);

  const signOut = useCallback(() => {
    setStateRaw((prev) => ({ ...prev, auth: { role: null } }));
  }, []);

  const value = useMemo(
    () => ({ state, setState, resetAll, signInAs, signOut }),
    [state, setState, resetAll, signInAs, signOut]
  );

  return <MockStoreContext.Provider value={value}>{children}</MockStoreContext.Provider>;
}

export function useMockStore(): MockStoreContextValue {
  const ctx = useContext(MockStoreContext);
  if (!ctx) throw new Error("useMockStore must be used within MockStoreProvider");
  return ctx;
}
