import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/top/site-header";
import { SiteFooter } from "@/components/top/site-footer";
import { ArticleCard } from "@/components/top/news-cards";
import { getPublishedArticle, getPublishedArticles } from "@/lib/actions/news";
import { NEWS_FALLBACK_IMAGE, formatPublishedDate } from "@/lib/news";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function ArticleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const article = await getPublishedArticle(id);
  if (!article) notFound();

  // 同じ種別の他の記事を関連として出す（自分自身は除く）
  const related = (await getPublishedArticles({ kind: article.kind, limit: 7 }))
    .filter((a) => a.id !== article.id)
    .slice(0, 3);

  const backHref = article.kind === "feature" ? "/features" : "/news";
  const backLabel = article.kind === "feature" ? "特集一覧へ戻る" : "ニュース一覧へ戻る";

  return (
    <div className="min-h-screen bg-[color:var(--canvas)] font-sans text-[color:var(--ink-1)]">
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <Link href={backHref} className="text-[12px] font-bold text-[color:var(--ink-3)] hover:text-[color:var(--ink)]">
          ← {backLabel}
        </Link>

        <article className="mt-5">
          <div className="flex flex-wrap items-center gap-2">
            {article.categoryLabel && (
              <span
                className="rounded-full px-3 py-1 text-[11px] font-black"
                style={{ background: "rgba(250,204,21,0.14)", color: "var(--accent-ink)" }}
              >
                {article.categoryLabel}
              </span>
            )}
            <time className="text-[12px] font-bold text-[color:var(--ink-4)]" dateTime={article.publishedAt}>
              {formatPublishedDate(article.publishedAt)}
            </time>
          </div>

          <h1 className="mt-3 text-[26px] font-black leading-snug text-[color:var(--ink)] sm:text-[34px]">
            {article.title}
          </h1>

          {article.summary && (
            <p className="mt-4 text-[14px] leading-7 text-[color:var(--ink-2)]">{article.summary}</p>
          )}

          <div className="relative mt-6 aspect-[16/9] overflow-hidden rounded-[6px]">
            <Image
              src={article.imageUrl || NEWS_FALLBACK_IMAGE}
              alt={article.title}
              fill
              priority
              sizes="(max-width: 768px) 100vw, 768px"
              className="object-cover"
            />
          </div>

          {article.body && (
            <div className="mt-8 whitespace-pre-wrap text-[14px] leading-8 text-[color:var(--ink-1)]">
              {article.body}
            </div>
          )}
        </article>

        {related.length > 0 && (
          <section className="mt-14 border-t pt-10" style={{ borderColor: "rgba(var(--overlay-rgb),0.10)" }}>
            <h2 className="mb-5 text-[16px] font-black text-[color:var(--ink)]">関連記事</h2>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((item) => (
                <ArticleCard key={item.id} article={item} />
              ))}
            </div>
          </section>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
