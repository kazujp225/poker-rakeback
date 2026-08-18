import Link from "next/link";
import { LanguageMenu } from "@/components/language-menu";
import { INK, PINK, SURFACE_MUTED, SURFACE_DARK, headingEn } from "@/lib/theme";

export function DesktopSidebar({ navItems }: { navItems: { href: string; label: string }[] }) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-[280px] self-start justify-self-end border-l lg:block" style={{ borderColor: "rgba(255,255,255,0.05)", background: SURFACE_DARK }}>
      <div className="flex h-full flex-col px-6 py-8 text-white">
        <div className="rounded-[6px] border px-4 py-4" style={{ borderColor: "rgba(255,255,255,0.03)", background: "rgba(255,255,255,0.03)" }}>
          <div className="flex items-center justify-between gap-3">
            <div className="text-[10px] font-black tracking-[0.2em]" style={{ color: SURFACE_MUTED }}>OFFICIAL MENU</div>
            <LanguageMenu />
          </div>
          <div className="mt-3 text-[28px]" style={{ ...headingEn, color: "#FFF8F6" }}>MENU</div>
        </div>

        <nav className="mt-6 grid gap-3 text-[15px] font-black">
          {navItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-[4px] border px-4 py-4 transition-colors hover:bg-transparent/5"
              style={{ borderColor: "rgba(255,255,255,0.03)", background: "rgba(255,255,255,0.02)" }}
            >
              <span className="flex items-center gap-3">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: PINK }} />
                {item.label}
              </span>
            </a>
          ))}
        </nav>

        <div className="mt-auto rounded-[6px] border p-4" style={{ borderColor: "rgba(255,255,255,0.03)", background: "rgba(255,255,255,0.03)" }}>
          <div className="text-[10px] font-black tracking-[0.2em]" style={{ color: SURFACE_MUTED }}>START</div>
          <Link
            href="/signup"
            className="mt-4 flex h-12 items-center justify-center rounded-full border text-[12px] font-black tracking-[0.12em]"
            style={{ background: PINK, color: "#FFF8F6", borderColor: "rgba(255,255,255,0.03)" }}
          >
            ENTRY / 新規登録
          </Link>
          <Link
            href="/login"
            className="mt-3 flex h-12 items-center justify-center rounded-full border text-[12px] font-black tracking-[0.12em]"
            style={{ background: SURFACE_MUTED, color: INK, borderColor: "rgba(255,255,255,0.03)" }}
          >
            LOGIN
          </Link>
        </div>
      </div>
    </aside>
  );
}
