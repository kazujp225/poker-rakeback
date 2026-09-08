"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { usePathname } from "next/navigation";
import { ADMIN_THEME, INK, PINK, SURFACE_MUTED, headingEn, BORDER, ACCENT } from "@/lib/theme";
import { LanguageMenu } from "@/components/language-menu";
import { ThemeMenu } from "@/components/theme-menu";
import { useI18n } from "@/lib/i18n";

type Tab = {
  readonly href: string;
  readonly label: string;
  readonly labelEn: string;
};

export type AdminNavItem = {
  readonly href: string;
  readonly label: string;
};

export type AdminNavGroup = {
  readonly label: string;
  readonly items: readonly AdminNavItem[];
};

type AppFrameProps = {
  readonly children: React.ReactNode;
  readonly tabs: readonly Tab[];
  readonly logoText: string;
  readonly logoHref: string;
  readonly headerRight: React.ReactNode;
  readonly variant?: "default" | "admin-console";
  readonly adminNavigation?: readonly AdminNavGroup[];
  readonly navStatus?: React.ReactNode;
  readonly contentWidth?: "default" | "wide";
  /**
   * lg(1024px)以上でタブをヘッダーに移し、コンテンツ幅をデスクトップまで広げる。
   * 既定は false（従来どおりモバイル1カラム＋下部タブバー）。
   */
  readonly desktopNav?: boolean;
};

function isRouteActive(pathname: string | null, href: string) {
  return pathname === href || pathname?.startsWith(`${href}/`) === true;
}

export function AppFrame({
  children,
  tabs,
  logoText,
  logoHref,
  headerRight,
  variant = "default",
  adminNavigation = [],
  navStatus,
  contentWidth = "default",
  desktopNav = false,
}: AppFrameProps) {
  const pathname = usePathname();
  const { t } = useI18n();
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  useEffect(() => {
    if (!pendingHref) return;
    const timeout = window.setTimeout(() => setPendingHref(null), 8000);
    return () => window.clearTimeout(timeout);
  }, [pendingHref]);
  // desktopNav のときだけ、モバイルの560px1カラムから lg 以上でデスクトップ幅へ広げる。
  const contentWidthClass =
    contentWidth === "wide"
      ? "max-w-[1200px]"
      : desktopNav
        ? "max-w-[560px] lg:max-w-none"
        : "max-w-[560px]";
  const headerWidthClass = desktopNav
    ? "max-w-[560px] lg:max-w-[1440px]"
    : contentWidthClass;
  // 下部タブバーは desktopNav のとき lg 未満だけで使う（lg 以上はヘッダー内のナビ）。
  const navWidthClass = contentWidth === "wide" ? "max-w-[900px]" : "max-w-[560px]";

  if (variant === "admin-console") {
    return (
      <div
        data-app-variant="admin-console"
        className="admin-console-frame"
        style={{ background: ADMIN_THEME.canvas, color: ADMIN_THEME.text }}
      >
        <a href="#admin-main" className="admin-console-skip-link">
          メインコンテンツへ移動
        </a>
        <aside data-admin-sidebar className="admin-console-sidebar">
          <Link
            href={logoHref}
            className="admin-console-sidebar-brand"
            aria-label={`${logoText} 管理画面トップ`}
          >
            <BrandLogo size={26} className="admin-console-brand-mark" />
            <span>
              <span className="admin-console-brand-kicker">POKER BANANA</span>
              <span className="admin-console-brand-title">{logoText}</span>
            </span>
          </Link>
          <nav className="admin-console-sidebar-nav" aria-label="管理者メニュー">
            {adminNavigation.map((group) => (
              <section key={group.label} className="admin-console-nav-group" aria-labelledby={`admin-nav-${group.label}`}>
                <h2 id={`admin-nav-${group.label}`} className="admin-console-nav-heading">
                  {group.label}
                </h2>
                <div>
                  {group.items.map((item) => {
                    const active = isRouteActive(pathname, item.href);
                    const pending = !active && pendingHref === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        prefetch
                        onClick={() => {
                          if (!active) setPendingHref(item.href);
                        }}
                        aria-current={active ? "page" : undefined}
                        aria-busy={pending || undefined}
                        className="admin-console-nav-link"
                        data-current={active ? "true" : undefined}
                        data-pending={pending ? "true" : undefined}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              </section>
            ))}
          </nav>
        </aside>

        <header className="admin-console-header">
          <Link
            href={logoHref}
            className="admin-console-mobile-brand"
            aria-label={`${logoText} 管理画面トップ`}
          >
            <BrandLogo size={26} className="admin-console-brand-mark" />
            <span className="admin-console-brand-title">{logoText}</span>
          </Link>
          <div className="admin-console-utility-label" aria-hidden="true">
            OPERATIONS CONSOLE
          </div>
          <div className="admin-console-header-actions">
            <ThemeMenu />
            <LanguageMenu />
            {headerRight}
          </div>
        </header>

        <main id="admin-main" data-admin-main className="admin-console-main" tabIndex={-1}>
          <div className="admin-console-main-inner">{children}</div>
        </main>

        <nav data-admin-bottom-nav className="admin-console-bottom-nav" aria-label="管理者モバイルメニュー">
          <div className="admin-console-bottom-nav-grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
            {tabs.map((tab) => {
              const active = isRouteActive(pathname, tab.href);
              // labelEn は英語ロケール以外では label と同じ値になる。
              // そのまま2段で描くと同じ文字が上下に重複して表示されるため、
              // 値が異なるときだけ英語ラベルを出す（PC側サイドバーと同じ判定）。
              const hasSecondaryLabel =
                tab.labelEn.trim().toLocaleLowerCase() !== tab.label.trim().toLocaleLowerCase();
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  prefetch
                  onPointerDown={() => {
                    // onClickを待たず、指が触れたフレームで押下先を表示する。
                    if (!active) setPendingHref(tab.href);
                  }}
                  onPointerCancel={() => {
                    if (pendingHref === tab.href) setPendingHref(null);
                  }}
                  onClick={() => {
                    if (!active) setPendingHref(tab.href);
                  }}
                  aria-current={active ? "page" : undefined}
                  aria-busy={(!active && pendingHref === tab.href) || undefined}
                  className="admin-console-bottom-nav-link"
                  data-current={active ? "true" : undefined}
                  data-pending={!active && pendingHref === tab.href ? "true" : undefined}
                >
                  {hasSecondaryLabel && (
                    <span className="admin-console-bottom-nav-en" aria-hidden="true">
                      {tab.labelEn}
                    </span>
                  )}
                  <span className="admin-console-bottom-nav-label">{tab.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip" style={{ background: "var(--canvas)", color: INK }}>
      <header
        className="sticky top-0 z-30 shrink-0 border-b"
        style={{ borderColor: "rgba(var(--overlay-rgb),0.10)", background: "color-mix(in srgb, var(--canvas) 95%, transparent)", backdropFilter: "blur(8px)" }}
      >
        <div className={`mx-auto flex h-14 w-full min-w-0 items-center justify-between px-4 sm:px-6 ${headerWidthClass} ${desktopNav ? "lg:h-[72px] lg:gap-6 lg:px-8" : ""}`}>
          <Link href={logoHref} className="flex items-center gap-2.5 lg:shrink-0">
            <BrandLogo size={30} />
            <div>
              <div className="text-[8px] font-black tracking-[0.18em]" style={{ color: PINK }}>
                POKER BANANA
              </div>
              <div className="whitespace-nowrap" style={{ ...headingEn, color: INK, fontSize: 15 }}>{logoText}</div>
            </div>
          </Link>
          {/* デスクトップ用ナビ。lg未満では画面下のタブバー側を使う。 */}
          {desktopNav && (
          <nav className="hidden min-w-0 flex-1 items-center justify-center gap-1 lg:flex" aria-label="メインメニュー">
            {tabs.map((tab) => {
              const active = isRouteActive(pathname, tab.href);
              const pending = !active && pendingHref === tab.href;
              const highlighted =
                pending || (active && (pendingHref === null || pendingHref === tab.href));
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  prefetch
                  onPointerDown={() => {
                    if (!active) setPendingHref(tab.href);
                  }}
                  onPointerCancel={() => {
                    if (pendingHref === tab.href) setPendingHref(null);
                  }}
                  onClick={() => {
                    if (!active) setPendingHref(tab.href);
                  }}
                  aria-current={active ? "page" : undefined}
                  aria-busy={pending || undefined}
                  data-pending={pending ? "true" : undefined}
                  className="relative flex h-[72px] shrink-0 touch-manipulation select-none items-center px-3 text-[13px] font-bold transition-[color,opacity] duration-150 motion-reduce:transition-none hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)] focus-visible:ring-inset"
                  style={{
                    color: highlighted ? INK : "var(--ink-3)",
                    opacity: pending ? 0.72 : undefined,
                  }}
                >
                  <span className="relative">
                    {tab.label}
                    {highlighted && (
                      <span
                        aria-hidden="true"
                        className="absolute -bottom-[7px] left-0 h-0.5 w-full rounded-full"
                        style={{ background: ACCENT }}
                      />
                    )}
                  </span>
                </Link>
              );
            })}
          </nav>
          )}
          <div className="flex min-w-0 items-center gap-3 lg:shrink-0">
            <ThemeMenu />
            <LanguageMenu />
            {headerRight}
          </div>
        </div>
      </header>

      <main className={`mx-auto w-full min-w-0 max-w-full flex-1 pb-28 ${contentWidthClass} ${desktopNav ? "lg:pb-16" : ""}`}>
        {children}

        {/* デザイン選びリンク（フッター） */}
        <div className="flex justify-center py-8 pb-4">
          <Link
            href="/design-selector"
            className="flex items-center gap-2 px-5 py-2.5 rounded-full text-[12px] font-bold transition-all hover:scale-105 active:scale-95"
            style={{
              background: "rgba(var(--overlay-rgb),0.06)",
              border: `1px solid rgba(var(--overlay-rgb),0.1)`,
              color: "var(--ink-3)",
            }}
          >
            <span className="text-[15px]">🎨</span>
            <span>{t("design_selection")}</span>
          </Link>
        </div>
      </main>

      <div className="fixed bottom-0 left-0 right-0 z-50 flex flex-col pointer-events-none">
        <div className="pointer-events-auto">
          {navStatus}
        </div>
        <nav
          className={`pointer-events-auto shrink-0 touch-manipulation border-t ${desktopNav ? "lg:hidden" : ""}`}
          style={{
            borderColor: "rgba(var(--overlay-rgb),0.12)",
            background: "var(--surface-2)",
            paddingBottom: "env(safe-area-inset-bottom)",
          }}
        >
        <div
          className={`mx-auto grid ${navWidthClass} overflow-x-auto overscroll-x-contain`}
          style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(44px, 1fr))` }}
        >
          {tabs.map((t) => {
            const active = isRouteActive(pathname, t.href);
            const pending = !active && pendingHref === t.href;
            const highlighted =
              pending || (active && (pendingHref === null || pendingHref === t.href));
            const hasSecondaryLabel = t.labelEn.trim().toLocaleLowerCase() !== t.label.trim().toLocaleLowerCase();
            return (
              <Link
                key={t.href}
                href={t.href}
                prefetch
                onPointerDown={() => {
                  if (!active) setPendingHref(t.href);
                }}
                onPointerCancel={() => {
                  if (pendingHref === t.href) setPendingHref(null);
                }}
                onClick={() => {
                  if (!active) setPendingHref(t.href);
                }}
                aria-label={t.label}
                aria-current={active ? "page" : undefined}
                aria-busy={pending || undefined}
                data-pending={pending ? "true" : undefined}
                className="relative flex min-h-14 min-w-11 touch-manipulation select-none flex-col items-center justify-center px-0.5 py-2 text-center transition-[background-color,opacity] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset"
                style={{
                  borderTop: highlighted ? `2px solid ${ACCENT}` : "2px solid transparent",
                  background: pending ? "rgba(var(--overlay-rgb),0.07)" : undefined,
                  opacity: pending ? 0.72 : undefined,
                }}
              >
                {hasSecondaryLabel && (
                  <span
                    className="w-full truncate text-[8px] font-black uppercase tracking-[0.05em] max-[399px]:hidden sm:text-[9px] sm:tracking-[0.12em]"
                    style={{ color: highlighted ? PINK : "var(--ink-4)" }}
                    aria-hidden="true"
                  >
                    {t.labelEn}
                  </span>
                )}
                <span
                  className={`${hasSecondaryLabel ? "mt-0.5 max-[399px]:mt-0" : ""} w-full truncate text-[10px] font-bold min-[360px]:text-[11px]`}
                  style={{ color: highlighted ? INK : "var(--ink-3)" }}
                >
                  {t.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  </div>
);
}

export function UnauthenticatedMessage({ message }: { readonly message: string }) {
  return (
    <div className="min-h-screen" style={{ background: "var(--canvas)", color: INK }}>
      <div className="mx-auto max-w-[560px] p-6">
        <p className="text-[14px]">{message}</p>
        <Link href="/login" className="mt-2 inline-block font-bold" style={{ color: PINK }}>
          ログインへ
        </Link>
      </div>
    </div>
  );
}
