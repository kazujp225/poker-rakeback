"use client";

import { useEffect, useState } from "react";
import { notFound, useParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { getPlayerHomeRoom, type PlayerHomeRoom } from "@/lib/actions/rooms";
import { LoadErrorBanner } from "@/components/ui/load-error-banner";
import { flagEmoji, roomInitials, roomPresetImage } from "@/lib/room-display";
import { INK, PINK, BORDER } from "@/lib/theme";

type PublishedItem = {
  id: string;
  kind: "promo" | "ad";
  title: string;
  summary?: string | null;
  imageKey?: string | null;
  targetAllRooms: boolean;
  targetRoomIds: string[];
};

export default function PlayerRoomDetailPage() {
  const params = useParams<{ id: string }>();
  const roomId = params?.id ?? "";
  // undefined = 取得中 / null = 該当なし。区別しないと存在しないIDで「読み込み中...」のまま固まる。
  const [room, setRoom] = useState<PlayerHomeRoom | null | undefined>(undefined);
  const [promos, setPromos] = useState<PublishedItem[] | null>(null);
  // 取得失敗は「該当なし」ではないので 404 にせず、再試行できるようにする。
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;

    getPlayerHomeRoom(roomId)
      .then((r) => {
        if (!cancelled) setRoom(r);
      })
      .catch(() => {
        if (!cancelled) setLoadError("店舗情報の読み込みに失敗しました");
      });

    fetch("/api/content/published")
      .then((res) => (res.ok ? res.json() : []))
      .then((items: PublishedItem[]) => {
        if (cancelled) return;
        const list = Array.isArray(items) ? items : [];
        setPromos(
          list.filter(
            (i) => i.kind === "promo" && (i.targetAllRooms || (i.targetRoomIds ?? []).includes(roomId)),
          ),
        );
      })
      .catch(() => {
        if (!cancelled) setPromos([]);
      });

    return () => {
      cancelled = true;
    };
  }, [roomId, retry]);

  // 該当店舗が無いときはアプリ共通の not-found を出す（独自コピーは足さない）。
  if (room === null) notFound();

  if (loadError && room === undefined) {
    return (
      <div className="pt-4" style={{ color: INK }}>
        <LoadErrorBanner
          message={loadError}
          onRetry={() => {
            setLoadError(null);
            setRetry((value) => value + 1);
          }}
        />
      </div>
    );
  }

  const heroImage = room ? (room.imageUrl?.trim() ? room.imageUrl : roomPresetImage(room.name)) : null;

  return (
    <div style={{ color: INK }}>
      {/* ヒーロー */}
      <section className="-mx-4 relative aspect-[16/9] overflow-hidden border-b" style={{ borderColor: "rgba(var(--overlay-rgb),0.1)" }}>
        {heroImage ? (
          <Image src={heroImage} alt={room?.name ?? ""} fill sizes="(max-width:640px) 100vw, 640px" className="object-cover" priority />
        ) : (
          <div className="absolute inset-0" style={{ background: `linear-gradient(135deg, color-mix(in srgb, var(--accent) 33%, transparent), var(--surface-2) 65%)` }} />
        )}
        <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, transparent 10%, rgba(0,0,0,0.4) 45%, rgba(0,0,0,0.9) 100%)" }} />

        <Link
          href="/player/home"
          className="absolute left-3 top-3 grid h-9 w-9 place-items-center rounded-full"
          style={{ background: "rgba(0,0,0,0.55)", color: "#fff" }}
          aria-label="ホームへ戻る"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </Link>

        {room?.isLive && (
          <div className="absolute right-3 top-3 flex items-center gap-1 rounded-full border px-2.5 py-1" style={{ background: "rgba(0,0,0,0.5)", borderColor: "rgba(var(--overlay-rgb),0.15)" }}>
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75" style={{ background: "#48BB78" }} />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: "#48BB78" }} />
            </span>
            <span className="text-[9px] font-black" style={{ color: "#48BB78" }}>LIVE</span>
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 flex items-end gap-3 p-4">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-[8px] text-[14px] font-black" style={{ background: "rgba(250,204,21,0.92)", color: "#000" }}>
            {room ? roomInitials(room.name) : ""}
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-[24px] font-black leading-tight text-white" style={{ textShadow: "0 1px 6px rgba(0,0,0,0.6)" }}>
              {room?.name ?? "読み込み中..."}
            </h1>
            <div className="mt-1 flex items-center gap-2 text-[color:rgba(var(--overlay-rgb),0.8)]">
              {room?.countryCode && <span className="text-[12px]">{flagEmoji(room.countryCode)}</span>}
              <span className="truncate text-[12px] font-medium">{room?.address || room?.countryName}</span>
            </div>
          </div>
        </div>
      </section>

      {/* メタ情報 */}
      <div className="mt-4 flex flex-wrap gap-2">
        <span className="rounded-full border px-3 py-1 text-[11px] font-black" style={{ borderColor: BORDER, color: INK }}>
          {room?.tableCount ?? 0} テーブル
        </span>
        {room?.countryName && (
          <span className="rounded-full border px-3 py-1 text-[11px] font-black" style={{ borderColor: BORDER, color: INK }}>
            {room.countryName}
          </span>
        )}
      </div>

      {/* 特典一覧 */}
      <section className="mt-6 pb-10">
        <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
          MEMBER BENEFITS
        </p>
        <h2 className="mt-1 text-[20px] font-black">この店舗で参加できる特典</h2>

        {promos === null && (
          <div className="mt-4 space-y-3">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-[8px] bg-[color:rgba(var(--overlay-rgb),0.05)]" />
            ))}
          </div>
        )}

        {promos !== null && promos.length === 0 && (
          <p className="mt-4 text-[13px] font-bold opacity-60">この店舗で参加できる特典は現在ありません。</p>
        )}

        {promos !== null && promos.length > 0 && (
          <div className="mt-4 grid gap-3">
            {promos.map((promo) => (
              <Link
                key={promo.id}
                href={`/promotions/${promo.id}`}
                className="flex gap-3 overflow-hidden rounded-[8px] border transition-colors hover:bg-[color:rgba(var(--overlay-rgb),0.04)]"
                style={{ borderColor: BORDER }}
              >
                <div className="relative h-24 w-28 shrink-0 overflow-hidden" style={{ background: "var(--surface-1)" }}>
                  {promo.imageKey ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={promo.imageKey} alt={promo.title} className="h-full w-full object-cover" />
                  ) : (
                    <div className="absolute inset-0" style={{ background: `linear-gradient(135deg, color-mix(in srgb, var(--accent) 27%, transparent), var(--surface-2))` }} />
                  )}
                </div>
                <div className="min-w-0 flex-1 py-2.5 pr-3">
                  <p className="truncate text-[14px] font-black">{promo.title}</p>
                  {promo.summary && <p className="mt-1 line-clamp-2 text-[12px] leading-5 opacity-65">{promo.summary}</p>}
                  <span className="mt-1.5 inline-block text-[11px] font-black" style={{ color: PINK }}>
                    詳細を見る
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
