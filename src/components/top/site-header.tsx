"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LanguageMenu } from "@/components/language-menu";
import { ThemeMenu } from "@/components/theme-menu";
import { visibleSiteNav } from "@/components/top/site-nav";
import { BrandLogo } from "@/components/brand-logo";
import { useAuth } from "@/lib/hooks/use-auth";

// 公開サイトの共通ヘッダー。
// スマートフォンではロゴとメニューボタンだけを出し、
// ログイン・会員登録とその他のメニューはメニューボタン内に収納する。

const YELLOW = "var(--accent)";
const BORDER = "rgba(var(--overlay-rgb),0.10)";

function getDashboardPath(role?: string): string {
  if (role === "admin") return "/admin/dashboard";
  if (role === "shop_staff") return "/shop/dashboard";
  return "/player/home";
}

export function SiteHeader() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const { user, isAuthenticated, signOut } = useAuth();
  const isLoggedIn = isAuthenticated && !!user;
  const userRole = user?.role;
  const navItems = visibleSiteNav(userRole);

  const isCurrent = (href: string) => {
    const path = href.split("?")[0];
    if (path === "/") return pathname === "/";
    return pathname.startsWith(path);
  };

  return (
    <header
      className="sticky top-0 z-40 border-b"
      style={{ borderColor: BORDER, background: "var(--canvas)" }}
    >
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
        {/* ロゴ */}
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="Poker Banana ホーム">
          <BrandLogo size={36} priority />
          <span className="text-[15px] font-black tracking-[0.04em] text-[color:var(--ink)]">POKER <span style={{ color: "var(--accent-ink)" }}>BANANA</span></span>
        </Link>

        {/* 翻訳後のラベルも収まる幅から中央メニューを表示する。 */}
        <nav
          className="ml-3 hidden min-w-0 flex-1 items-center gap-0.5 overflow-x-auto xl:flex lg:ml-4 lg:gap-1"
          aria-label="サイトメニュー"
        >
          {navItems.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              aria-current={isCurrent(item.href) ? "page" : undefined}
              className="whitespace-nowrap rounded-full px-2 py-2 text-[12px] font-bold transition-colors hover:bg-[color:rgba(var(--overlay-rgb),0.05)] hover:text-[color:var(--ink)] lg:px-3 lg:text-[13px]"
              style={{ color: isCurrent(item.href) ? "var(--ink)" : "var(--ink-3)" }}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <div className="hidden items-center gap-2 sm:flex">
            <ThemeMenu />
            <LanguageMenu />
          </div>
          {isLoggedIn ? (
            <>
              <Link
                href={getDashboardPath(userRole)}
                className="hidden whitespace-nowrap rounded-full border px-4 py-2 text-[13px] font-bold text-[color:var(--ink)] transition-colors hover:bg-[color:rgba(var(--overlay-rgb),0.05)] sm:inline-flex"
                style={{ borderColor: BORDER }}
              >
                マイページ
              </Link>
              <button
                type="button"
                onClick={() => void signOut()}
                className="hidden whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-bold text-[color:var(--ink-3)] transition-colors hover:bg-[color:rgba(var(--overlay-rgb),0.05)] hover:text-[color:var(--ink)] sm:inline-flex"
              >
                ログアウト
              </button>
            </>
          ) : (
            <>
              <Link
                href="/signup"
                className="hidden whitespace-nowrap rounded-full border px-4 py-2 text-[13px] font-black text-[color:var(--ink)] transition-colors hover:bg-[color:rgba(var(--overlay-rgb),0.05)] sm:inline-flex"
                style={{ borderColor: YELLOW }}
              >
                無料会員登録
              </Link>
              <Link
                href="/login"
                className="hidden whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-black text-black transition-transform hover:-translate-y-0.5 sm:inline-flex"
                style={{ background: YELLOW }}
              >
                マイページにログイン
              </Link>
            </>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-label="メニュー"
            className="flex h-10 w-10 items-center justify-center rounded-[6px] border text-[color:var(--ink)] xl:hidden"
            style={{ borderColor: BORDER }}
          >
            <span className="text-[16px]" aria-hidden="true">
              {menuOpen ? "×" : "≡"}
            </span>
          </button>
        </div>
      </div>

      {/* モバイルのメニュー */}
      {menuOpen && (
        <nav
          className="border-t px-4 pb-4 pt-2 xl:hidden"
          style={{ borderColor: BORDER }}
          aria-label="サイトメニュー"
        >
          {navItems.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              onClick={() => setMenuOpen(false)}
              className="block rounded-[6px] px-3 py-3 text-[14px] font-bold transition-colors hover:bg-[color:rgba(var(--overlay-rgb),0.05)]"
              style={{ color: isCurrent(item.href) ? "var(--ink)" : "var(--ink-3)" }}
            >
              {item.label}
            </Link>
          ))}
          {/* 狭い画面ではログイン導線と各メニューをここにまとめる（ヘッダー行に収まらないため） */}
          <div className="mt-2 space-y-2 border-t pt-3 sm:hidden" style={{ borderColor: BORDER }}>
            {isLoggedIn ? (
              <>
                <Link
                  href={getDashboardPath(userRole)}
                  onClick={() => setMenuOpen(false)}
                  className="block rounded-[6px] px-3 py-3 text-[14px] font-bold text-[color:var(--ink)]"
                >
                  マイページ
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void signOut();
                  }}
                  className="block w-full rounded-[6px] px-3 py-3 text-left text-[14px] font-bold text-[color:var(--ink-3)]"
                >
                  ログアウト
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMenuOpen(false)}
                  className="block rounded-[6px] border px-3 py-3 text-center text-[14px] font-bold text-[color:var(--ink)]"
                  style={{ borderColor: BORDER }}
                >
                  マイページにログイン
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMenuOpen(false)}
                  className="block rounded-[6px] px-3 py-3 text-center text-[14px] font-black text-black"
                  style={{ background: YELLOW }}
                >
                  無料会員登録
                </Link>
              </>
            )}
            <div className="flex items-center gap-2 pt-1">
              <ThemeMenu align="start" />
              <LanguageMenu align="start" />
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
