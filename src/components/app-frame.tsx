"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER, SURFACE_DARK } from "@/lib/theme";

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

  return (
    <div className="min-h-screen pb-[72px]" style={{ background: SURFACE_DARK, color: INK }}>
      <header
        className="sticky top-0 z-30 border-b"
        style={{ borderColor: BORDER, background: "var(--theme-bg, rgba(11,14,17,0.95))" }}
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
          <div className="flex items-center gap-3">{headerRight}</div>
        </div>
      </header>

      <main className="mx-auto max-w-[560px]">{children}</main>

      <nav
        className="fixed bottom-0 left-0 right-0 z-40 border-t"
        style={{ borderColor: "rgba(255,255,255,0.12)", background: "var(--theme-card-bg, #14171C)" }}
      >
        <div className="mx-auto grid max-w-[560px]" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
          {tabs.map((t) => {
            const active = pathname?.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                className="relative flex flex-col items-center justify-center py-2.5"
                style={{ borderTop: active ? `2px solid ${PINK}` : "2px solid transparent" }}
              >
                <span
                  className="text-[9px] font-black tracking-[0.12em]"
                  style={{ color: active ? PINK : "rgba(255,255,255,0.55)" }}
                >
                  {t.labelEn}
                </span>
                <span
                  className="mt-0.5 text-[11px] font-bold"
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
  );
}

export function UnauthenticatedMessage({ message }: { readonly message: string }) {
  return (
    <div className="min-h-screen" style={{ background: SURFACE_DARK, color: INK }}>
      <div className="mx-auto max-w-[560px] p-6">
        <p className="text-[14px]">{message}</p>
        <Link href="/login" className="mt-2 inline-block font-bold" style={{ color: PINK }}>
          ログインへ
        </Link>
      </div>
    </div>
  );
}
