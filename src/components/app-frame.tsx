"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER } from "@/lib/theme";
import { useI18n, type Locale } from "@/lib/i18n";

type Tab = {
  readonly href: string;
  readonly label: string;
  readonly labelEn: string;
};

type AppFrameProps = {
  readonly children: React.ReactNode;
  readonly tabs: readonly Tab[];
  readonly logoText: string;
  readonly logoHref: string;
  readonly headerRight: React.ReactNode;
};

export function AppFrame({ children, tabs, logoText, logoHref, headerRight }: AppFrameProps) {
  const pathname = usePathname();
  const { locale, setLocale, t } = useI18n();

  const getTabLabel = (href: string, fallback: string) => {
    if (href.endsWith("/home") || href.endsWith("/dashboard")) return t("home");
    if (href.endsWith("/profile") || href.endsWith("/players")) return t("profile");
    if (href.endsWith("/kyc-verifications")) return t("kyc_verification");
    if (href.endsWith("/promo-applications")) return t("promo_verification");
    if (href.endsWith("/session") || href.endsWith("/point-approvals") || href.endsWith("/tickets") || href.endsWith("/movements")) return t("history");
    if (href.endsWith("/exchange") || href.endsWith("/point-exchanges")) return t("exchange");
    if (href.endsWith("/more") || href.endsWith("/content")) return t("more");
    return fallback;
  };

  return (
    <div className="min-h-screen" style={{ background: "#0B0E11", color: INK, paddingBottom: "calc(72px + env(safe-area-inset-bottom))" }}>
      <header
        className="sticky top-0 z-30 border-b"
        style={{ borderColor: BORDER, background: "rgba(11,14,17,0.95)" }}
      >
        <div className="mx-auto flex h-14 max-w-[560px] items-center justify-between px-4">
          <Link href={logoHref} className="flex items-center gap-2.5">
            <span
              className="flex h-7 w-7 items-center justify-center rounded-full border text-[9px] font-bold tracking-[0.08em]"
              style={{ borderColor: BORDER, background: SURFACE_MUTED, color: INK }}
            >
              PB
            </span>
            <div>
              <div className="text-[8px] font-black tracking-[0.18em]" style={{ color: PINK }}>
                POKER BANANA
              </div>
              <div style={{ ...headingEn, color: INK, fontSize: 15 }}>{logoText}</div>
            </div>
          </Link>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                const locales: Locale[] = ["ja", "en", "zh", "hk", "ko"];
                const next = locales[(locales.indexOf(locale) + 1) % locales.length];
                setLocale(next);
              }}
              className="rounded-full border px-2 py-0.5 text-[9px] font-black tracking-[0.05em] hover:bg-[#22262E] transition-colors flex items-center justify-center min-w-[32px]"
              style={{ borderColor: BORDER, color: INK }}
            >
              {locale === "ja" ? "JA" : locale === "en" ? "EN" : locale === "zh" ? "简" : locale === "hk" ? "繁" : "KO"}
            </button>
            {headerRight}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[560px]">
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
            <span>デザイン選び</span>
          </Link>
        </div>
      </main>

      <nav
        className="fixed bottom-0 left-0 right-0 z-40 border-t"
        style={{
          borderColor: "rgba(255,255,255,0.12)",
          background: "#14171C",
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
      >
        <div className="mx-auto grid max-w-[560px]" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
          {tabs.map((t) => {
            const active = pathname?.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                className="relative flex flex-col items-center justify-center py-2 px-0.5 text-center min-w-0"
                style={{ borderTop: active ? `2px solid ${PINK}` : "2px solid transparent" }}
              >
                <span
                  className="text-[8px] sm:text-[9px] font-black tracking-[0.05em] sm:tracking-[0.12em] uppercase truncate w-full"
                  style={{ color: active ? PINK : "rgba(255,255,255,0.55)" }}
                >
                  {t.labelEn}
                </span>
                <span
                  className="mt-0.5 text-[9px] sm:text-[11px] font-bold truncate w-full"
                  style={{ color: active ? INK : "rgba(255,255,255,0.4)" }}
                >
                  {getTabLabel(t.href, locale === "en" ? t.labelEn : t.label)}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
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
