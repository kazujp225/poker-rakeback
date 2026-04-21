import Link from "next/link";
import { INK, PINK, YELLOW, SAGE, headingEn } from "@/lib/theme";

export function DesktopSidebar({ navItems }: { navItems: { href: string; label: string }[] }) {
  return (
    <aside className="sticky top-0 hidden h-screen self-start border-l lg:block" style={{ borderColor: "rgba(36,25,22,0.18)", background: SAGE }}>
      <div className="flex h-screen flex-col px-6 py-8 text-white">
        <div className="rounded-[24px] border px-4 py-4" style={{ borderColor: "rgba(255,255,255,0.28)", background: "rgba(255,255,255,0.08)" }}>
          <div className="text-[10px] font-black tracking-[0.2em]" style={{ color: YELLOW }}>OFFICIAL MENU</div>
          <div className="mt-3 text-[28px]" style={{ ...headingEn, color: "#fff" }}>MENU.</div>
        </div>

        <nav className="mt-6 grid gap-3 text-[15px] font-black">
          {navItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-[18px] border px-4 py-4 transition-colors hover:bg-white/10"
              style={{ borderColor: "rgba(255,255,255,0.22)", background: "rgba(255,255,255,0.04)" }}
            >
              <span className="flex items-center gap-3">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: PINK }} />
                {item.label}
              </span>
            </a>
          ))}
        </nav>

        <div className="mt-auto rounded-[24px] border p-4" style={{ borderColor: "rgba(255,255,255,0.22)", background: "rgba(255,255,255,0.08)" }}>
          <div className="text-[10px] font-black tracking-[0.2em]" style={{ color: YELLOW }}>START</div>
          <Link
            href="/signup"
            className="mt-4 flex h-12 items-center justify-center rounded-full border text-[12px] font-black tracking-[0.12em]"
            style={{ background: PINK, color: "#fff", borderColor: "rgba(255,255,255,0.24)" }}
          >
            ENTRY / 新規登録
          </Link>
          <Link
            href="/login"
            className="mt-3 flex h-12 items-center justify-center rounded-full border text-[12px] font-black tracking-[0.12em]"
            style={{ background: YELLOW, color: INK, borderColor: "rgba(255,255,255,0.24)" }}
          >
            LOGIN
          </Link>
        </div>
      </div>
    </aside>
  );
}
