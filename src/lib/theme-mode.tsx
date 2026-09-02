"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

/**
 * 配色モード。
 * - system: OS の設定（prefers-color-scheme）に追従する
 * - light / dark: 明示指定。html[data-theme] が付き、OS 設定より優先される
 *
 * 実際の色は src/app/globals.css のテーマトークンが切り替える。
 * ここは「どのモードか」の状態管理と html への反映だけを担当する。
 */
export type ThemeMode = "system" | "light" | "dark";

export const THEME_STORAGE_KEY = "theme";

/** 初回描画のちらつきを防ぐため、layout.tsx の <head> で同じ処理を先に走らせる。 */
export const RESTORE_THEME_BEFORE_PAINT = `try{var m=localStorage.getItem("${THEME_STORAGE_KEY}");if(m==="light"||m==="dark"){document.documentElement.dataset.theme=m}}catch{}`;

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === "system" || value === "light" || value === "dark";
}

function applyThemeMode(mode: ThemeMode) {
  const root = document.documentElement;
  if (mode === "system") delete root.dataset.theme;
  else root.dataset.theme = mode;
}

type ThemeModeContextValue = {
  readonly mode: ThemeMode;
  /** system のときに OS 設定を解決した実際の配色。 */
  readonly resolved: "light" | "dark";
  /** localStorage を読み終えたか。読み込み前はUIを確定させない。 */
  readonly ready: boolean;
  readonly setMode: (mode: ThemeMode) => void;
};

const ThemeModeContext = createContext<ThemeModeContextValue>({
  mode: "system",
  resolved: "dark",
  ready: false,
  setMode: () => {},
});

export function ThemeModeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>("system");
  const [systemDark, setSystemDark] = useState(true);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let stored: ThemeMode = "system";
    try {
      const value = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (isThemeMode(value)) stored = value;
    } catch {
      // プライベートモード等で localStorage が使えない場合は system 扱い。
    }
    setModeState(stored);
    applyThemeMode(stored);

    const query = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(query.matches);
    setReady(true);

    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    applyThemeMode(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // 保存できなくても、このセッションの表示は切り替わる。
    }
  }, []);

  const value = useMemo<ThemeModeContextValue>(
    () => ({
      mode,
      resolved: mode === "system" ? (systemDark ? "dark" : "light") : mode,
      ready,
      setMode,
    }),
    [mode, systemDark, ready, setMode],
  );

  return <ThemeModeContext.Provider value={value}>{children}</ThemeModeContext.Provider>;
}

export function useThemeMode() {
  return useContext(ThemeModeContext);
}
