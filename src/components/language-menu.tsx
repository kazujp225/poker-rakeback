"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { BORDER, INK, PINK } from "@/lib/theme";
import { useI18n, type Locale } from "@/lib/i18n";

const LANGUAGES: Array<{ locale: Locale; code: string; label: string }> = [
  { locale: "ja", code: "JA", label: "日本語" },
  { locale: "en", code: "EN", label: "English" },
  { locale: "zh", code: "简", label: "简体中文" },
  { locale: "hk", code: "繁", label: "繁體中文" },
  { locale: "ko", code: "KO", label: "한국어" },
];

export function LanguageMenu({ align = "end" }: { align?: "start" | "end" }) {
  const { locale, setLocale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuLeft, setMenuLeft] = useState<number | null>(null);
  const current = LANGUAGES.find((item) => item.locale === locale) ?? LANGUAGES[0];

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

  return (
    <div className="relative" onBlur={(e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
    }}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("select_language")}
        onClick={() => setOpen((v) => !v)}
        data-pb-color="hover-surface"
        className="inline-flex h-[30px] min-w-[48px] items-center justify-center gap-1.5 rounded-full border px-2 text-[9px] font-black tracking-[0.05em] hover:bg-[color:var(--surface-4)]"
        style={{ borderColor: BORDER, color: INK }}
      >
        <span className="flex flex-col gap-[2px]" aria-hidden="true">
          <span className="block h-[1.5px] w-3 rounded-full" style={{ background: INK }} />
          <span className="block h-[1.5px] w-3 rounded-full" style={{ background: INK }} />
          <span className="block h-[1.5px] w-3 rounded-full" style={{ background: INK }} />
        </span>
        <span data-no-translate>{current.code}</span>
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          className={`absolute top-[calc(100%+8px)] z-50 w-40 overflow-hidden rounded-[6px] border py-1 shadow-xl ${
            align === "start" ? "left-0" : "right-0"
          }`}
          style={{ borderColor: BORDER, background: "var(--pb-color-language-panel, var(--surface-2))", maxWidth: "calc(100vw - 16px)", left: menuLeft ?? undefined, right: menuLeft === null ? undefined : "auto" }}
        >
          {LANGUAGES.map((item) => {
            const active = item.locale === locale;
            return (
              <button
                key={item.locale}
                type="button"
                role="menuitemradio"
                data-locale={item.locale}
                aria-checked={active}
                data-pb-color="hover-surface"
                onClick={() => {
                  setLocale(item.locale);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[12px] font-bold hover:bg-[color:var(--surface-4)]"
                style={{ color: active ? PINK : INK }}
              >
                <span>{item.label}</span>
                <span className="text-[10px] font-black" data-no-translate>{item.code}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
