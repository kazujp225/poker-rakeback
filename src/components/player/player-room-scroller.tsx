"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { publicImageUrl } from "@/lib/storage/public-image-url";
import Link from "next/link";
import { getPlayerHomeRooms, type PlayerHomeRoom } from "@/lib/actions/rooms";
import { flagEmoji, roomInitials as initials, roomPresetImage as presetImage } from "@/lib/room-display";
import { INK, PINK, ACCENT } from "@/lib/theme";

export function PlayerRoomScroller() {
  const [rooms, setRooms] = useState<PlayerHomeRoom[] | null>(null);
  const [country, setCountry] = useState<string>("すべて");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  // lg未満のカード列は横スクロール。スクロールバーを隠しているぶん、
  // 送りボタンが無いと「右に続きがある」ことに気づけないので状態を持つ。
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [scrollState, setScrollState] = useState({ canLeft: false, canRight: false });

  const syncScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setScrollState({
      canLeft: el.scrollLeft > 4,
      // グリッド表示(lg以上)では max が 0 になるのでボタンは出ない
      canRight: max > 4 && el.scrollLeft < max - 4,
    });
  }, []);

  const scrollByCard = useCallback((direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    // カード1枚(210px)＋gap(12px)ぶん送る
    el.scrollBy({ left: direction * 222, behavior: "smooth" });
  }, []);

  useEffect(() => {
    let cancelled = false;
    getPlayerHomeRooms().then((r) => {
      if (!cancelled) setRooms(r);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const countries = useMemo(() => {
    const set = new Set<string>();
    (rooms ?? []).forEach((r) => r.countryName && set.add(r.countryName));
    return ["すべて", ...Array.from(set)];
  }, [rooms]);

  const filtered = useMemo(() => {
    let list = rooms ?? [];
    if (country !== "すべて") list = list.filter((r) => r.countryName === country);
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter((r) => r.name.toLowerCase().includes(q) || r.address.toLowerCase().includes(q));
    }
    return list;
  }, [rooms, country, query]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    syncScrollState();
    const observer = new ResizeObserver(syncScrollState);
    observer.observe(el);
    return () => observer.disconnect();
  }, [syncScrollState, filtered.length]);

  if (rooms !== null && rooms.length === 0) return null;

  return (
    <section className="py-8" aria-labelledby="player-rooms-title">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
            POKER ROOMS
          </p>
          <h2 id="player-rooms-title" className="mt-1 text-[22px] font-black">
            店舗から探す
          </h2>
        </div>

        {/* 横スクロール時だけ出る送りボタン（グリッド表示のlg以上では非表示） */}
        {(scrollState.canLeft || scrollState.canRight) && (
          <div className="flex shrink-0 items-center gap-2 lg:hidden">
            {([-1, 1] as const).map((direction) => {
              const disabled = direction === -1 ? !scrollState.canLeft : !scrollState.canRight;
              return (
                <button
                  key={direction}
                  type="button"
                  onClick={() => scrollByCard(direction)}
                  disabled={disabled}
                  aria-label={direction === -1 ? "前の店舗を表示" : "次の店舗を表示"}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full border text-[14px] transition-opacity disabled:opacity-30"
                  style={{ borderColor: "rgba(var(--overlay-rgb),0.15)", color: INK }}
                >
                  <span aria-hidden="true">{direction === -1 ? "\u2039" : "\u203a"}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* フィルタ（国）＋検索 */}
      <div className="mt-3 flex items-center gap-2">
        <div className="flex flex-1 gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
          {countries.map((c) => {
            const active = c === country;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCountry(c)}
                className="shrink-0 rounded-full border px-3.5 py-1.5 text-[12px] font-black transition-colors"
                style={{
                  borderColor: active ? ACCENT : "rgba(var(--overlay-rgb),0.15)",
                  background: active ? "rgba(232,25,44,0.12)" : "transparent",
                  color: active ? PINK : INK,
                }}
              >
                {c}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setSearchOpen((v) => !v)}
          aria-label="店舗を検索"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border"
          style={{ borderColor: "rgba(var(--overlay-rgb),0.15)", color: INK }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-4.3-4.3" />
          </svg>
        </button>
      </div>

      {searchOpen && (
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="店舗名・エリアで検索"
          className="mt-2 w-full rounded-[6px] border px-3.5 py-2.5 text-[14px] font-bold outline-none"
          style={{ borderColor: "rgba(var(--overlay-rgb),0.15)", background: "color-mix(in srgb, var(--surface-3) 60%, transparent)", color: INK }}
        />
      )}

      {/* 横スクロールの店舗カード */}
      <div
        ref={trackRef}
        onScroll={syncScrollState}
        className="mt-4 flex gap-3 overflow-x-auto pb-2 lg:grid lg:grid-cols-[repeat(auto-fit,minmax(220px,1fr))] lg:overflow-visible"
        style={{ scrollbarWidth: "none" }}
      >
        {rooms === null &&
          Array.from({ length: 3 }).map((_, i) => (
            <div key={`sk-${i}`} className="h-[150px] w-[210px] shrink-0 animate-pulse rounded-[12px] bg-[color:rgba(var(--overlay-rgb),0.05)] lg:w-auto" />
          ))}

        {filtered.map((room, idx) => {
          const img = room.imageUrl?.trim() ? room.imageUrl : presetImage(room.name, idx);
          const flag = flagEmoji(room.countryCode);
          return (
            <Link
              key={room.id}
              href={`/player/rooms/${room.id}`}
              className="group relative isolate flex h-[150px] w-[210px] shrink-0 overflow-hidden rounded-[12px] border transition-transform active:scale-[0.98] lg:h-[170px] lg:w-auto"
              style={{ borderColor: "rgba(var(--overlay-rgb),0.12)" }}
            >
              <div className="relative h-full w-full overflow-hidden">
                {img ? (
                  <Image
                    src={publicImageUrl(img, 480)}
                    alt={room.name}
                    fill
                    sizes="(min-width: 1024px) 260px, 210px"
                    className="object-cover transition-transform duration-700 group-hover:scale-110"
                  />
                ) : (
                  <div
                    className="absolute inset-0"
                    style={{ background: `linear-gradient(135deg, color-mix(in srgb, var(--accent) 33%, transparent), var(--surface-2) 65%)` }}
                  />
                )}
                {/* オーバーレイ */}
                <div
                  className="absolute inset-0"
                  style={{ background: "linear-gradient(180deg, transparent 8%, rgba(0,0,0,0.35) 45%, rgba(0,0,0,0.88) 100%)" }}
                />
                {/* イニシャルバッジ（左上） */}
                <div
                  className="absolute left-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-[6px] text-[10px] font-black"
                  style={{ background: "rgba(250,204,21,0.92)", color: "#000" }}
                >
                  {initials(room.name)}
                </div>
                {/* LIVE（右上） */}
                {room.isLive && (
                  <div
                    className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-full border px-2 py-0.5"
                    style={{ background: "rgba(0,0,0,0.5)", borderColor: "rgba(255,255,255,0.15)" }}
                  >
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75" style={{ background: "#48BB78" }} />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: "#48BB78" }} />
                    </span>
                    <span className="text-[8px] font-black" style={{ color: "#48BB78" }}>LIVE</span>
                  </div>
                )}
                {/* 下部情報 */}
                <div className="absolute inset-x-0 bottom-0 p-3">
                  <div className="truncate text-[13px] font-black leading-tight text-white" style={{ textShadow: "0 1px 4px rgba(0,0,0,0.6)" }}>
                    {room.name}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    {flag && <span className="text-[10px]">{flag}</span>}
                    <span className="truncate text-[9px] font-medium text-white/75">
                      {room.address || room.countryName}
                    </span>
                  </div>
                  <div className="mt-1.5">
                    <span
                      className="rounded px-1.5 py-0.5 text-[8px] font-bold"
                      style={{ background: "rgba(250,204,21,0.15)", color: "var(--accent-ink)", border: "1px solid rgba(250,204,21,0.3)" }}
                    >
                      {room.tableCount} Tables
                    </span>
                  </div>
                </div>
              </div>
            </Link>
          );
        })}

        {rooms !== null && filtered.length === 0 && (
          <div className="flex h-[150px] w-full items-center justify-center text-[13px] font-bold opacity-50">
            該当する店舗がありません
          </div>
        )}
      </div>
    </section>
  );
}
