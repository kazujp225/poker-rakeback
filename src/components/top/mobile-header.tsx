"use client";

import Link from "next/link";
import Image from "next/image";
import { INK, PINK, YELLOW } from "@/lib/theme";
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
      className="sticky top-0 z-50 border-b lg:hidden"
      style={{ background: "rgba(255,253,247,0.92)", borderColor: INK, backdropFilter: "blur(14px) saturate(140%)" }}
    >
      <div className="mx-auto flex h-16 max-w-[820px] items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-3" onClick={() => setMenuOpen(false)}>
          <span className="relative block h-9 w-9 rounded-full border" style={{ borderColor: INK, background: YELLOW }}>
            <span className="ants-bob absolute inset-0 block">
              <Image src="/monkey/monkey-01.png" alt="" fill unoptimized className="object-contain p-1" />
            </span>
          </span>
          <div>
            <BrandMark />
          </div>
        </Link>

        <button
          type="button"
          aria-label="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
          className="flex h-11 w-11 items-center justify-center rounded-full border"
          style={{ borderColor: INK, background: menuOpen ? PINK : "#fff" }}
        >
          <span className="flex w-5 flex-col gap-[4px]">
            {[0, 1, 2].map((line) => (
              <span key={line} className="block h-[2px] rounded-full transition-all" style={{ background: menuOpen ? "#fff" : INK }} />
            ))}
          </span>
        </button>
      </div>

      {menuOpen && (
        <div className="border-t" style={{ borderColor: INK, background: "rgba(255,255,255,0.98)" }}>
          <div className="mx-auto max-w-[820px] px-4 py-5">
            <nav className="grid gap-2">
              {navItems.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-between rounded-[18px] border px-4 py-4 text-[14px] font-bold"
                  style={{ borderColor: INK, background: "#fff" }}
                >
                  <span>{item.label}</span>
                  <span style={{ color: PINK }}>→</span>
                </a>
              ))}
            </nav>
          </div>
        </div>
      )}
    </header>
  );
}
