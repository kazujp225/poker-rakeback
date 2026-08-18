import Link from "next/link";
import Image from "next/image";
import { INK, PINK, SURFACE_MUTED, headingEn, BORDER } from "@/lib/theme";
import type { Promotion } from "@/lib/mock-store/types";

export function InlineAdCard({ ad }: { ad: Promotion }) {
  return (
    <section className="px-4 py-3 xl:pb-4 xl:pt-12">
      <div
        className="mx-auto max-w-[760px] overflow-hidden rounded-[6px] border"
        style={{ borderColor: "rgba(255,255,255,0.06)", background: "transparent" }}
      >
        <div className="flex items-center gap-2 px-4 pt-3 pb-2">
          <span
            className="inline-block rounded-full px-2.5 py-0.5 text-[9px] font-black tracking-[0.18em]"
            style={{ background: SURFACE_MUTED, color: INK }}
          >
            AD
          </span>
          {ad.sponsorName && (
            <span className="text-[10px] font-black tracking-[0.14em]" style={{ color: PINK }}>
              {ad.sponsorName}
            </span>
          )}
        </div>

        <Link
          href={`/promotions/${ad.id}`}
          className="block px-3 pb-3"
        >
          <div className="overflow-hidden rounded-[4px] border" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
            {ad.imageKey ? (
              <div className="relative aspect-[2/1]">
                <Image
                  src={ad.imageKey}
                  alt={ad.title}
                  fill
                  sizes="(max-width: 768px) 100vw, 600px"
                  className="object-cover"
                />
              </div>
            ) : (
              <div
                className="flex aspect-[2/1] items-center justify-center"
                style={{ background: `linear-gradient(135deg, ${SURFACE_MUTED}, ${PINK})` }}
              >
                <span style={{ ...headingEn, color: "#FFF8F6", fontSize: 22 }}>
                  {ad.sponsorName ?? "AD"}
                </span>
              </div>
            )}
            <div className="border-t px-3.5 py-3" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
              <h3 className="text-[14px] font-black leading-5" style={{ color: INK }}>
                {ad.title}
              </h3>
              {ad.summary && (
                <p className="mt-1 text-[12px] leading-5 line-clamp-2" style={{ color: INK, opacity: 0.6 }}>
                  {ad.summary}
                </p>
              )}
            </div>
          </div>
        </Link>
      </div>
    </section>
  );
}
