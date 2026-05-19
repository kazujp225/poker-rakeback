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
    <div className="sticky top-0 flex min-h-screen items-stretch">
      <div className="relative flex-1 overflow-hidden">
        <div className="absolute inset-x-8 bottom-8 top-8 overflow-hidden rounded-[9px]">

          <div className="absolute inset-x-8 bottom-40 z-20 rounded-[7px] border bg-transparent p-5" style={{ borderColor: BORDER }}>
            <div className="text-[10px] font-black tracking-[0.2em]" style={{ color: PINK }}>
              KEY VISUAL
            </div>
            <h2 className="mt-2 text-[40px]" style={{ ...headingEn, color: INK }}>
              PLAY.
              <br />
              EARN.
            </h2>
            <p className="mt-2 text-[13px] leading-7" style={{ color: INK, opacity: 0.74 }}>
              {heroPromotion?.title ?? "スマホ導線を中央に閉じ込めて、PCでは左右で世界観とナビを支える見せ方。"}
            </p>
          </div>

          <div className="absolute inset-x-8 bottom-8 z-20 flex flex-col gap-3">
            <div className="flex items-center gap-3 rounded-[4px] border bg-transparent px-4 py-2.5" style={{ borderColor: BORDER }}>
              <div>
                <div className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>AD SPACE</div>
                <div className="mt-0.5 text-[13px] font-black" style={{ color: INK }}>スポンサー広告枠</div>
              </div>
            </div>

            {visibleAds.map((ad) => (
              <Link
                key={ad.id}
                href={ad.linkUrl ?? promotionHref(ad)}
                className="block overflow-hidden rounded-[4px] border bg-transparent transition-shadow hover:shadow-md"
                style={{ borderColor: BORDER }}
              >
                <div className="relative aspect-[5/3]">
                  {ad.imageKey ? (
                    <Image src={ad.imageKey} alt={ad.title} fill className="object-cover opacity-90" sizes="300px" />
                  ) : (
                    <div className="flex h-full items-center justify-center" style={{ ...headingEn, color: INK, fontSize: 20 }}>AD</div>
                  )}
                </div>
                <div className="px-3 py-2.5">
                  <div className="text-[9px] font-black tracking-[0.14em]" style={{ color: PINK }}>
                    {formatPostDate(ad.displayStart)}
                  </div>
                  <div className="mt-1 text-[13px] font-black leading-5 line-clamp-1" style={{ color: INK }}>
                    {ad.title}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-4 line-clamp-1" style={{ color: INK, opacity: 0.65 }}>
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
    </div>
  );
}
