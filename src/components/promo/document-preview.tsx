"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";

export type PromoDocumentPreview = {
  label: string;
  url: string;
  playerName: string;
};

export function DocumentThumbnail({
  label,
  url,
  playerName,
  onPreview,
  size = "table",
}: PromoDocumentPreview & {
  onPreview: (document: PromoDocumentPreview) => void;
  size?: "table" | "card";
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const isCard = size === "card";

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
  }, [url]);

  return (
    <button
      type="button"
      data-allow-wrap="true"
      onClick={() => onPreview({ label, url, playerName })}
      aria-label={`${playerName}の${label}を拡大表示`}
      className={`group overflow-hidden rounded-[4px] border border-[#374151] bg-[#111418] text-left transition-colors hover:border-[#93B5FF] focus:outline-none focus:ring-2 focus:ring-[#93B5FF] ${
        isCard ? "w-full" : "w-[112px] shrink-0"
      }`}
    >
      <div className={`relative flex items-center justify-center bg-[#080A0D] ${isCard ? "aspect-[4/3]" : "h-[76px]"}`}>
        {!loaded && !failed && (
          <span className="absolute text-[10px] font-bold text-[#6B7280]">読込中...</span>
        )}
        {failed ? (
          <span className="px-2 text-center text-[10px] font-bold leading-4 text-[#F87171]">
            画像を表示できません
          </span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt={`${playerName}の${label}`}
            loading="lazy"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
            className={`h-full w-full object-contain transition-opacity ${loaded ? "opacity-100" : "opacity-0"}`}
          />
        )}
      </div>
      <div className="flex items-center justify-between gap-2 px-2 py-1.5 text-[10px] font-bold text-[#E5E7EB]">
        <span>{label}</span>
        <span className="text-[#93B5FF]">拡大</span>
      </div>
    </button>
  );
}

export function DocumentPreviewModal({
  document,
  onClose,
}: {
  document: PromoDocumentPreview | null;
  onClose: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
  }, [document?.url]);

  return (
    <Modal
      open={document !== null}
      onClose={onClose}
      title={document ? `${document.playerName}・${document.label}` : "提出書類"}
      maxWidth="max-w-6xl"
      footer={
        <Button variant="secondary" onClick={onClose}>
          閉じる
        </Button>
      }
    >
      {document && (
        <div className="relative flex min-h-[320px] items-center justify-center overflow-hidden rounded-[4px] border border-[#374151] bg-[#080A0D] sm:min-h-[520px]">
          {!loaded && !failed && (
            <span className="absolute text-[13px] font-bold text-[#6B7280]">画像を読み込んでいます...</span>
          )}
          {failed ? (
            <p className="px-6 text-center text-[13px] font-bold text-[#F87171]">
              画像を表示できませんでした。ページを再読み込みしてお試しください。
            </p>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={document.url}
              alt={`${document.playerName}の${document.label}`}
              onLoad={() => setLoaded(true)}
              onError={() => setFailed(true)}
              className={`max-h-[68dvh] w-full object-contain transition-opacity ${loaded ? "opacity-100" : "opacity-0"}`}
            />
          )}
        </div>
      )}
    </Modal>
  );
}
