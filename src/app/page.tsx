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

  // 注目ニュース: 管理画面で表示枠「注目ニュース」に割り当てた記事を優先し、
  // 無ければ最新1件を使う。残りを横の最新記事リストに回す。
  // 注目枠はニュースのみ。注目ニュース枠でも種別が特集なら特集欄にだけ出す。
  const pinned = news.find((a) => a.placement === FEATURED_NEWS_KEY);
  const featured = pinned ?? news[0] ?? null;
  const rest = news.filter((a) => a.id !== featured?.id);

  return (
    <NewsLanding
      featured={featured}
      latestSide={rest.slice(0, 3)}
      // 注目枠に固定した記事は「海外ポーカー最新ニュース」の一覧に重複させない
      news={pinned ? news.filter((a) => a.id !== pinned.id) : news}
      features={features}
      tournaments={tournaments}
      categories={categories}
    />
  );
}
