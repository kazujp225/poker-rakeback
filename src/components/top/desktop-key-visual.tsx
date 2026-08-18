import Link from "next/link";
import Image from "next/image";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER } from "@/lib/theme";
import { formatJstDate } from "@/lib/mock-store/selectors";
import type { Promotion } from "@/lib/mock-store/types";

function formatPostDate(iso: string | undefined): string {
  if (!iso) return "";
  return formatJstDate(iso).replace(/\//g, ".");
}

function promotionHref(promotion?: Promotion) {
  return promotion ? `/promotions/${promotion.id}` : "/signup";
}

export function DesktopKeyVisual({
  heroPromotion,
  adItems,
}: {
  heroPromotion?: Promotion;
  adItems: Promotion[];
}) {
  const visibleAds = adItems.slice(0, 2);

  return (
    <div className="sticky top-0 h-dvh p-6">
      <div className="flex h-full flex-col gap-5 overflow-y-auto rounded-[9px] pr-1">
          <div className="shrink-0 rounded-[7px] border bg-transparent p-5" style={{ borderColor: BORDER }}>
            <div className="text-[10px] font-black tracking-[0.2em]" style={{ color: PINK }}>
              KEY VISUAL
            </div>
            <h2 className="mt-2 text-[36px]" style={{ ...headingEn, color: INK }}>
              PLAY
              <br />
              EARN
            </h2>
            <p className="mt-3 text-[13px] leading-6" style={{ color: INK, opacity: 0.74 }}>
              {heroPromotion?.title ?? "スマホ導線を中央に閉じ込めて、PCでは左右で世界観とナビを支える見せ方。"}
            </p>
          </div>

          <div className="flex shrink-0 flex-col gap-3">
            <div className="flex min-h-14 items-center gap-3 rounded-[4px] border bg-transparent px-4 py-2.5" style={{ borderColor: BORDER }}>
              <div>
                <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>AD SPACE</div>
                <div className="mt-0.5 text-[13px] font-black" style={{ color: INK }}>スポンサー広告枠</div>
              </div>
            </div>

            {visibleAds.map((ad) => (
              <Link
                key={ad.id}
                href={promotionHref(ad)}
                className="flex min-h-[112px] overflow-hidden rounded-[4px] border bg-transparent transition-colors hover:bg-white/[0.03] focus:outline-none focus:ring-2 focus:ring-[#E8192C]"
                style={{ borderColor: BORDER }}
              >
                <div className="relative w-[38%] shrink-0">
                  {ad.imageKey ? (
                    <Image src={ad.imageKey} alt={ad.title} fill className="object-cover opacity-90" sizes="300px" />
                  ) : (
                    <div className="flex h-full items-center justify-center" style={{ ...headingEn, color: INK, fontSize: 20 }}>AD</div>
                  )}
                </div>
                <div className="min-w-0 flex-1 px-3 py-3">
                  <div className="text-[9px] font-black tracking-[0.14em]" style={{ color: PINK }}>
                    {formatPostDate(ad.displayStart)}
                  </div>
                  <div className="mt-1 text-[13px] font-black leading-5 line-clamp-2" style={{ color: INK }}>
                    {ad.title}
                  </div>
                  <div className="mt-1 text-[11px] leading-4 line-clamp-2" style={{ color: INK, opacity: 0.65 }}>
                    {ad.summary ?? ""}
                  </div>
                </div>
              </Link>
            ))}

            {visibleAds.length === 0 && (
              <div className="rounded-[4px] border bg-transparent px-4 py-6 text-center" style={{ borderColor: BORDER }}>
                <div className="text-[13px] font-black" style={{ color: INK, opacity: 0.5 }}>広告枠</div>
              </div>
            )}
          </div>
      </div>
    </div>
  );
}
