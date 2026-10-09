import { SiteHeader } from "@/components/top/site-header";
import { SiteFooter } from "@/components/top/site-footer";
import { OFFICIAL_LINE_URL } from "@/lib/line";
import { TERMS_EFFECTIVE_DATE, TERMS_TITLE, parseTerms } from "@/lib/terms/banana-point";

export const metadata = { title: `${TERMS_TITLE} | Poker Banana` };

export default function BananaPointTermsPage() {
  const blocks = parseTerms();
  const articles = blocks.filter((block) => block.type === "heading");

  return (
    <div className="min-h-screen bg-[color:var(--canvas)] font-sans text-[color:var(--ink-1)]">
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <p className="text-[11px] font-black tracking-[0.18em] text-[color:var(--accent-ink)]">TERMS</p>
        <h1 className="mt-2 text-[22px] font-black leading-snug text-[color:var(--ink)] [text-wrap:balance] sm:text-[30px]">
          {TERMS_TITLE}
        </h1>
        <p className="mt-3 text-[13px] text-[color:var(--ink-3)]">制定・施行日：{TERMS_EFFECTIVE_DATE}</p>

        <nav
          aria-label="条文の目次"
          className="mt-8 rounded-[8px] border p-4 sm:p-5"
          style={{ borderColor: "rgba(var(--overlay-rgb),0.12)" }}
        >
          <p className="mb-3 text-[12px] font-black text-[color:var(--ink-2)]">目次</p>
          <ol className="grid gap-x-6 gap-y-1.5 text-[13px] sm:grid-cols-2">
            {articles.map((article) => (
              <li key={article.id} className="min-w-0">
                <a href={`#${article.id}`} className="text-[color:var(--ink-2)] underline-offset-2 hover:underline">
                  {article.text}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div data-i18n-content className="mt-10 space-y-5 text-[14px] leading-[1.9] text-[color:var(--ink-1)] sm:text-[15px]">
          {blocks.map((block, index) => {
            if (block.type === "heading") {
              return (
                <h2
                  key={index}
                  id={block.id}
                  className="scroll-mt-24 border-t pt-8 text-[17px] font-black leading-snug text-[color:var(--ink)] first:border-t-0 first:pt-0 sm:text-[19px]"
                  style={{ borderColor: "rgba(var(--overlay-rgb),0.1)" }}
                >
                  {block.text}
                </h2>
              );
            }
            if (block.type === "paragraph") return <p key={index}>{block.text}</p>;
            return (
              <ol key={index} className="space-y-3">
                {block.items.map((item) => (
                  <li key={item.number} className="flex gap-3">
                    <span className="w-6 shrink-0 text-right font-bold tabular-nums text-[color:var(--ink-3)]">{item.number}.</span>
                    <div className="min-w-0">
                      <p>{item.text}</p>
                      {item.bullets.length > 0 && (
                        <ul className="mt-2 space-y-1">
                          {item.bullets.map((bullet) => (
                            <li key={bullet} className="flex gap-2">
                              <span aria-hidden="true" className="mt-[0.8em] h-[5px] w-[5px] shrink-0 rounded-full bg-[color:var(--accent)]" />
                              <span className="min-w-0">{bullet}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            );
          })}
        </div>

        <div className="mt-12 border-t pt-6 text-[13px] leading-7 text-[color:var(--ink-3)]" style={{ borderColor: "rgba(var(--overlay-rgb),0.1)" }}>
          <p className="font-bold text-[color:var(--ink-2)]">Poker Banana運営事務局</p>
          <p>
            お問い合わせ：
            <a href={OFFICIAL_LINE_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
              Poker Banana公式LINE
            </a>
          </p>
          <p>制定・施行日：{TERMS_EFFECTIVE_DATE}</p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
