import Link from "next/link";
import Image from "next/image";
import { auth } from "@/lib/auth";
import { SiteHeader } from "@/components/top/site-header";
import { SiteFooter } from "@/components/top/site-footer";
import { EmptyNotice } from "@/components/top/news-cards";
import { getPublishedContent } from "@/lib/actions/content";
import { NEWS_FALLBACK_IMAGE } from "@/lib/news";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata = {
  title: "会員限定特典 | Poker Banana",
};

// 会員限定特典の一覧。
// 一覧は未ログインでも閲覧できる。ログインが要るのは申込のときだけなので、
// 未ログインの場合は申込導線をログイン/会員登録へ向ける。
export default async function BenefitsPage() {
  const session = await auth();
  const isLoggedIn = Boolean(session?.user);

  const items = (await getPublishedContent()).filter((item) => item.kind === "promo");

  return (
    <div className="min-h-screen bg-[color:var(--canvas)] font-sans text-[color:var(--ink-1)]">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <p className="text-[10px] font-black tracking-[0.18em] text-[color:var(--accent-ink)]">MEMBER BENEFITS</p>
        <h1 className="mt-1 text-[26px] font-black text-[color:var(--ink)] sm:text-[32px]">Poker&nbsp;Banana&#8203;会員限定特典</h1>
        <p className="mt-2 max-w-3xl text-[13px] leading-6 text-[color:var(--ink-3)]">
          特典を受けるには、プレイ前に本サイトからのお申込みが必要です。
        </p>

        {!isLoggedIn && (
          <div
            className="mt-6 flex flex-col gap-3 rounded-[6px] border p-4 sm:flex-row sm:items-center sm:justify-between"
            style={{ borderColor: "rgba(250,204,21,0.35)", background: "rgba(250,204,21,0.06)" }}
          >
            <p className="text-[13px] leading-6 text-[color:var(--ink-1)]">
              特典の内容はどなたでもご覧いただけます。お申し込みには会員登録とログインが必要です。
            </p>
            <div className="flex shrink-0 gap-2">
              <Link
                href="/signup"
                className="inline-flex min-h-11 items-center justify-center rounded-full px-5 text-[13px] font-black text-black"
                style={{ background: "var(--accent)" }}
              >
                会員登録
              </Link>
              <Link
                href="/login?next=/benefits"
                className="inline-flex min-h-11 items-center justify-center rounded-full border px-5 text-[13px] font-black text-[color:var(--ink)]"
                style={{ borderColor: "rgba(var(--overlay-rgb),0.18)" }}
              >
                ログイン
              </Link>
            </div>
          </div>
        )}

        <div
          className="mt-6 rounded-[6px] border-2 p-4"
          style={{ borderColor: "rgba(239,68,68,0.6)", background: "rgba(239,68,68,0.08)" }}
          role="note"
        >
          <p className="text-[13px] font-black leading-6 text-[color:var(--tone-danger-ink)]">
            本サイトから事前に申し込まずに店舗で直接プレイした場合、会員限定特典およびポイント付与の対象外となります。
          </p>
        </div>

        <div className="mt-8">
          {items.length === 0 ? (
            <EmptyNotice message="公開中の会員限定特典はまだありません。" />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <article
                  key={item.id}
                  className="flex flex-col overflow-hidden rounded-[6px] border shadow-lg transition-colors hover:border-yellow-400/50"
                  style={{ borderColor: "rgba(var(--overlay-rgb),0.10)", background: "color-mix(in srgb, var(--surface-2) 90%, transparent)" }}
                >
                  <Link href={`/promotions/${item.id}`} className="block">
                    <div className="relative aspect-[16/9] overflow-hidden">
                      <Image
                        src={item.imageUrl || NEWS_FALLBACK_IMAGE}
                        alt={item.title}
                        fill
                        sizes="(max-width: 768px) 100vw, 380px"
                        className="object-cover"
                      />
                    </div>
                  </Link>
                  <div className="flex flex-1 flex-col p-4">
                    <h2 className="text-[15px] font-black leading-snug text-[color:var(--ink)]">
                      <Link href={`/promotions/${item.id}`} className="hover:underline">
                        {item.title}
                      </Link>
                    </h2>
                    {item.summary && (
                      <p className="mt-2 line-clamp-3 text-[12px] leading-6 text-[color:var(--ink-3)]">{item.summary}</p>
                    )}
                    <p className="mt-3 text-[11px] text-[color:var(--ink-4)]">
                      会場：{item.targetAllRooms ? "全店舗" : item.targetRoomNames.join("、") || "会場未設定"}
                    </p>
                    <Link
                      href={isLoggedIn ? `/promotions/${item.id}` : `/signup?next=/promotions/${item.id}`}
                      className="mt-auto pt-3 text-[12px] font-black text-[color:var(--accent-ink)]"
                    >
                      {isLoggedIn ? "特典の詳細を見る →" : "会員登録して申し込む →"}
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
