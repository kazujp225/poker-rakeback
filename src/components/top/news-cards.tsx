import Link from "next/link";
import Image from "next/image";
import { publicImageUrl } from "@/lib/storage/public-image-url";
import {
  NEWS_FALLBACK_IMAGE,
  formatPublishedDate,
  formatTournamentAmount,
  formatTournamentPeriod,
  tournamentLocation,
  type NewsArticle,
  type TournamentItem,
} from "@/lib/news";

// 記事・大会のカード。トップページと一覧ページで共有する。

const YELLOW = "var(--accent)";
const BORDER = "rgba(var(--overlay-rgb),0.10)";
const SURFACE = "color-mix(in srgb, var(--surface-2) 90%, transparent)";

function CategoryTag({ label }: { label: string | null }) {
  if (!label) return null;
  return (
    <span
      className="inline-block rounded-full px-2.5 py-1 text-[10px] font-black"
      style={{ background: "rgba(250,204,21,0.14)", color: "var(--accent-ink)" }}
    >
      {label}
    </span>
  );
}

/** 注目記事（大きく1件） */
export function FeaturedArticleCard({ article }: { article: NewsArticle }) {
  return (
    <article
      className="overflow-hidden rounded-[6px] border shadow-xl"
      style={{ borderColor: BORDER, background: SURFACE }}
    >
      <Link href={`/news/${article.id}`} className="block">
        <div className="relative aspect-[16/9] max-h-[360px] overflow-hidden">
          <Image
            src={publicImageUrl(article.imageUrl || NEWS_FALLBACK_IMAGE, 960)}
            alt={article.title}
            fill
            sizes="(max-width: 1024px) 100vw, 640px"
            className="object-cover"
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
        </div>
      </Link>
      <div className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <CategoryTag label={article.categoryLabel} />
          <span className="text-[11px] font-bold text-[color:var(--ink-4)]">
            {formatPublishedDate(article.publishedAt)}
          </span>
        </div>
        <h3 className="mt-3 text-[20px] font-black leading-snug text-[color:var(--ink)] sm:text-[24px]">
          <Link href={`/news/${article.id}`} className="hover:underline">
            {article.title}
          </Link>
        </h3>
        {article.summary && (
          <p className="mt-2 line-clamp-3 text-[13px] leading-6 text-[color:var(--ink-3)]">{article.summary}</p>
        )}
        <Link
          href={`/news/${article.id}`}
          className="mt-4 inline-flex min-h-11 items-center rounded-full px-5 text-[13px] font-black text-black transition-transform hover:-translate-y-0.5"
          style={{ background: YELLOW }}
        >
          記事を読む
        </Link>
      </div>
    </article>
  );
}

/** 最新記事（横並びの小さいカード） */
export function CompactArticleRow({ article }: { article: NewsArticle }) {
  return (
    <article className="rounded-[6px] border transition-colors hover:border-yellow-400/50" style={{ borderColor: BORDER, background: SURFACE }}>
      <Link href={`/news/${article.id}`} className="flex items-center gap-3 p-3">
        <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-[4px]">
          <Image
            src={publicImageUrl(article.imageUrl || NEWS_FALLBACK_IMAGE, 160)}
            alt={article.title}
            fill
            sizes="96px"
            className="object-cover"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <CategoryTag label={article.categoryLabel} />
            <span className="text-[10px] font-bold text-[color:var(--ink-4)]">
              {formatPublishedDate(article.publishedAt)}
            </span>
          </div>
          <h3 className="mt-1.5 line-clamp-2 text-[13px] font-black leading-snug text-[color:var(--ink)]">
            {article.title}
          </h3>
        </div>
      </Link>
    </article>
  );
}

/** 一覧・グリッド用の記事カード */
export function ArticleCard({ article }: { article: NewsArticle }) {
  return (
    <article
      className="flex flex-col overflow-hidden rounded-[6px] border shadow-lg transition-colors hover:border-yellow-400/50"
      style={{ borderColor: BORDER, background: SURFACE }}
    >
      <Link href={`/news/${article.id}`} className="block">
        <div className="relative aspect-[16/9] overflow-hidden">
          <Image
            src={publicImageUrl(article.imageUrl || NEWS_FALLBACK_IMAGE, 960)}
            alt={article.title}
            fill
            sizes="(max-width: 768px) 100vw, 380px"
            className="object-cover"
          />
        </div>
      </Link>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex flex-wrap items-center gap-2">
          <CategoryTag label={article.categoryLabel} />
          <span className="text-[11px] font-bold text-[color:var(--ink-4)]">
            {formatPublishedDate(article.publishedAt)}
          </span>
        </div>
        <h3 className="mt-2 line-clamp-2 text-[15px] font-black leading-snug text-[color:var(--ink)]">
          <Link href={`/news/${article.id}`} className="hover:underline">
            {article.title}
          </Link>
        </h3>
        {article.summary && (
          <p className="mt-2 line-clamp-2 text-[12px] leading-6 text-[color:var(--ink-3)]">{article.summary}</p>
        )}
        <Link
          href={`/news/${article.id}`}
          className="mt-auto pt-3 text-[12px] font-black"
          style={{ color: "var(--accent-ink)" }}
        >
          続きを読む
        </Link>
      </div>
    </article>
  );
}

/** 大会カード。閲覧用のため「予約」等の導線は持たない。 */
export function TournamentCard({ item }: { item: TournamentItem }) {
  const rows: { label: string; value: string }[] = [
    { label: "開催地", value: tournamentLocation(item) },
    ...(item.venueName ? [{ label: "会場", value: item.venueName }] : []),
    { label: "開催期間", value: formatTournamentPeriod(item.startDate, item.endDate) },
    ...(item.mainEventBuyIn ? [{ label: "Main Event", value: formatTournamentAmount(item.mainEventBuyIn) }] : []),
    ...(item.guaranteeText ? [{ label: "保証賞金", value: formatTournamentAmount(item.guaranteeText) }] : []),
  ];

  return (
    <article
      className="flex flex-col overflow-hidden rounded-[6px] border shadow-lg transition-colors hover:border-yellow-400/50"
      style={{ borderColor: BORDER, background: SURFACE }}
    >
      <div className="relative aspect-[16/9] overflow-hidden">
        <Image
          src={publicImageUrl(item.imageUrl || NEWS_FALLBACK_IMAGE, 960)}
          alt={item.name}
          fill
          sizes="(max-width: 768px) 100vw, 380px"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
        <h3 className="absolute bottom-3 left-4 right-4 text-[16px] font-black leading-snug text-white">
          {item.name}
        </h3>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <dl className="space-y-1.5">
          {rows.map((row) => (
            <div key={row.label} className="flex gap-3 text-[12px]">
              <dt className="min-w-[80px] shrink-0 whitespace-nowrap font-bold text-[color:var(--ink-4)]">{row.label}</dt>
              <dd className="min-w-0 flex-1 text-[color:var(--ink-1)]">{row.value}</dd>
            </div>
          ))}
        </dl>
        {item.summary && (
          <p className="mt-3 mb-4 line-clamp-2 text-[12px] leading-6 text-[color:var(--ink-3)]">{item.summary}</p>
        )}
        {/* 概要の行数が違ってもボタンの高さが揃うよう、mt-auto で下端に寄せる。
            インラインの marginTop を書くと mt-auto が上書きされるので指定しない。 */}
        <Link
          href={`/events/${item.id}`}
          className="mt-auto inline-flex min-h-11 items-center justify-center rounded-full border px-5 text-[13px] font-black text-[color:var(--ink)] transition-colors hover:bg-[color:rgba(var(--overlay-rgb),0.05)]"
          style={{ borderColor: "rgba(250,204,21,0.45)" }}
        >
          大会情報を見る
        </Link>
      </div>
    </article>
  );
}

/** 記事も大会も無いときの表示 */
export function EmptyNotice({ message }: { message: string }) {
  return (
    <div
      className="rounded-[6px] border border-dashed px-6 py-12 text-center"
      style={{ borderColor: "rgba(var(--overlay-rgb),0.16)" }}
    >
      <p className="text-[13px] font-bold text-[color:var(--ink-4)]">{message}</p>
    </div>
  );
}
