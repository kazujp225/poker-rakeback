import { SiteHeader } from "@/components/top/site-header";
import { SiteFooter } from "@/components/top/site-footer";
import { ArticleBrowser } from "@/components/top/article-browser";
import { getNewsCategories, getPublishedArticles } from "@/lib/actions/news";
import { ALL_CATEGORY_KEY } from "@/lib/news";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata = {
  title: "海外ポーカー最新ニュース | Poker Banana",
  description: "アジアを中心とした海外ポーカーの最新ニュースをお届けします。",
};

export default async function NewsListPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const { category } = await searchParams;
  const [articles, categories] = await Promise.all([
    getPublishedArticles({ kind: "news", limit: 120 }),
    getNewsCategories(),
  ]);

  return (
    <div className="min-h-screen bg-[color:var(--canvas)] font-sans text-[color:var(--ink-1)]">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <p className="text-[10px] font-black tracking-[0.18em] text-[color:var(--accent-ink)]">LATEST NEWS</p>
        <h1 className="mt-1 text-[26px] font-black text-[color:var(--ink)] sm:text-[32px]">海外ポーカー最新ニュース</h1>
        <p className="mt-2 max-w-3xl text-[13px] leading-6 text-[color:var(--ink-3)]">
          アジアを中心とした海外ポーカーの最新ニュース、大会結果、日本人プレイヤーの活躍をお届けします。
        </p>
        <div className="mt-8">
          <ArticleBrowser
            articles={articles}
            categories={categories}
            initialCategory={category ?? ALL_CATEGORY_KEY}
            emptyMessage="公開中のニュースはまだありません。"
          />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
