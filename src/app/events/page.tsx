import { SiteHeader } from "@/components/top/site-header";
import { SiteFooter } from "@/components/top/site-footer";
import { EmptyNotice, TournamentCard } from "@/components/top/news-cards";
import { getPublishedTournaments } from "@/lib/actions/tournaments";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata = {
  title: "注目の海外大会 | Poker Banana",
  description: "アジアを中心に、これから開催される注目のポーカートーナメントをご紹介します。",
};

export default async function EventsPage() {
  const tournaments = await getPublishedTournaments({ limit: 120 });

  return (
    <div className="min-h-screen bg-[color:var(--canvas)] font-sans text-[color:var(--ink-1)]">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <p className="text-[10px] font-black tracking-[0.18em] text-[color:var(--accent-ink)]">UPCOMING EVENTS</p>
        <h1 className="mt-1 text-[26px] font-black text-[color:var(--ink)] sm:text-[32px]">注目の海外大会</h1>
        <p className="mt-2 max-w-3xl text-[13px] leading-6 text-[color:var(--ink-3)]">
          アジアを中心に、これから開催される注目のポーカートーナメントをご紹介します。
          掲載内容は閲覧用です。エントリーや座席のお申し込みは各大会の公式案内をご確認ください。
        </p>
        <div className="mt-8">
          {tournaments.length === 0 ? (
            <EmptyNotice message="公開中の大会情報はまだありません。" />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {tournaments.map((item) => (
                <TournamentCard key={item.id} item={item} />
              ))}
            </div>
          )}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
