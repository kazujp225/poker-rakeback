import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/top/site-header";
import { SiteFooter } from "@/components/top/site-footer";
import { getPublishedTournament, getPublishedTournaments } from "@/lib/actions/tournaments";
import { TournamentCard } from "@/components/top/news-cards";
import { NEWS_FALLBACK_IMAGE, formatTournamentPeriod, tournamentLocation } from "@/lib/news";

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
    ...(item.mainEventBuyIn ? [{ label: "Main Event 参加費", value: item.mainEventBuyIn }] : []),
    ...(item.guaranteeText ? [{ label: "保証賞金", value: item.guaranteeText }] : []),
  ];

  return (
    <div className="min-h-screen bg-[#0B0E11] font-sans text-[#E5E7EB]">
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <Link href="/events" className="text-[12px] font-bold text-gray-400 hover:text-white">
          ← 大会情報一覧へ戻る
        </Link>

        <h1 className="mt-5 text-[26px] font-black leading-snug text-white sm:text-[34px]">{item.name}</h1>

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
          style={{ borderColor: "rgba(255,255,255,0.10)", background: "rgba(20,23,28,0.7)" }}
        >
          {rows.map((row) => (
            <div key={row.label} className="flex gap-4 px-5 py-3.5" style={{ borderColor: "rgba(255,255,255,0.08)" }}>
              <dt className="w-[140px] shrink-0 text-[12px] font-bold text-gray-500">{row.label}</dt>
              <dd className="min-w-0 flex-1 text-[13px] text-gray-200">{row.value}</dd>
            </div>
          ))}
        </dl>

        {item.summary && <p className="mt-6 text-[14px] leading-7 text-gray-300">{item.summary}</p>}
        {item.body && (
          <div className="mt-4 whitespace-pre-wrap text-[14px] leading-8 text-gray-200">{item.body}</div>
        )}

        {item.detailUrl && (
          <a
            href={item.detailUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-8 inline-flex min-h-12 items-center justify-center rounded-full border px-7 text-[13px] font-black text-white transition-colors hover:bg-white/5"
            style={{ borderColor: "rgba(250,204,21,0.45)" }}
          >
            公式サイトを見る ↗
          </a>
        )}

        <p className="mt-6 text-[11px] leading-6 text-gray-500">
          掲載内容は閲覧用です。エントリーや座席のお申し込みは各大会の公式案内をご確認ください。
        </p>

        {others.length > 0 && (
          <section className="mt-14 border-t pt-10" style={{ borderColor: "rgba(255,255,255,0.10)" }}>
            <h2 className="mb-5 text-[16px] font-black text-white">ほかの注目大会</h2>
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
