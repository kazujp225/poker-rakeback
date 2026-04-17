"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { AuthState, MockState } from "./types";
import { buildSeed } from "./seed";

const STORAGE_KEY = "poker-rakeback-mock-v2";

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

  useEffect(() => {
    const loaded = loadFromStorage();
    if (loaded) setStateRaw(loaded);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) saveToStorage(state);
  }, [state, hydrated]);

  const setState: MockStoreContextValue["setState"] = (updater) => {
    setStateRaw((prev) => updater(prev));
  };

  const resetAll = () => {
    setStateRaw(buildSeed());
    if (typeof window !== "undefined") window.localStorage.removeItem(STORAGE_KEY);
  };

  const signInAs: MockStoreContextValue["signInAs"] = (auth) => {
    setStateRaw((prev) => ({ ...prev, auth }));
  };

  const signOut = () => {
    setStateRaw((prev) => ({ ...prev, auth: { role: null } }));
  };

  const value = useMemo(
    () => ({ state, setState, resetAll, signInAs, signOut }),
    [state]
  );

  return <MockStoreContext.Provider value={value}>{children}</MockStoreContext.Provider>;
}

export function useMockStore(): MockStoreContextValue {
  const ctx = useContext(MockStoreContext);
  if (!ctx) throw new Error("useMockStore must be used within MockStoreProvider");
  return ctx;
}
