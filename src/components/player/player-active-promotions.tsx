"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { BORDER, INK, PINK, SURFACE_MUTED } from "@/lib/theme";

type ActivePromotionApplication = {
  id: string;
  promotionId: string | null;
  promotionTitle: string;
  promotionSummary: string | null;
  promotionImageUrl: string | null;
  promotionVenue: string | null;
  visitStartDate: string;
  visitEndDate: string;
  adminStatus: "pending" | "approved";
};

function daysRemaining(endDate: string) {
  const end = new Date(`${endDate}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((end.getTime() - today.getTime()) / 86_400_000);
}

export function PlayerActivePromotions() {
  const [applications, setApplications] = useState<ActivePromotionApplication[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/promo/me", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => response.json())
      .then((data: { applications?: ActivePromotionApplication[] }) => {
        const active = (data.applications ?? [])
          .filter((application) => daysRemaining(application.visitEndDate) >= 0)
          .sort(
            (a, b) =>
              daysRemaining(a.visitEndDate) - daysRemaining(b.visitEndDate),
          );
        setApplications(active);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setApplications([]);
      });

    return () => controller.abort();
  }, []);

  if (!applications || applications.length === 0) return null;

  return (
    <section
      className="mb-6 overflow-hidden rounded-[8px] border"
      style={{
        borderColor: "rgba(199,80,112,0.55)",
        background:
          "linear-gradient(135deg, rgba(199,80,112,0.18), rgba(255,255,255,0.025) 58%)",
      }}
      aria-labelledby="active-promotions-title"
    >
      <div className="flex items-center justify-between gap-3 border-b px-5 py-3" style={{ borderColor: BORDER }}>
        <div>
          <p className="text-[9px] font-black tracking-[0.2em]" style={{ color: PINK }}>
            ACTIVE PROMOTION
          </p>
          <h2 id="active-promotions-title" className="mt-1 text-[16px] font-black">
            適用中のプロモ
          </h2>
        </div>
        <span
          className="rounded-full px-3 py-1 text-[10px] font-black"
          style={{ background: PINK, color: "#fff" }}
        >
          {applications.length}件
        </span>
      </div>

      <div className="divide-y" style={{ borderColor: BORDER }}>
        {applications.map((application) => {
          const remaining = daysRemaining(application.visitEndDate);
          const content = (
            <div className="flex items-center gap-4 px-5 py-4">
              {application.promotionImageUrl && (
                <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-[4px]">
                  <Image
                    src={application.promotionImageUrl}
                    alt=""
                    fill
                    sizes="80px"
                    className="object-cover"
                  />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[9px] font-black"
                    style={{
                      background:
                        application.adminStatus === "approved" ? "#00772f" : SURFACE_MUTED,
                      color: application.adminStatus === "approved" ? "#fff" : INK,
                    }}
                  >
                    {application.adminStatus === "approved" ? "管理者承認済み" : "管理者承認待ち"}
                  </span>
                </div>
                <h3 className="mt-2 truncate text-[14px] font-black">{application.promotionTitle}</h3>
                {application.promotionVenue && (
                  <p className="mt-1 truncate text-[10px] font-bold" style={{ color: PINK }}>
                    会場：{application.promotionVenue}
                  </p>
                )}
                {application.adminStatus === "pending" && (
                  <p className="mt-1 text-[9px] leading-4 opacity-55">
                    承認後、対象店舗へ共有されます
                  </p>
                )}
                <p className="mt-1 text-[10px] tabular-nums" style={{ color: INK, opacity: 0.5 }}>
                  {application.visitStartDate.replace(/-/g, ".")} — {application.visitEndDate.replace(/-/g, ".")}
                </p>
              </div>

              <div className="shrink-0 text-right">
                <p className="text-[9px] font-black tracking-[0.12em]" style={{ color: INK, opacity: 0.5 }}>
                  残り
                </p>
                <p className="mt-0.5 text-[24px] font-black tabular-nums" style={{ color: PINK }}>
                  {remaining === 0 ? "本日" : remaining}
                  {remaining > 0 && <span className="ml-0.5 text-[11px]">日</span>}
                </p>
              </div>
            </div>
          );

          return application.promotionId ? (
            <Link
              key={application.id}
              href={`/promotions/${application.promotionId}`}
              className="block transition-colors hover:bg-white/[0.025]"
            >
              {content}
            </Link>
          ) : (
            <div key={application.id}>{content}</div>
          );
        })}
      </div>
    </section>
  );
}
