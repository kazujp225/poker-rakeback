"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { getActiveCountries } from "@/lib/actions/sessions";
import { getMyUnapprovedAllocations } from "@/lib/actions/points";
import { INK, PINK, headingEn, BORDER } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import {
  AVAILABILITY_COPY,
  formatAvailabilityDate,
  getLocalizedCountryName,
} from "@/lib/availability-i18n";

type Country = Awaited<ReturnType<typeof getActiveCountries>>[number];
type ActivePromoAllocation = Awaited<ReturnType<typeof getMyUnapprovedAllocations>>[number];
type PromoApplicationView = {
  id: string;
  countryId: string;
  visitStartDate: string;
  visitEndDate: string;
  adminStatus: "pending" | "approved" | "rejected";
};

// ─── メインページ ────────────────────────────────────────────────────────────

export default function AvailabilityPage() {
  const { data: sessionData, status } = useSession();
  const { locale } = useI18n();
  const copy = AVAILABILITY_COPY[locale];

  const [countries, setCountries] = useState<Country[]>([]);
  const [promoApplication, setPromoApplication] = useState<PromoApplicationView | null>(null);
  const [promoAllocations, setPromoAllocations] = useState<ActivePromoAllocation[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const playerId = sessionData?.user?.id ?? "";

  const fetchData = useCallback(async () => {
    if (!playerId) return;
    const [cs, allocations, promoRes] = await Promise.all([
      getActiveCountries(),
      getMyUnapprovedAllocations().catch(() => []),
      fetch("/api/promo/me").then((res) => res.json()).catch(() => ({ application: null })),
    ]);
    setCountries(cs);
    setPromoAllocations(allocations.filter((a) => a.status === "active"));
    setPromoApplication(promoRes?.application ?? null);
  }, [playerId]);

  useEffect(() => {
    if (status === "loading") return;
    setIsLoading(true);
    fetchData().finally(() => setIsLoading(false));
  }, [status, playerId]);

  if (status === "loading" || isLoading) {
    return (
      <div className="min-h-screen flex justify-center items-center" style={{ background: "#0B0E11", color: INK }}>
        <div
          className="animate-spin h-8 w-8 rounded-full border-4 border-t-transparent"
          style={{ borderColor: `${PINK} transparent transparent transparent` }}
        />
      </div>
    );
  }

  if (status !== "authenticated" || sessionData?.user?.role !== "player") {
    return (
      <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
        <div className="mx-auto max-w-[640px] px-4 pt-16 text-center">
          <div className="rounded-[6px] border p-8" style={{ borderColor: BORDER, background: "transparent" }}>
            <p className="text-[14px] font-bold">{copy.loginRequired}</p>
          </div>
        </div>
      </div>
    );
  }

  const applicationCountry = promoApplication
    ? countries.find((c) => c.id === promoApplication.countryId)
    : null;

  return (
    <div className="min-h-screen" style={{ background: "#0B0E11", color: INK }}>
      <div className="mx-auto max-w-[640px] px-4 pt-8 pb-16">

        {/* Header */}
        <div className="mb-8">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: PINK, color: "#FFF8F6" }}
          >
            {copy.scheduleLabel}
          </span>
          <h1 className="mt-3" style={{ ...headingEn, color: INK, fontSize: "clamp(32px, 10vw, 48px)" }}>
            {copy.pageTitle}
          </h1>
          <p className="mt-2 text-[13px] leading-6" style={{ opacity: 0.72 }}>
            {copy.pageDescription}
          </p>
        </div>

        {/* ── 適用中プロモ ── */}
        <div className="mb-8 rounded-[6px] border p-5" style={{ borderColor: `${BORDER}99`, background: "transparent" }}>
          <div className="flex items-center justify-between gap-3 mb-3">
            <div>
              <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
                {copy.activePromoLabel}
              </p>
              <h2 className="mt-1 text-[16px] font-black">{copy.activePromoTitle}</h2>
            </div>
            <span
              className="rounded-full border px-3 py-1 text-[10px] font-black"
              style={{
                borderColor: `${BORDER}99`,
                color: promoAllocations.length > 0 || promoApplication?.adminStatus === "approved" ? "#9EF0B7" : `${INK}80`,
              }}
            >
              {promoAllocations.length > 0 || promoApplication?.adminStatus === "approved" ? copy.active : copy.inactive}
            </span>
          </div>

          {promoAllocations.length > 0 ? (
            <div className="space-y-3">
              {promoAllocations.map((promo) => {
                const completed = Math.min(promo.completedHours, promo.requiredHours);
                const progress = promo.requiredHours > 0
                  ? Math.min(100, Math.round((completed / promo.requiredHours) * 100))
                  : 0;
                return (
                  <div key={promo.id} className="rounded-[4px] border p-3" style={{ borderColor: `${BORDER}55` }}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[13px] font-black">{promo.promotionId}</p>
                        <p className="mt-1 text-[12px]" style={{ opacity: 0.58 }}>
                          {copy.consumedHours(completed, promo.requiredHours)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[14px] font-black tabular-nums">{copy.remainingPoints(promo.remainingPoints)}</p>
                        <p className="text-[10px] font-bold" style={{ opacity: 0.5 }}>{copy.remaining}</p>
                      </div>
                    </div>
                    <div className="mt-3 h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
                      <div className="h-full rounded-full" style={{ width: `${progress}%`, background: PINK }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : promoApplication?.adminStatus === "approved" ? (
            <div className="rounded-[4px] border p-3" style={{ borderColor: `${BORDER}55` }}>
              <p className="text-[13px] font-black">
                {applicationCountry ? getLocalizedCountryName(applicationCountry, locale) : copy.approvedPromoApplication}
              </p>
              <p className="mt-1 text-[12px]" style={{ opacity: 0.58 }}>
                {copy.targetPeriod(
                  formatAvailabilityDate(promoApplication.visitStartDate, locale),
                  formatAvailabilityDate(promoApplication.visitEndDate, locale),
                )}
              </p>
            </div>
          ) : promoApplication?.adminStatus === "pending" ? (
            <p className="text-[13px] leading-6" style={{ opacity: 0.62 }}>
              {copy.promoPending}
            </p>
          ) : (
            <p className="text-[13px] leading-6" style={{ opacity: 0.62 }}>
              {copy.noActivePromo}
            </p>
          )}
        </div>

      </div>
    </div>
  );
}
