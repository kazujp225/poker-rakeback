"use client";

import { useEffect, useState } from "react";
import { DateRange } from "@/components/ui/date-range";
import { formatJstDate } from "@/lib/time/format";
import { PromoApplicationDocuments } from "@/components/promo/application-documents";

type ShopApplication = {
  hasPassport?: boolean;
  hasFlightTicket?: boolean;
  id: string;
  playerId: string;
  promotionTitle: string;
  visitStartDate: string;
  visitEndDate: string;
};

/**
 * 店舗のプレイヤー詳細に出す、そのプレイヤーの特典申込の提出書類（パスポート・航空券）。
 * 店舗に見せてよい申込（管理者承認済みで自店舗が対象）だけを /api/promo/shop-list から取る。
 */
export function ShopPlayerDocuments({ playerId, playerName }: { playerId: string; playerName: string }) {
  const [applications, setApplications] = useState<ShopApplication[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/promo/shop-list", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((data: { records?: { application?: ShopApplication }[] }) => {
        if (cancelled) return;
        setApplications(
          (data.records ?? [])
            .map((record) => record.application)
            .filter((application): application is ShopApplication => application?.playerId === playerId),
        );
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [playerId]);

  return (
    <section className="rounded-[4px] border border-[color:var(--surface-5)] bg-[color:var(--surface-1)] p-4">
      <h3 className="text-[14px] font-bold text-[color:var(--ink-1)]">特典申込の提出書類</h3>
      <p className="mt-1 text-[11px] text-[color:var(--ink-4)]">
        管理者が承認した、自店舗が対象の特典申込のパスポート・航空券です。画像を押すと拡大できます。
      </p>
      <div className="mt-3 space-y-4">
        {error ? (
          <p className="text-[12px] font-bold text-[color:var(--danger-ink)]">提出書類を読み込めませんでした</p>
        ) : applications === null ? (
          <p className="text-[12px] text-[color:var(--ink-4)]">読み込み中...</p>
        ) : applications.length === 0 ? (
          <p className="text-[12px] text-[color:var(--ink-4)]">表示できる特典申込はありません</p>
        ) : (
          applications.map((application) => (
            <div key={application.id} className="flex flex-wrap items-start justify-between gap-3 border-t border-[color:var(--surface-5)] pt-3 first:border-t-0 first:pt-0">
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-[color:var(--ink-1)]">{application.promotionTitle}</p>
                <p className="mt-0.5 text-[12px] text-[color:var(--ink-3)]">
                  <DateRange start={formatJstDate(application.visitStartDate)} end={formatJstDate(application.visitEndDate)} />
                </p>
              </div>
              <PromoApplicationDocuments applicationId={application.id} playerName={playerName} hasPassport={application.hasPassport} hasFlightTicket={application.hasFlightTicket} />
            </div>
          ))
        )}
      </div>
    </section>
  );
}
