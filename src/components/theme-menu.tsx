"use client";

import { useState } from "react";
import { BORDER, INK, PINK } from "@/lib/theme";
import { useThemeMode, type ThemeMode } from "@/lib/theme-mode";
import { useAnchoredMenu } from "@/lib/hooks/use-anchored-menu";
import { useI18n } from "@/lib/i18n";

const OPTIONS: Array<{ mode: ThemeMode; ja: string }> = [
  { mode: "system", ja: "端末の設定に合わせる" },
  { mode: "light", ja: "ライト" },
  { mode: "dark", ja: "ダーク" },
];

// ☀/☾ の文字グリフは lang=ja だと和文フォントの小さな単色字形になり、他言語のカラー絵文字と揃わない。
// フォントに依存しない SVG で全言語同じ見た目にする。
function ThemeIcon({ mode }: { mode: ThemeMode }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false" data-theme-icon={mode}>
      {mode === "light" ? (
        <>
          <circle cx="12" cy="12" r="4.5" />
          <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
        </>
      ) : mode === "dark" ? (
        <path d="M20 14.2A8.2 8.2 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2Z" />
      ) : (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 3.5a8.5 8.5 0 0 1 0 17Z" fill="currentColor" stroke="none" />
        </>
      )}
    </svg>
  );
}

export function ThemeMenu({ align = "end" }: { align?: "start" | "end" }) {
  const { mode, resolved, ready, setMode } = useThemeMode();
  const [open, setOpen] = useState(false);
  const { menuRef, style: menuStyle } = useAnchoredMenu(open, align);
  // アクセシブル名は辞書の読み込みを待たずに出す（翻訳ブリッジ非依存）。
  const { t } = useI18n();

  // 表示は日本語のまま出し、GlobalI18nBridge に翻訳させる（en 以外も訳される）。
  const label = (item: (typeof OPTIONS)[number]) => item.ja;
  // system のときは実際に適用されている側のアイコンを出す（今どちらで見えているかが分かる）。
  const icon: ThemeMode = mode === "system" ? resolved : mode;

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
        aria-label={t("select_theme")}
        onClick={() => setOpen((v) => !v)}
        data-pb-color="hover-surface"
        className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-full border text-[13px] leading-none hover:bg-[color:var(--surface-4)]"
        style={{ borderColor: BORDER, color: INK }}
      >
        {/* 読み込み前は system 前提の見た目のままにして、ハイドレーション差分を出さない */}
        <ThemeIcon mode={ready ? icon : "system"} />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          className={`absolute top-[calc(100%+8px)] z-50 w-52 overflow-hidden rounded-[6px] border py-1 shadow-xl ${
            align === "start" ? "left-0" : "right-0"
          }`}
          style={{ borderColor: BORDER, background: "var(--surface-2)", maxWidth: "calc(100vw - 16px)", ...menuStyle }}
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
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[12px] font-bold hover:bg-[color:var(--surface-4)]"
                style={{ color: active ? PINK : INK }}
              >
                <span>{label(item)}</span>
                <ThemeIcon mode={item.mode} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
