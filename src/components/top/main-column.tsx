import Link from "next/link";
import Image from "next/image";
import { INK, PINK, YELLOW, CREAM, SOFT_PINK, headingEn } from "@/lib/theme";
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
          <div className="mx-auto max-w-[820px] rounded-[32px] border px-5 pb-6 pt-6" style={{ borderColor: INK, background: `linear-gradient(180deg, ${CREAM} 0%, #fff 100%)` }}>
            <div className="relative overflow-hidden rounded-[28px] px-4 pb-5 pt-4" style={{ background: `linear-gradient(180deg, ${YELLOW} 0%, #fff4a3 100%)`, border: `1px solid ${INK}` }}>
              <span className="absolute -right-2 top-3 block h-[72px] w-[72px] rotate-[8deg]" aria-hidden>
                <span className="ants-bob relative block h-full w-full">
                  <Image src="/monkey/monkey-02.png" alt="" fill unoptimized className="object-contain" />
                </span>
              </span>
              <span className="absolute left-2 top-[22%] block h-[58px] w-[58px] -rotate-[10deg]" aria-hidden>
                <span className="ants-crawl relative block h-full w-full" style={{ animationDuration: "3.8s" }}>
                  <Image src="/monkey/monkey-03.png" alt="" fill unoptimized className="object-contain" />
                </span>
              </span>

              <p className="relative z-10 text-[10px] font-black tracking-[0.22em]" style={{ color: PINK }}>
                1ST STRUCTURE / MOBILE FIRST
              </p>
              <h1 className="relative z-10 mt-3 text-[clamp(52px,18vw,104px)]" style={{ ...headingEn, color: INK }}>
                POKER
                <br />
                BANANA.
              </h1>
              <p className="relative z-10 mt-4 max-w-[24rem] text-[13px] leading-7" style={{ color: INK }}>
                海外ポーカールームでのプレイ時間を、円建てポイントへ。
                下部は画像付き記事を横スクロールで読めるカルーセル構造に組み替えたで。
              </p>

              <div className="relative z-10 mt-5 grid grid-cols-2 gap-3">
                <Link
                  href={promotionHref(heroPromotion)}
                  className="flex h-12 items-center justify-center rounded-full border text-[12px] font-black tracking-[0.12em]"
                  style={{ background: PINK, color: "#fff", borderColor: INK }}
                >
                  START NOW
                </Link>
                <a
                  href="#topics"
                  className="flex h-12 items-center justify-center rounded-full border text-[12px] font-black tracking-[0.12em]"
                  style={{ background: "#fff", color: INK, borderColor: INK }}
                >
                  CONTENTS
                </a>
              </div>

              <div className="relative z-10 mt-6 rounded-[24px] border bg-white/85 p-3" style={{ borderColor: INK }}>
                <div className="flex items-center justify-between gap-3 text-[10px] font-black tracking-[0.16em]" style={{ color: PINK }}>
                  <span>HOME</span>
                  <span style={{ color: INK, opacity: 0.65 }}>SMARTPHONE LP</span>
                </div>
                <div className="mt-3 relative overflow-hidden rounded-[20px] border" style={{ borderColor: INK, background: SOFT_PINK }}>
                  <div className="relative aspect-[16/10]">
                    {heroPromotion?.imageKey ? (
                      <Image src={heroPromotion.imageKey} alt={heroPromotion.title} fill className="object-cover" sizes="100vw" />
                    ) : (
                      <div className="flex h-full items-center justify-center px-6 text-center" style={{ ...headingEn, color: INK, fontSize: 28 }}>
                        PLAYTIME = POINTS
                      </div>
                    )}
                  </div>
                  <span className="absolute bottom-3 left-3 rounded-full px-3 py-1 text-[10px] font-black tracking-[0.16em]" style={{ background: INK, color: YELLOW }}>
                    {heroPromotion ? formatPostDate(heroPromotion.displayStart) : "NOW OPEN"}
                  </span>
                </div>
                <div className="mt-3 flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[16px] font-black leading-6" style={{ color: INK }}>
                      {heroPromotion?.title ?? "プレイ時間を宿泊と食事に変える、新しいリワード導線"}
                    </h2>
                    <p className="mt-2 text-[13px] leading-6" style={{ color: INK, opacity: 0.74 }}>
                      {heroPromotion?.summary ?? "登録、参加、現地利用までを1画面の導線で整理して、申込率を上げる構造に寄せてる。"}
                    </p>
                  </div>
                  <Link
                    href={promotionHref(heroPromotion)}
                    className="shrink-0 rounded-full border px-4 py-2 text-[11px] font-black tracking-[0.14em]"
                    style={{ background: YELLOW, color: INK, borderColor: INK }}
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
          label="TOPICS"
          title="TOPICS."
          body="中央から下は画像つき記事を横スクロールで読ませる構造へ。主役プロモをカルーセル化して一覧しやすくした。"
          accent={PINK}
          background={CREAM}
          monkey="/monkey/monkey-05.png"
          monkeyStyle={{ right: 18, top: 18, width: 84, height: 84, transform: "rotate(8deg)" }}
        >
          {spotlightPromotions.length > 0 ? (
            <SwipeCarousel items={spotlightPromotions} label="TOPICS" accent={PINK} />
          ) : (
            <div className="rounded-[24px] border bg-white p-5" style={{ borderColor: INK }}>
              <p className="text-[15px] font-black" style={{ color: INK }}>現在公開中のプロモーションは準備中やで。</p>
            </div>
          )}
        </FramedSection>

        <FramedSection
          id="campaign"
          label="SNS CAMPAIGN"
          title="CAMPAIGN."
          body="拡散、登録促進、配布企画みたいな軽めの記事群をまとめて横に流せるようにした。"
          accent={PINK}
          background={SOFT_PINK}
          monkey="/monkey/monkey-03.png"
          monkeyStyle={{ right: 18, top: 18, width: 78, height: 78 }}
        >
          {campaignPromotions.length > 0 ? (
            <SwipeCarousel items={campaignPromotions} label="SHARE" accent={PINK} />
          ) : (
            <div className="rounded-[24px] border bg-white p-5" style={{ borderColor: INK }}>
              <p className="text-[15px] font-black" style={{ color: INK }}>SNSキャンペーンは準備中やで。</p>
            </div>
          )}
        </FramedSection>

        <FramedSection
          id="event"
          label="EVENT"
          title="EVENT."
          body="現地店舗や提携先を見せる区画。画像付き記事カードを横に流して、実在感をここで出す。"
          accent={YELLOW}
          background={INK}
          dark
          monkey="/monkey/monkey-04.png"
          monkeyStyle={{ right: 14, top: 22, width: 76, height: 76 }}
        >
          {adPromotions.length > 0 ? (
            <SwipeCarousel items={adPromotions} label="EVENT" accent={YELLOW} dark />
          ) : (
            <div className="rounded-[24px] border p-5" style={{ borderColor: "rgba(255,255,255,0.22)", background: "rgba(255,255,255,0.06)", color: "#fff" }}>
              提携店舗情報は準備中やで。
            </div>
          )}
        </FramedSection>
      </main>

      <footer id="contact" className="px-4 pb-10 pt-5 lg:px-3">
        <div className="mx-auto max-w-[820px] overflow-hidden rounded-[32px] border" style={{ borderColor: INK, background: "#fff" }}>
          <div className="relative border-b px-5 py-6" style={{ borderColor: INK, background: `linear-gradient(180deg, ${SOFT_PINK} 0%, #fff 100%)` }}>
            <span className="absolute right-5 top-3 block h-[82px] w-[82px] rotate-[8deg]" aria-hidden>
              <span className="ants-bob relative block h-full w-full">
                <Image src="/monkey/monkey-05.png" alt="" fill unoptimized className="object-contain" />
              </span>
            </span>
            <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>OFFICIAL SHARE</p>
            <h2 className="mt-2 text-[clamp(32px,10vw,46px)]" style={{ ...headingEn, color: INK }}>
              STAY
              <br />
              CONNECTED.
            </h2>
            <p className="mt-3 max-w-[28rem] text-[13px] leading-7" style={{ color: INK, opacity: 0.78 }}>
              新着プロモ、提携店舗、イベント情報をまとめて追えるように、下部はシェアと公式導線をまとめたで。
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
