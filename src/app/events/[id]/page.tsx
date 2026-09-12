import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/top/site-header";
import { SiteFooter } from "@/components/top/site-footer";
import { getPublishedTournament, getPublishedTournaments } from "@/lib/actions/tournaments";
import { TournamentCard } from "@/components/top/news-cards";
import { NEWS_FALLBACK_IMAGE, formatTournamentAmount, formatTournamentPeriod, tournamentLocation } from "@/lib/news";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function TournamentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const item = await getPublishedTournament(id);
  if (!item) notFound();

  const others = (await getPublishedTournaments({ limit: 7 }))
    .filter((t) => t.id !== item.id)
    .slice(0, 3);

  const rows: { label: string; value: string }[] = [
    { label: "開催地", value: tournamentLocation(item) },
    ...(item.venueName ? [{ label: "会場", value: item.venueName }] : []),
    { label: "開催期間", value: formatTournamentPeriod(item.startDate, item.endDate) },
    ...(item.mainEventBuyIn ? [{ label: "Main Event 参加費", value: formatTournamentAmount(item.mainEventBuyIn) }] : []),
    ...(item.guaranteeText ? [{ label: "保証賞金", value: formatTournamentAmount(item.guaranteeText) }] : []),
  ];

  return (
    <div className="min-h-screen bg-[color:var(--canvas)] font-sans text-[color:var(--ink-1)]">
      <SiteHeader />
      {/* 本文は読みやすい 3xl のまま、関連大会カードだけ 5xl いっぱいに広げる。 */}
      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-3xl">
        <Link href="/events" className="text-[12px] font-bold text-[color:var(--ink-3)] hover:text-[color:var(--ink)]">
          ← 大会情報一覧へ戻る
        </Link>

        <h1 className="mt-5 text-[26px] font-black leading-snug text-[color:var(--ink)] sm:text-[34px]">{item.name}</h1>

        <div className="relative mt-6 aspect-[16/9] overflow-hidden rounded-[6px]">
          <Image
            src={item.imageUrl || NEWS_FALLBACK_IMAGE}
            alt={item.name}
            fill
            priority
            sizes="(max-width: 768px) 100vw, 768px"
            className="object-cover"
          />
        </div>

        <dl
          className="mt-6 divide-y rounded-[6px] border"
          style={{ borderColor: "rgba(var(--overlay-rgb),0.10)", background: "color-mix(in srgb, var(--surface-2) 70%, transparent)" }}
        >
          {rows.map((row) => (
            <div key={row.label} className="flex gap-4 px-5 py-3.5" style={{ borderColor: "rgba(var(--overlay-rgb),0.08)" }}>
              <dt className="w-[140px] shrink-0 text-[12px] font-bold text-[color:var(--ink-4)]">{row.label}</dt>
              <dd className="min-w-0 flex-1 text-[13px] text-[color:var(--ink-1)]">{row.value}</dd>
            </div>
          ))}
        </dl>

        {item.summary && <p className="mt-6 text-[14px] leading-7 text-[color:var(--ink-2)]">{item.summary}</p>}
        {item.body && (
          <div className="mt-4 whitespace-pre-wrap text-[14px] leading-8 text-[color:var(--ink-1)]">{item.body}</div>
        )}

        {item.detailUrl && (
          <a
            href={item.detailUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-8 flex min-h-12 w-full items-center justify-center whitespace-nowrap rounded-full border px-7 sm:inline-flex sm:w-auto text-[13px] font-black text-[color:var(--ink)] transition-colors hover:bg-[color:rgba(var(--overlay-rgb),0.05)]"
            style={{ borderColor: "rgba(250,204,21,0.45)" }}
          >
            公式サイトを見る ↗
          </a>
        )}

        <p className="mt-6 text-[11px] leading-6 text-[color:var(--ink-4)]">
          掲載内容は閲覧用です。エントリーや座席のお申し込みは各大会の公式案内をご確認ください。
        </p>
        </div>

        {others.length > 0 && (
          <section className="mt-14 border-t pt-10" style={{ borderColor: "rgba(var(--overlay-rgb),0.10)" }}>
            <h2 className="mb-5 text-[16px] font-black text-[color:var(--ink)]">ほかの注目大会</h2>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {others.map((t) => (
                <TournamentCard key={t.id} item={t} />
              ))}
            </div>
          </section>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
