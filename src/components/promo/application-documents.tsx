"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import {
  DocumentPreviewModal,
  DocumentThumbnail,
  type PromoDocumentPreview,
} from "@/components/promo/document-preview";

/**
 * 特典申込の提出書類（パスポート・航空券）の画像URL。
 * 閲覧権限（管理者は全申込、店舗スタッフは自店舗が対象の承認済み申込）は /api/promo/document が確認する。
 */
export function promoDocumentUrl(applicationId: string, type: "passport" | "flight"): string {
  return `/api/promo/document?applicationId=${encodeURIComponent(applicationId)}&type=${type}`;
}

/** 特典申込のパスポート・航空券のサムネイル。押すと拡大表示する。 */
export function PromoApplicationDocuments({
  applicationId,
  playerName,
  size = "table",
  hasPassport = true,
  hasFlightTicket = true,
}: {
  applicationId: string;
  playerName: string;
  size?: "table" | "card";
  hasPassport?: boolean;
  hasFlightTicket?: boolean;
}) {
  const [preview, setPreview] = useState<PromoDocumentPreview | null>(null);

  return (
    <>
      <div className={size === "card" ? "grid grid-cols-2 gap-2" : "flex flex-wrap gap-2"}>
        <DocumentThumbnail
          label="パスポート"
          url={hasPassport ? promoDocumentUrl(applicationId, "passport") : ""}
          playerName={playerName}
          onPreview={setPreview}
          size={size}
        />
        <DocumentThumbnail
          label="航空券"
          url={hasFlightTicket ? promoDocumentUrl(applicationId, "flight") : ""}
          playerName={playerName}
          onPreview={setPreview}
          size={size}
        />
      </div>
      {/* 店舗のプレイヤー詳細や承認の確認など、別のモーダルの中でも使う。
          Modal は開くと下のモーダルを inert にするので、中に置くと拡大表示まで操作できなくなる。
          body 直下に出して、下のモーダルの外に置く。 */}
      {preview && typeof document !== "undefined"
        ? createPortal(<DocumentPreviewModal document={preview} onClose={() => setPreview(null)} />, document.body)
        : null}
    </>
  );
}
