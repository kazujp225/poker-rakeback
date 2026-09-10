"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { BORDER, INK, PINK } from "@/lib/theme";
import { useThemeMode, type ThemeMode } from "@/lib/theme-mode";
import { useI18n } from "@/lib/i18n";

const OPTIONS: Array<{ mode: ThemeMode; icon: string; ja: string; en: string }> = [
  { mode: "system", icon: "◐", ja: "端末の設定に合わせる", en: "Match device" },
  { mode: "light", icon: "☀", ja: "ライト", en: "Light" },
  { mode: "dark", icon: "☾", ja: "ダーク", en: "Dark" },
];

export function ThemeMenu({ align = "end" }: { align?: "start" | "end" }) {
  const { mode, resolved, ready, setMode } = useThemeMode();
  const { locale } = useI18n();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuLeft, setMenuLeft] = useState<number | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const positionMenu = () => {
      const menu = menuRef.current;
      const anchor = menu?.parentElement;
      if (!menu || !anchor) return;
      const anchorBounds = anchor.getBoundingClientRect();
      const width = menu.getBoundingClientRect().width;
      const preferred = align === "start" ? anchorBounds.left : anchorBounds.right - width;
      const left = Math.max(8, Math.min(preferred, document.documentElement.clientWidth - width - 8));
      setMenuLeft(left - anchorBounds.left);
    };
    positionMenu();
    window.addEventListener("resize", positionMenu);
    window.addEventListener("scroll", positionMenu, true);
    return () => {
      window.removeEventListener("resize", positionMenu);
      window.removeEventListener("scroll", positionMenu, true);
    };
  }, [open, align]);

  const label = (item: (typeof OPTIONS)[number]) => (locale === "en" ? item.en : item.ja);
  // system のときは実際に適用されている側のアイコンを出す（今どちらで見えているかが分かる）。
  const icon = mode === "system" ? (resolved === "dark" ? "☾" : "☀") : mode === "dark" ? "☾" : "☀";

  return (
    <div
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={locale === "en" ? "Select color theme" : "配色を選択"}
        onClick={() => setOpen((v) => !v)}
        data-pb-color="hover-surface"
        className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-full border text-[13px] leading-none transition-colors hover:bg-[color:var(--surface-4)]"
        style={{ borderColor: BORDER, color: INK }}
      >
        {/* 読み込み前は system 前提の見た目のままにして、ハイドレーション差分を出さない */}
        <span aria-hidden="true" data-no-translate>
          {ready ? icon : "◐"}
        </span>
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          className={`absolute top-[calc(100%+8px)] z-50 w-52 overflow-hidden rounded-[6px] border py-1 shadow-xl ${
            align === "start" ? "left-0" : "right-0"
          }`}
          style={{ borderColor: BORDER, background: "var(--surface-2)", maxWidth: "calc(100vw - 16px)", left: menuLeft ?? undefined, right: menuLeft === null ? undefined : "auto" }}
        >
          {OPTIONS.map((item) => {
            const active = item.mode === mode;
            return (
              <button
                key={item.mode}
                type="button"
                role="menuitemradio"
                data-theme-mode={item.mode}
                aria-checked={active}
                data-pb-color="hover-surface"
                onClick={() => {
                  setMode(item.mode);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[12px] font-bold transition-colors hover:bg-[color:var(--surface-4)]"
                style={{ color: active ? PINK : INK }}
              >
                <span>{label(item)}</span>
                <span className="text-[13px] leading-none" aria-hidden="true" data-no-translate>
                  {item.icon}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
