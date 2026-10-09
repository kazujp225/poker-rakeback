import Link from "next/link";
import { OFFICIAL_LINE_URL } from "@/lib/line";
import { OFFICIAL_X_URL, SITE_DESCRIPTION, visibleSiteNav } from "@/components/top/site-nav";
import { BrandLogo } from "@/components/brand-logo";

// 公開サイトの共通フッター。

const YELLOW = "var(--accent)";
const BORDER = "rgba(var(--overlay-rgb),0.10)";

const LEGAL_LINKS = [
  { label: "利用規約", href: "/terms" },
  { label: "会員限定特典・Banana Point利用規約", href: "/terms/banana-point" },
  { label: "プライバシーポリシー", href: "/privacy" },
  { label: "お問い合わせ", href: OFFICIAL_LINE_URL, external: true },
];

export function SiteFooter() {
  return (
    <footer className="border-t px-4 py-12 sm:px-6" style={{ borderColor: BORDER, background: "var(--canvas)" }}>
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col items-center gap-3 text-center">
          <Link href="/" className="flex items-center gap-2" aria-label="Poker Banana ホーム">
            <BrandLogo size={36} />
            <span className="text-[15px] font-black tracking-[0.04em] text-[color:var(--ink)]">POKER BANANA</span>
          </Link>
          <p className="max-w-2xl text-[12px] leading-6 text-[color:var(--ink-3)]">{SITE_DESCRIPTION}</p>
        </div>

        <nav className="mt-8 flex flex-wrap justify-center gap-2" aria-label="フッターメニュー">
          {[
            // フッターはログイン状態を持たないため、公開メニューだけを並べる。
            ...visibleSiteNav(),
            { label: "新規登録", href: "/signup" },
            { label: "ログイン", href: "/login" },
          ].map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="rounded-full border px-4 py-1.5 text-[12px] font-bold text-[color:var(--ink-2)] transition-all hover:bg-yellow-400 hover:text-black"
              style={{ borderColor: BORDER }}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <a
            href={OFFICIAL_LINE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border px-4 py-1.5 text-[12px] font-bold text-[color:var(--ink-2)] transition-colors hover:text-[color:var(--ink)]"
            style={{ borderColor: BORDER }}
          >
            LINE
          </a>
          <a
            href={OFFICIAL_X_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border px-4 py-1.5 text-[12px] font-bold text-[color:var(--ink-2)] transition-colors hover:text-[color:var(--ink)]"
            style={{ borderColor: BORDER }}
          >
            X
          </a>
        </div>

        <div className="mt-8 flex flex-wrap justify-center gap-4 border-t pt-6" style={{ borderColor: BORDER }}>
          {LEGAL_LINKS.map((item) =>
            item.external ? (
              <a
                key={item.label}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-6 items-center text-[11px] font-bold text-[color:var(--ink-4)] transition-colors hover:text-[color:var(--ink-2)]"
              >
                {item.label}
              </a>
            ) : (
              <Link
                key={item.label}
                href={item.href}
                className="inline-flex min-h-6 items-center text-[11px] font-bold text-[color:var(--ink-4)] transition-colors hover:text-[color:var(--ink-2)]"
              >
                {item.label}
              </Link>
            ),
          )}
        </div>

        <p className="mt-6 text-center text-[11px] text-[color:var(--ink-4)]">
          © {new Date().getFullYear()} Poker Banana
        </p>
      </div>
    </footer>
  );
}
