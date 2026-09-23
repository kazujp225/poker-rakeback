import { NewsLanding } from "@/components/top/news-landing";
import { getNewsCategories, getPublishedArticles } from "@/lib/actions/news";
import { getPublishedTournaments } from "@/lib/actions/tournaments";
import { FEATURED_NEWS_KEY } from "@/lib/news";

// 管理画面で公開した内容を即時反映する
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function TopPage() {
  const [news, features, tournaments, categories] = await Promise.all([
    getPublishedArticles({ kind: "news", limit: 30 }),
    getPublishedArticles({ kind: "feature", limit: 12 }),
    getPublishedTournaments({ limit: 12 }),
    getNewsCategories(),
  ]);

  // 注目ニュース: 無ければ最新ニュース1件を使う。残りを横の最新記事リストに回す。
  // 注目ニュースにチェックした記事（ニュース・特集どちらも）から公開日が新しいもの。
  // 記事は種別ごとの一覧（海外ポーカーニュース / 特集）にも載ったままにする。
  const pinned = [...news, ...features]
    .filter((a) => a.placement === FEATURED_NEWS_KEY)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0];
  const featured = pinned ?? news[0] ?? null;
  const rest = news.filter((a) => a.id !== featured?.id);

  return (
    <NewsLanding
      featured={featured}
      latestSide={rest.slice(0, 3)}
      news={news}
      features={features}
      tournaments={tournaments}
      categories={categories}
    />
  );
}
