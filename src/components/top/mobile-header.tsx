"use client";

import Link from "next/link";
import { LanguageMenu } from "@/components/language-menu";
import { INK, PINK, SURFACE_MUTED, BORDER } from "@/lib/theme";
import { BrandMark } from "./brand-mark";

export function MobileHeader({
  menuOpen,
  setMenuOpen,
  navItems,
}: {
  menuOpen: boolean;
  setMenuOpen: (value: boolean | ((prev: boolean) => boolean)) => void;
  navItems: { href: string; label: string }[];
}) {
  return (
    <header
      className="fixed inset-x-0 top-0 z-50 w-full border-b lg:hidden"
      style={{ background: "rgba(11,14,17,0.95)", borderColor: BORDER, backdropFilter: "blur(14px) saturate(140%)" }}
    >
      <div className="mx-auto flex h-16 max-w-[820px] items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-3" onClick={() => setMenuOpen(false)}>
          <span className="flex h-9 w-9 items-center justify-center rounded-full border text-[11px] font-bold tracking-[0.08em]" style={{ borderColor: BORDER, background: SURFACE_MUTED, color: INK }}>
            PB
          </span>
          <div>
            <BrandMark />
          </div>
        </Link>

        <div className="flex items-center gap-2">
          <LanguageMenu />
          <button
            type="button"
            aria-label="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="flex h-11 w-11 items-center justify-center rounded-full border"
            style={{ borderColor: BORDER, background: menuOpen ? PINK : "#1A1D24" }}
          >
            <span className="flex w-5 flex-col gap-[4px]">
              {[0, 1, 2].map((line) => (
                <span key={line} className="block h-[2px] rounded-full transition-all" style={{ background: menuOpen ? "#fff" : INK }} />
              ))}
            </span>
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t" style={{ borderColor: BORDER, background: "rgba(11,14,17,0.98)" }}>
          <div className="mx-auto max-w-[820px] px-4 py-5">
            <nav className="grid gap-2">
              {navItems.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-between rounded-[4px] border px-4 py-4 text-[14px] font-bold"
                  style={{ borderColor: BORDER, background: "transparent" }}
                >
                  <span>{item.label}</span>
                  <span style={{ color: PINK }}>→</span>
                </a>
              ))}
            </nav>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Link
                href="/login"
                onClick={() => setMenuOpen(false)}
                className="flex h-12 items-center justify-center rounded-full border text-[12px] font-black tracking-[0.1em]"
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
              >
                LOGIN
              </Link>
              <Link
                href="/signup"
                onClick={() => setMenuOpen(false)}
                className="flex h-12 items-center justify-center rounded-full border text-[12px] font-black tracking-[0.1em]"
                style={{ borderColor: BORDER, background: PINK, color: "#FFF8F6" }}
              >
                SIGN UP
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
