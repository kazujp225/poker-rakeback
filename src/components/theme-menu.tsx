"use client";

import { useState } from "react";
import { BORDER, INK, PINK } from "@/lib/theme";
import { useThemeMode, type ThemeMode } from "@/lib/theme-mode";
import { useAnchoredMenu } from "@/lib/hooks/use-anchored-menu";
import { useI18n } from "@/lib/i18n";

const OPTIONS: Array<{ mode: ThemeMode; icon: string; ja: string }> = [
  { mode: "system", icon: "◐", ja: "端末の設定に合わせる" },
  { mode: "light", icon: "☀", ja: "ライト" },
  { mode: "dark", icon: "☾", ja: "ダーク" },
];

export function ThemeMenu({ align = "end" }: { align?: "start" | "end" }) {
  const { mode, resolved, ready, setMode } = useThemeMode();
  const [open, setOpen] = useState(false);
  const { menuRef, style: menuStyle } = useAnchoredMenu(open, align);
  // アクセシブル名は辞書の読み込みを待たずに出す（翻訳ブリッジ非依存）。
  const { t } = useI18n();

  // 表示は日本語のまま出し、GlobalI18nBridge に翻訳させる（en 以外も訳される）。
  const label = (item: (typeof OPTIONS)[number]) => item.ja;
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
        aria-label={t("select_theme")}
        onClick={() => setOpen((v) => !v)}
        data-pb-color="hover-surface"
        className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-full border text-[13px] leading-none hover:bg-[color:var(--surface-4)]"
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
