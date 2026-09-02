import { SiteHeader } from "@/components/top/site-header";
import { SiteFooter } from "@/components/top/site-footer";
import { ArticleBrowser } from "@/components/top/article-browser";
import { getNewsCategories, getPublishedArticles } from "@/lib/actions/news";
import { ALL_CATEGORY_KEY } from "@/lib/news";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata = {
  title: "特集・海外ポーカーガイド | Poker Banana",
  description: "海外ポーカールームの紹介、大会への参加方法、渡航前の準備、現地での注意点などをまとめています。",
};

export default async function FeaturesPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const { category } = await searchParams;
  const [articles, categories] = await Promise.all([
    getPublishedArticles({ kind: "feature", limit: 120 }),
    getNewsCategories(),
  ]);

  return (
    <div className="min-h-screen bg-[color:var(--canvas)] font-sans text-[color:var(--ink-1)]">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <p className="text-[10px] font-black tracking-[0.18em] text-[color:var(--accent-ink)]">FEATURES &amp; GUIDES</p>
        <h1 className="mt-1 text-[26px] font-black text-[color:var(--ink)] sm:text-[32px]">特集・海外ポーカーガイド</h1>
        <p className="mt-2 max-w-3xl text-[13px] leading-6 text-[color:var(--ink-3)]">
          海外ポーカールームの紹介、海外大会への参加方法、渡航前の準備、現地での注意点、日本人プレイヤーのインタビュー、海外遠征レポートなどをお届けします。
        </p>
        <div className="mt-8">
          <ArticleBrowser
            articles={articles}
            categories={categories}
            initialCategory={category ?? ALL_CATEGORY_KEY}
            emptyMessage="公開中の特集記事はまだありません。"
          />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
