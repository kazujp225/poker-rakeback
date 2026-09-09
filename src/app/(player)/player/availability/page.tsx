"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { getActiveCountries } from "@/lib/actions/sessions";
import { getMyUnapprovedAllocations } from "@/lib/actions/points";
import { INK, PINK, headingEn, BORDER, inputCls, DARK, ACCENT } from "@/lib/theme";
import { useI18n } from "@/lib/i18n";
import { toast } from "@/components/ui/toaster";
import { updateMyPromoApplicationSchedule } from "@/lib/actions/promo-applications";
import { LineContactCta } from "@/components/line-contact-cta";
import { fetchJson } from "@/lib/api/fetch-json";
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
  promotionTitle?: string;
  promotionSummary?: string | null;
  promotionBody?: string | null;
  promotionImageUrl?: string | null;
  promotionVenue?: string | null;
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
  const [loadFailed, setLoadFailed] = useState(false);
  const [editStartDate, setEditStartDate] = useState("");
  const [editEndDate, setEditEndDate] = useState("");
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);

  const playerId = sessionData?.user?.id ?? "";

  const fetchData = useCallback(async () => {
    if (!playerId) return;
    const [countriesResult, allocationsResult, promoResult] = await Promise.allSettled([
      getActiveCountries(),
      getMyUnapprovedAllocations(),
      fetchJson<{ application?: unknown }>("/api/promo/me"),
    ]);

    if (countriesResult.status === "fulfilled") {
      setCountries(countriesResult.value);
    }
    if (allocationsResult.status === "fulfilled") {
      setPromoAllocations(allocationsResult.value.filter((allocation) => allocation.status === "active"));
    }
    if (promoResult.status === "fulfilled") {
      setPromoApplication((promoResult.value as { application?: never })?.application ?? null);
    }

    const failed = [countriesResult, allocationsResult, promoResult]
      .some((result) => result.status === "rejected");
    setLoadFailed(failed);
    if (failed) {
      // 開発サーバー再起動などの一時的な切断は画面内で再試行可能にする。
      // console.error は Next.js の全面エラー表示を出すため使用しない。
      console.warn("[player/availability] some data requests failed");
    }
  }, [playerId]);

  useEffect(() => {
    if (status === "loading") return;
    setIsLoading(true);
    void fetchData().finally(() => setIsLoading(false));
  }, [status, fetchData]);

  const retryFetchData = useCallback(() => {
    setIsLoading(true);
    void fetchData().finally(() => setIsLoading(false));
  }, [fetchData]);

  useEffect(() => {
    if (!promoApplication) return;
    setEditStartDate(promoApplication.visitStartDate);
    setEditEndDate(promoApplication.visitEndDate);
  }, [promoApplication]);

  async function savePromotionSchedule(event: React.FormEvent) {
    event.preventDefault();
    if (!promoApplication) return;
    setIsSavingSchedule(true);
    const result = await updateMyPromoApplicationSchedule({
      applicationId: promoApplication.id,
      visitStartDate: editStartDate,
      visitEndDate: editEndDate,
    });
    setIsSavingSchedule(false);
    if (!result.success) {
      toast(result.error, "danger");
      return;
    }
    setPromoApplication((current) => current ? {
      ...current,
      visitStartDate: editStartDate,
      visitEndDate: editEndDate,
    } : current);
    toast(copy.updateSuccess, "success");
  }

  if (status === "loading" || isLoading) {
    return (
      <div className="min-h-screen flex justify-center items-center" style={{ background: "var(--canvas)", color: INK }}>
        <div
          className="animate-spin h-8 w-8 rounded-full border-4 border-t-transparent"
          style={{ borderColor: `${ACCENT} transparent transparent transparent` }}
        />
      </div>
    );
  }

  if (status !== "authenticated" || sessionData?.user?.role !== "player") {
    return (
      <div className="min-h-screen" style={{ background: "var(--canvas)", color: INK }}>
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
    <div className="min-h-screen" style={{ background: "var(--canvas)", color: INK }}>
      <div className="mx-auto max-w-[640px] px-4 pt-8 pb-16 lg:max-w-[820px] lg:pt-10">

        {/* Header */}
        <div className="mb-8">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: ACCENT, color: DARK }}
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

        {loadFailed && (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[6px] border px-4 py-3"
            style={{ borderColor: BORDER, background: "var(--surface-2)" }}
          >
            <p className="text-[12px] leading-5">{copy.loadFailed}</p>
            <button
              type="button"
              onClick={retryFetchData}
              className="min-h-11 rounded-full border px-4 text-[12px] font-bold"
              style={{ borderColor: BORDER, color: INK }}
            >
              {copy.retry}
            </button>
          </div>
        )}

        {/* ── 適用中特典 ── */}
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
                color: promoAllocations.length > 0 || promoApplication?.adminStatus === "approved" ? "var(--tone-success-ink)" : `color-mix(in srgb, var(--ink) 70%, transparent)`,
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
                        <p className="text-[10px] font-bold" style={{ opacity: 0.7 }}>{copy.remaining}</p>
                      </div>
                    </div>
                    <div className="mt-3 h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(var(--overlay-rgb),0.08)" }}>
                      <div className="h-full rounded-full" style={{ width: `${progress}%`, background: ACCENT }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : promoApplication?.adminStatus === "approved" ? (
            <div className="rounded-[4px] border p-4" style={{ borderColor: `${BORDER}77`, background: "rgba(var(--overlay-rgb),0.02)" }}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-block rounded px-2 py-0.5 text-[10px] font-black text-[color:var(--tone-success-ink)] border border-[color:var(--tone-success-ink)]/30 mb-1.5" style={{ background: "rgba(158,240,183,0.1)" }}>
                    適用中
                  </span>
                  <h3 className="text-[16px] font-black text-[color:var(--ink-1)]">
                    {promoApplication.promotionTitle || (applicationCountry ? getLocalizedCountryName(applicationCountry, locale) : copy.approvedPromoApplication)}
                  </h3>
                </div>
              </div>

              <div className="mt-3 grid gap-2 text-[12px] border-t border-b py-2.5 my-2.5" style={{ borderColor: `${BORDER}44` }}>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold opacity-70 shrink-0">📍 開催場所・店舗:</span>
                  <span className="font-black text-[color:var(--info-ink)]">
                    {promoApplication.promotionVenue || (applicationCountry ? getLocalizedCountryName(applicationCountry, locale) : "全店舗")}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold opacity-70 shrink-0">📅 訪問予定期間:</span>
                  <span className="font-bold">
                    {copy.targetPeriod(
                      formatAvailabilityDate(promoApplication.visitStartDate, locale),
                      formatAvailabilityDate(promoApplication.visitEndDate, locale),
                    )}
                  </span>
                </div>
              </div>

              {promoApplication.promotionSummary && (
                <div className="mt-2 text-[12px] leading-5 opacity-80">
                  <p className="font-bold text-[color:var(--ink-1)] mb-0.5">【概要】</p>
                  <p className="whitespace-pre-wrap">{promoApplication.promotionSummary}</p>
                </div>
              )}

              {promoApplication.promotionBody && (
                <details className="mt-2 text-[12px] leading-5 cursor-pointer">
                  <summary className="font-bold text-[color:var(--pink-ink)] hover:underline">▶ 詳細情報を見る</summary>
                  <p className="mt-2 whitespace-pre-wrap rounded border p-2.5 text-[11px] leading-5" style={{ borderColor: `${BORDER}44`, background: "rgba(0,0,0,0.2)" }}>
                    {promoApplication.promotionBody}
                  </p>
                </details>
              )}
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

          {promoApplication && ["pending", "approved"].includes(promoApplication.adminStatus) && (
            <form
              onSubmit={savePromotionSchedule}
              className="mt-5 border-t pt-5"
              style={{ borderColor: `${BORDER}66` }}
            >
              <div className="mb-3">
                <p className="text-[10px] font-black tracking-[0.16em]" style={{ color: PINK }}>
                  CHANGE SCHEDULE
                </p>
                <h3 className="mt-1 text-[15px] font-black">訪問予定を変更</h3>
                <p className="mt-1 text-[12px] leading-5 opacity-70">
                  変更内容は適用中特典と店舗の訪問予定に反映されます。
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="promo-visit-start" className="mb-1.5 block text-[11px] font-bold">
                    {copy.startDate}
                  </label>
                  <input
                    id="promo-visit-start"
                    type="date"
                    value={editStartDate}
                    onChange={(event) => setEditStartDate(event.target.value)}
                    className={inputCls}
                    style={{ borderColor: BORDER, background: "transparent", color: INK }}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="promo-visit-end" className="mb-1.5 block text-[11px] font-bold">
                    {copy.endDate}
                  </label>
                  <input
                    id="promo-visit-end"
                    type="date"
                    min={editStartDate}
                    value={editEndDate}
                    onChange={(event) => setEditEndDate(event.target.value)}
                    className={inputCls}
                    style={{ borderColor: BORDER, background: "transparent", color: INK }}
                    required
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={isSavingSchedule || !editStartDate || !editEndDate}
                className="mt-4 min-h-11 rounded-full px-6 text-[13px] font-black disabled:opacity-50"
                style={{ background: ACCENT, color: DARK }}
              >
                {isSavingSchedule ? copy.submitting : copy.save}
              </button>
            </form>
          )}
        </div>

        {/* LINE お問い合わせ */}
        <div className="mt-6">
          <LineContactCta />
        </div>

      </div>
    </div>
  );
}
