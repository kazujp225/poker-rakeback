"use client";

import { useCallback, useEffect, useState } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { StatusTag } from "@/components/ui/status-tag";
import { Button } from "@/components/ui/button";
import { fetchJson } from "@/lib/api/fetch-json";
import { LoadErrorBanner } from "@/components/ui/load-error-banner";
import { Modal } from "@/components/ui/modal";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJstDate } from "@/lib/time/format";
import { formatStoreDateTimeYmd } from "@/lib/time/store-time";
import { DateRange } from "@/components/ui/date-range";
import {
  DocumentPreviewModal,
  DocumentThumbnail,
  type PromoDocumentPreview,
} from "@/components/promo/document-preview";

// セッション詳細と同じく、アカウント状態は日本語で見せる。
const PLAYER_STATUS_LABEL: Record<string, string> = {
  active: "有効",
  suspended: "停止中",
  deleted: "削除済み",
};

type ApprovalRow = {
  id: string;
  promotionTitle: string;
  venue: string;
  playerName: string;
  playerRealName: string;
  playerId: string;
  playerIdentityVerified: boolean;
  playerStatus: string;
  playerCreatedAt: string;
  playerLastActiveAt: string | null;
  countryName: string;
  visitStartDate: string;
  visitEndDate: string;
  appliedAt: string;
  approvedAt: string;
  passportImageUrl: string;
  flightTicketImageUrl: string;
};

export default function ShopPromoApprovalsPage() {
  const [rows, setRows] = useState<ApprovalRow[]>([]);
  const [detailTarget, setDetailTarget] = useState<ApprovalRow | null>(null);
  const [documentPreview, setDocumentPreview] = useState<PromoDocumentPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // 日時は店舗の国の時刻で表示する。API がログイン中の店舗から決めて返す。
  const [roomTimezone, setRoomTimezone] = useState<string | null>(null);

  const fetchData = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    fetchJson<{ records?: Array<Record<string, unknown>>; roomTimezone?: string | null }>("/api/promo/shop-list")
      .then((data) => {
        setRoomTimezone(data?.roomTimezone ?? null);
        if (data?.records) {
          setRows(data.records.map((r: Record<string, unknown>) => {
            const app = r.application as Record<string, unknown>;
            const player = app?.player as {
              id: string;
              screenName: string;
              realNameAlpha: string;
              identityVerified: boolean;
              status: string;
              createdAt: string;
              lastActiveAt: string | null;
            } | undefined;
            return {
              id: r.id as string,
              promotionTitle: (app?.promotionTitle as string) ?? "従来のプロモ申込",
              venue: (app?.venue as string) ?? "-",
              playerName: player?.screenName ?? "-",
              playerRealName: player?.realNameAlpha ?? "-",
              playerId: player?.id ?? (app?.playerId as string) ?? "-",
              playerIdentityVerified: player?.identityVerified === true,
              playerStatus: player?.status ?? "-",
              playerCreatedAt: player?.createdAt ?? "-",
              playerLastActiveAt: player?.lastActiveAt ?? null,
              countryName: (app?.countryName as string) ?? "-",
              visitStartDate: (app?.visitStartDate as string) ?? "-",
              visitEndDate: (app?.visitEndDate as string) ?? "-",
              appliedAt: (app?.createdAt as string) ?? "-",
              approvedAt: r.approvedAt as string,
              passportImageUrl: (app?.passportImageUrl as string) ?? "",
              flightTicketImageUrl: (app?.flightTicketImageUrl as string) ?? "",
            };
          }));
        }
      })
      .catch((error: unknown) => {
        setLoadError(error instanceof Error ? error.message : "読み込みに失敗しました");
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  return (
    <PageContainer>
      <PageHeader
        title="プロモ来店予定一覧"
        description="管理者が承認した、自店舗対象のプロモ来店予定プレイヤーを閲覧できます"
      />

      {loadError && (
        <LoadErrorBanner message={loadError} onRetry={fetchData} disabled={loading} />
      )}

      {loading ? (
        <p className="text-[13px] text-[color:var(--ink-4)] py-8 text-center">読み込み中...</p>
      ) : (
        <DataTable paginated>
          <THead>
            <TR>
              <TH>プレイヤー</TH>
              <TH>プロモーション</TH>
              <TH>訪問予定</TH>
              <TH>提出書類</TH>
              <TH>ステータス</TH>
              <TH title="店舗の現地時刻">管理者承認日時（現地時刻）</TH>
              <TH className="text-right">詳細</TH>
            </TR>
          </THead>
          <TBody>
            {rows.length === 0 && <EmptyRow colSpan={7}>管理者承認済みのプレイヤーはいません</EmptyRow>}
            {rows.map((row) => (
              <TR key={row.id}>
                <TD>
                  <div className="font-bold text-[color:var(--ink-1)]">{row.playerName}</div>
                  <div className="text-[12px] text-[color:var(--ink-4)]">{row.playerRealName}</div>
                  <div className="text-[11px] text-[color:var(--ink-4)]">
                    {row.playerIdentityVerified ? "本人確認済み" : "本人確認未完了"}
                  </div>
                </TD>
                <TD className="max-w-[240px] text-[12px]">
                  <div className="font-bold text-[color:var(--ink-1)]">{row.promotionTitle}</div>
                  <div className="mt-1 text-[11px] text-[color:var(--info-ink)]">会場：{row.venue}</div>
                </TD>
                <TD className="text-[12px]">
                  <div>{row.countryName}</div>
                  <DateRange start={formatJstDate(row.visitStartDate)} end={formatJstDate(row.visitEndDate)} />
                </TD>
                <TD>
                  <div className="flex flex-col gap-1 text-[11px] font-bold">
                    <a
                      href={row.passportImageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-6 items-center text-[color:var(--info-ink)] hover:underline"
                    >
                      パスポート ↗
                    </a>
                    <a
                      href={row.flightTicketImageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-6 items-center text-[color:var(--info-ink)] hover:underline"
                    >
                      航空券 ↗
                    </a>
                  </div>
                </TD>
                <TD>
                  <StatusTag tone="success">管理者承認済</StatusTag>
                </TD>
                <TD className="text-[12px]">{formatStoreDateTimeYmd(row.approvedAt, roomTimezone)}</TD>
                <TD className="text-right">
                  <Button size="sm" variant="secondary" onClick={() => setDetailTarget(row)}>
                    詳細を見る
                  </Button>
                </TD>
              </TR>
            ))}
          </TBody>
        </DataTable>
      )}

      <Modal
        open={detailTarget !== null}
        onClose={() => setDetailTarget(null)}
        title="来店予定プレイヤー詳細"
        maxWidth="max-w-3xl"
        footer={
          <Button variant="ghost" onClick={() => setDetailTarget(null)}>
            閉じる
          </Button>
        }
      >
        {detailTarget && (
          <div className="space-y-5 pb-3">
            <section className="rounded-[4px] border border-[color:var(--surface-5)] bg-[color:var(--surface-1)] p-4">
              <div className="text-[11px] font-bold text-[color:var(--info-ink)]">プロモーション</div>
              <h4 className="mt-1 text-[17px] font-bold text-[color:var(--ink-1)]">
                {detailTarget.promotionTitle}
              </h4>
              <p className="mt-2 text-[13px] font-bold text-[color:var(--info-ink)]">
                会場：{detailTarget.venue}
              </p>
              <p className="mt-1 text-[12px] text-[color:var(--ink-3)]">
                訪問予定：{detailTarget.countryName}・{formatJstDate(detailTarget.visitStartDate)} 〜 {formatJstDate(detailTarget.visitEndDate)}
              </p>
            </section>

            <section>
              <h4 className="mb-3 text-[13px] font-bold text-[color:var(--ink-1)]">プレイヤー情報</h4>
              <dl className="grid gap-3 rounded-[4px] border border-[color:var(--surface-5)] p-4 sm:grid-cols-2">
                {[
                  ["表示名", detailTarget.playerName],
                  ["本名（パスポート表記）", detailTarget.playerRealName],
                  [
                    "本人確認",
                    detailTarget.playerIdentityVerified ? "確認済み" : "未完了",
                  ],
                  ["プレイヤーID", detailTarget.playerId],
                  ["アカウント状態", PLAYER_STATUS_LABEL[detailTarget.playerStatus] ?? detailTarget.playerStatus],
                  ["登録日時", formatStoreDateTimeYmd(detailTarget.playerCreatedAt, roomTimezone)],
                  ["最終利用日時", formatStoreDateTimeYmd(detailTarget.playerLastActiveAt, roomTimezone)],
                  ["申込日時", formatStoreDateTimeYmd(detailTarget.appliedAt, roomTimezone)],
                  ["管理者承認日時", formatStoreDateTimeYmd(detailTarget.approvedAt, roomTimezone)],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-[10px] font-bold text-[color:var(--ink-4)]">{label}</dt>
                    <dd className="mt-1 break-words text-[13px] text-[color:var(--ink-1)]">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section>
              <h4 className="mb-3 text-[13px] font-bold text-[color:var(--ink-1)]">提出書類</h4>
              <div className="grid gap-4 sm:grid-cols-2">
                {[
                  ["パスポート写真", detailTarget.passportImageUrl],
                  ["航空券", detailTarget.flightTicketImageUrl],
                ].map(([label, url]) => (
                  <DocumentThumbnail
                    key={label}
                    label={label}
                    url={url}
                    playerName={detailTarget.playerName}
                    onPreview={setDocumentPreview}
                    size="card"
                  />
                ))}
              </div>
            </section>

            <p className="text-[11px] text-[color:var(--ink-4)]">
              この画面は閲覧専用です。プロモーションの承認・却下は管理者のみが行えます。
            </p>
          </div>
        )}
      </Modal>

      <DocumentPreviewModal
        document={documentPreview}
        onClose={() => setDocumentPreview(null)}
      />
    </PageContainer>
  );
}
