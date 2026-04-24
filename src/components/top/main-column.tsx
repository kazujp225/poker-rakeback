import Link from "next/link";
import Image from "next/image";
import { DARK, INK, PINK, YELLOW, CREAM, SOFT_PINK, headingEn, BORDER } from "@/lib/theme";
import { formatJstDate } from "@/lib/mock-store/selectors";
import type { Promotion } from "@/lib/mock-store/types";
import { FramedSection } from "./framed-section";
import { SwipeCarousel } from "./carousel";
import { MobileAdBanner } from "./mobile-ad-banner";

function formatPostDate(iso: string | undefined): string {
  if (!iso) return "";
  return formatJstDate(iso).replace(/\//g, ".");
}

function promotionHref(promotion?: Promotion) {
  return promotion ? `/promotions/${promotion.id}` : "/signup";
}

export function MainColumn({
  heroPromotion,
  spotlightPromotions,
  campaignPromotions,
  adPromotions,
}: {
  heroPromotion?: Promotion;
  spotlightPromotions: Promotion[];
  campaignPromotions: Promotion[];
  adPromotions: Promotion[];
}) {
  return (
    <>
      <main>
        <section className="relative overflow-hidden px-4 pb-6 pt-5 lg:px-3 lg:pb-5 lg:pt-6">
          <div className="mx-auto max-w-[820px] rounded-[8px] border px-5 pb-6 pt-6" style={{ borderColor: BORDER, background: `linear-gradient(180deg, ${CREAM} 0%, #1A1D24 100%)` }}>
            <div className="relative overflow-hidden rounded-[7px] px-4 pb-5 pt-4" style={{ background: `linear-gradient(180deg, ${YELLOW} 0%, #22262E 100%)`, border: `1px solid ${BORDER}` }}>
              <h1 className="relative z-10 text-[clamp(52px,18vw,104px)]" style={{ ...headingEn, color: INK }}>
                POKER
                <br />
                BANANA.
              </h1>
              <p className="relative z-10 mt-4 max-w-[24rem] text-[13px] leading-7" style={{ color: INK }}>
                海外ポーカールームでのプレイ時間を、円建てポイントへ。
                画像付き記事を横スクロールで閲覧できるカルーセル構成でお届けします。
              </p>

              <div className="relative z-10 mt-5 grid grid-cols-2 gap-3">
                <Link
                  href="/signup"
                  className="flex h-12 items-center justify-center rounded-full border text-[12px] font-black tracking-[0.12em]"
                  style={{ background: PINK, color: "#fff", borderColor: BORDER }}
                >
                  SIGN UP / 新規登録
                </Link>
                <Link
                  href="/login"
                  className="flex h-12 items-center justify-center rounded-full border text-[12px] font-black tracking-[0.12em]"
                  style={{ background: "transparent", color: INK, borderColor: BORDER }}
                >
                  LOGIN / ログイン
                </Link>
              </div>

              <div className="relative z-10 mt-6 rounded-[6px] border bg-transparent p-3" style={{ borderColor: BORDER }}>
                <div className="flex items-center justify-between gap-3 text-[10px] font-black tracking-[0.16em]" style={{ color: PINK }}>
                  <span>HOME</span>
                  <span style={{ color: INK, opacity: 0.65 }}>SMARTPHONE LP</span>
                </div>
                <div className="mt-3 relative overflow-hidden rounded-[5px] border" style={{ borderColor: BORDER, background: SOFT_PINK }}>
                  <div className="relative aspect-[16/10]">
                    {heroPromotion?.imageKey ? (
                      <Image src={heroPromotion.imageKey} alt={heroPromotion.title} fill className="object-cover" sizes="100vw" />
                    ) : (
                      <div className="flex h-full items-center justify-center px-6 text-center" style={{ ...headingEn, color: INK, fontSize: 28 }}>
                        PLAYTIME = POINTS
                      </div>
                    )}
                  </div>
                  <span className="absolute bottom-3 left-3 rounded-full px-3 py-1 text-[10px] font-black tracking-[0.16em]" style={{ background: DARK, color: YELLOW }}>
                    {heroPromotion ? formatPostDate(heroPromotion.displayStart) : "NOW OPEN"}
                  </span>
                </div>
                <div className="mt-3 flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[16px] font-black leading-6" style={{ color: INK }}>
                      {heroPromotion?.title ?? "プレイ時間を宿泊と食事に変える、新しいリワード導線"}
                    </h2>
                    <p className="mt-2 text-[13px] leading-6" style={{ color: INK, opacity: 0.74 }}>
                      {heroPromotion?.summary ?? "登録から現地利用までをワンストップでご案内いたします。"}
                    </p>
                  </div>
                  <Link
                    href={promotionHref(heroPromotion)}
                    className="shrink-0 rounded-full border px-4 py-2 text-[11px] font-black tracking-[0.14em]"
                    style={{ background: YELLOW, color: INK, borderColor: BORDER }}
                  >
                    OPEN
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Mobile Ad Banner (desktop has DesktopKeyVisual instead) */}
        <div className="lg:hidden">
          <MobileAdBanner ads={adPromotions} />
        </div>

        <FramedSection
          id="topics"
          title="TOPICS."
          body="注目のプロモーションをカルーセル形式でご紹介しています。横スクロールでご覧ください。"
          background={CREAM}
        >
          {spotlightPromotions.length > 0 ? (
            <SwipeCarousel items={spotlightPromotions} label="TOPICS" accent={PINK} />
          ) : (
            <div className="rounded-[6px] border bg-transparent p-5" style={{ borderColor: BORDER }}>
              <p className="text-[15px] font-black" style={{ color: INK }}>現在公開中のプロモーションはございません。</p>
            </div>
          )}
        </FramedSection>

        <FramedSection
          id="campaign"
          title="CAMPAIGN."
          body="SNSキャンペーンや登録促進企画をまとめてご紹介しています。"
          background={SOFT_PINK}
        >
          {campaignPromotions.length > 0 ? (
            <SwipeCarousel items={campaignPromotions} label="SHARE" accent={PINK} />
          ) : (
            <div className="rounded-[6px] border bg-transparent p-5" style={{ borderColor: BORDER }}>
              <p className="text-[15px] font-black" style={{ color: INK }}>SNSキャンペーンは現在準備中です。</p>
            </div>
          )}
        </FramedSection>

        <FramedSection
          id="event"
          title="EVENT."
          body="提携店舗やイベント情報をご紹介しています。"
          background={SOFT_PINK}
          dark
        >
          {adPromotions.length > 0 ? (
            <SwipeCarousel items={adPromotions} label="EVENT" accent={YELLOW} dark />
          ) : (
            <div className="rounded-[6px] border p-5" style={{ borderColor: "rgba(255,255,255,0.03)", background: "rgba(255,255,255,0.03)", color: "#fff" }}>
              提携店舗情報は現在準備中です。
            </div>
          )}
        </FramedSection>
      </main>

      <footer id="contact" className="px-4 pb-10 pt-5 lg:px-3">
        <div className="mx-auto max-w-[820px] overflow-hidden rounded-[8px] border" style={{ borderColor: BORDER, background: "transparent" }}>
          <div className="relative border-b px-5 py-6" style={{ borderColor: BORDER, background: `linear-gradient(180deg, ${SOFT_PINK} 0%, #1A1D24 100%)` }}>
            <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>OFFICIAL SHARE</p>
            <h2 className="mt-2 text-[clamp(32px,10vw,46px)]" style={{ ...headingEn, color: INK }}>
              STAY
              <br />
              CONNECTED.
            </h2>
            <p className="mt-3 max-w-[28rem] text-[13px] leading-7" style={{ color: INK, opacity: 0.78 }}>
              新着プロモ、提携店舗、イベント情報をまとめてお届けしています。
            </p>
          </div>

          <div className="grid gap-8 px-5 py-6">
            <div>
              <div style={{ ...headingEn, color: INK, fontSize: 40 }}>banana.</div>
              <p className="mt-2 text-[12px] leading-6" style={{ color: INK, opacity: 0.72 }}>
                海外ポーカールームのプレイ時間を、宿泊や食事券へ変えるモバイル特化リワードLP。
              </p>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>NAVIGATION</p>
                <ul className="mt-3 grid gap-2 text-[13px] font-bold">
                  <li><a href="#top" className="ants-uline inline-block">ホーム</a></li>
                  <li><a href="#topics" className="ants-uline inline-block">トピックス</a></li>
                  <li><a href="#campaign" className="ants-uline inline-block">SNSキャンペーン</a></li>
                  <li><a href="#event" className="ants-uline inline-block">イベント</a></li>
                </ul>
              </div>

              <div>
                <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>OFFICIAL</p>
                <ul className="mt-3 grid gap-2 text-[13px] font-bold">
                  <li><Link href="/signup" className="ants-uline inline-block">新規登録</Link></li>
                  <li><Link href="/login" className="ants-uline inline-block">ログイン</Link></li>
                  <li><Link href="/player/home" className="ants-uline inline-block">Player Home</Link></li>
                  <li><Link href="/shop/dashboard" className="ants-uline inline-block">Shop Dashboard</Link></li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
