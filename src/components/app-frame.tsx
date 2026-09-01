"use client";

import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { usePathname } from "next/navigation";
import { ADMIN_THEME, INK, PINK, SURFACE_MUTED, headingEn, BORDER } from "@/lib/theme";
import { LanguageMenu } from "@/components/language-menu";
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
}: AppFrameProps) {
  const pathname = usePathname();
  const { t } = useI18n();
  const contentWidthClass = contentWidth === "wide" ? "max-w-[1200px]" : "max-w-[560px]";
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
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className="admin-console-nav-link"
                        data-current={active ? "true" : undefined}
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
                  aria-current={active ? "page" : undefined}
                  className="admin-console-bottom-nav-link"
                  data-current={active ? "true" : undefined}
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
    <div className="flex min-h-screen flex-col" style={{ background: "#0B0E11", color: INK }}>
      <header
        className="sticky top-0 z-30 shrink-0 border-b"
        style={{ borderColor: BORDER, background: "rgba(11,14,17,0.95)", backdropFilter: "blur(8px)" }}
      >
        <div className={`mx-auto flex h-14 w-full ${contentWidthClass} items-center justify-between px-4 sm:px-6`}>
          <Link href={logoHref} className="flex items-center gap-2.5">
            <BrandLogo size={30} />
            <div>
              <div className="text-[8px] font-black tracking-[0.18em]" style={{ color: PINK }}>
                POKER BANANA
              </div>
              <div style={{ ...headingEn, color: INK, fontSize: 15 }}>{logoText}</div>
            </div>
          </Link>
          <div className="flex items-center gap-3">
            <LanguageMenu />
            {headerRight}
          </div>
        </div>
      </header>

      <main className={`mx-auto w-full ${contentWidthClass} flex-1 pb-28`}>
        {children}

        {/* デザイン選びリンク（フッター） */}
        <div className="flex justify-center py-8 pb-4">
          <Link
            href="/design-selector"
            className="flex items-center gap-2 px-5 py-2.5 rounded-full text-[12px] font-bold transition-all hover:scale-105 active:scale-95"
            style={{
              background: "rgba(255,255,255,0.06)",
              border: `1px solid rgba(255,255,255,0.1)`,
              color: "rgba(255,255,255,0.5)",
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
          className="pointer-events-auto shrink-0 touch-manipulation border-t"
          style={{
            borderColor: "rgba(255,255,255,0.12)",
            background: "#14171C",
            paddingBottom: "env(safe-area-inset-bottom)",
          }}
        >
        <div
          className={`mx-auto grid ${navWidthClass} overflow-x-auto overscroll-x-contain`}
          style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(44px, 1fr))` }}
        >
          {tabs.map((t) => {
            const active = pathname?.startsWith(t.href);
            const hasSecondaryLabel = t.labelEn.trim().toLocaleLowerCase() !== t.label.trim().toLocaleLowerCase();
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-label={t.label}
                className="relative flex min-h-14 min-w-11 touch-manipulation select-none flex-col items-center justify-center px-0.5 py-2 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset"
                style={{ borderTop: active ? `2px solid ${PINK}` : "2px solid transparent" }}
              >
                {hasSecondaryLabel && (
                  <span
                    className="w-full truncate text-[8px] font-black uppercase tracking-[0.05em] max-[399px]:hidden sm:text-[9px] sm:tracking-[0.12em]"
                    style={{ color: active ? PINK : "rgba(255,255,255,0.55)" }}
                    aria-hidden="true"
                  >
                    {t.labelEn}
                  </span>
                )}
                <span
                  className={`${hasSecondaryLabel ? "mt-0.5 max-[399px]:mt-0" : ""} w-full truncate text-[10px] font-bold min-[360px]:text-[11px]`}
                  style={{ color: active ? INK : "rgba(255,255,255,0.4)" }}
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
    <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
      <div className="mx-auto max-w-[560px] p-6">
        <p className="text-[14px]">{message}</p>
        <Link href="/login" className="mt-2 inline-block font-bold" style={{ color: PINK }}>
          ログインへ
        </Link>
      </div>
    </div>
  );
}
