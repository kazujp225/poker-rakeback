"use client";

// 特典 / 広告の詳細ページ。
// - antscr.co.jp デザイン言語: 白地 + warm black (#241916) + pink accent (#E4007F) + yellow (#FAEE00)
// - Libre Franklin イタリック大見出しと tabular-nums のメタ
// - 下部固定CTAは pink(promo) / dark(ad) で色を分ける

import Link from "next/link";
import Image from "next/image";
import { useSession } from "next-auth/react";
import { use, useEffect, useState, useTransition } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { formatJstDate } from "@/lib/time/format";
import { DARK, INK, PINK, SURFACE_MUTED, TEXT_SECONDARY, headingEn, BORDER, SURFACE_SECONDARY, ACCENT } from "@/lib/theme";
import type { Promotion } from "@/lib/mock-store/types";
import { submitContact } from "@/lib/actions/contact";
import { LanguageMenu } from "@/components/language-menu";
import { ThemeMenu } from "@/components/theme-menu";
import { BrandLogo } from "@/components/brand-logo";
import type { PlayerPlayTimeSummary, PlayTimePromoSummary } from "@/lib/sessions/play-time-summary";
import { LineContactCta } from "@/components/line-contact-cta";
import { LoadErrorBanner } from "@/components/ui/load-error-banner";

type MetaRow = { label: string; value: string };
type PromotionApplicationStatus = "pending" | "approved" | null;
type PromotionMission = {
  totalPoints: number;
  earnedPoints: number;
  completedHours: number;
  requiredHours: number;
};
type PromotionApplication = {
  id: string;
  visitStartDate: string;
  visitEndDate: string;
  adminStatus: PromotionApplicationStatus;
  mission: PromotionMission | null;
};

function getKindConfig(kind: Promotion["kind"]) {
  if (kind === "promo") {
    return {
      eyebrow: "WORKS / MEMBER BENEFIT",
      indexLabel: "#01",
      enTitle: "MEMBER BENEFIT.",
      ctaLabel: "ENTRY / 特典に申し込む",
      ctaBg: ACCENT,
      // 黄色(var(--accent))背景に白文字はコントラスト1.53で読めない。黒系にする。
      ctaFg: DARK,
    } as const;
  }
  return {
    eyebrow: "JOURNAL / AD",
    indexLabel: "#02",
    enTitle: "AD SLOT.",
    ctaLabel: "CONTACT / 広告主へ問い合わせ",
    ctaBg: INK,
    ctaFg: SURFACE_MUTED,
  } as const;
}

function getPromoCtaHref(isPlayerLoggedIn: boolean, promoId: string): string {
  const applicationPath = `/player/promotions/${promoId}/apply`;
  if (isPlayerLoggedIn) return applicationPath;
  return `/login?callbackUrl=${encodeURIComponent(applicationPath)}`;
}

/** bodyに埋め込まれた 【KEY】value 形式のメタデータを抽出 */
function extractBodyMeta(body: string | undefined, key: string): string | null {
  if (!body) return null;
  const match = body.match(new RegExp(`【${key}】([^\n]+)`));
  return match ? match[1].trim() : null;
}

/** bodyからメタ行を除いた純粋な本文を返す */
function stripBodyMeta(body: string | undefined): string {
  if (!body) return "";
  return body
    .replace(/【PERIOD】[^\n]+\n?/g, "")
    .replace(/【ROOMS】[^\n]+\n?/g, "")
    .trim();
}

/** 説明文を改行と文末（。！？）で区切った行に分ける。空行は捨てる。 */
function splitSummaryLines(summary: string): string[] {
  return summary
    .split(/\r?\n/)
    .flatMap((line) => line.split(/(?<=[。！？])/))
    .map((line) => line.trim())
    .filter(Boolean);
}

function promotionVenue(item: Promotion): string {
  if (item.targetAllRooms) return "全店舗";
  if (item.rooms) return item.rooms;
  if (item.targetRooms?.length) {
    return item.targetRooms
      .map((room) => `${room.name}（${room.countryName}）`)
      .join("、");
  }
  if (item.targetAllRooms === false) return "会場未設定";
  return "全店舗";
}

function buildMetaRows(item: Promotion): MetaRow[] {
  const rows: MetaRow[] = [];
  // mock-storeのフィールド or bodyから抽出
  const period = item.period ?? extractBodyMeta(item.body, "PERIOD");
  if (period) rows.push({ label: "PERIOD", value: period });
  if (item.sponsorName) rows.push({ label: "SPONSOR", value: item.sponsorName });
  if (item.displayStart) rows.push({ label: "掲載開始", value: formatJstDate(item.displayStart) });
  return rows;
}

function formatDuration(value: number) {
  const totalMinutes = Math.max(0, Math.floor(value));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}時間${minutes > 0 ? `${minutes}分` : ""}` : `${minutes}分`;
}

function formatHours(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

// ─── お問い合わせフォームコンポーネント ──────────────────────────────────────────

function ContactForm({
  promotionId,
  promotionTitle,
  accent,
  onClose,
}: {
  promotionId: string;
  promotionTitle: string;
  accent: string;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [isPending, startTransition] = useTransition();

  const inputStyle = {
    background: "rgba(var(--overlay-rgb),0.06)",
    border: "1px solid rgba(var(--overlay-rgb),0.15)",
    color: INK,
    borderRadius: 2,
    fontSize: 14,
    width: "100%",
    padding: "10px 14px",
    outline: "none",
  } as React.CSSProperties;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    startTransition(async () => {
      const result = await submitContact({
        name,
        email,
        message,
        subject: `広告問い合わせ: ${promotionTitle}`,
        promotionId,
        promotionTitle,
      });
      if (result.success) {
        setDone(true);
      } else {
        setError(result.error ?? "送信に失敗しました");
      }
    });
  }

  if (done) {
    return (
      <div className="mt-5 rounded-[3px] border p-5 text-center" style={{ borderColor: "rgba(var(--overlay-rgb),0.15)", background: "rgba(var(--overlay-rgb),0.04)" }}>
        <div className="text-[11px] font-black tracking-[0.18em] mb-2" style={{ color: accent }}>SENT</div>
        <p className="text-[14px] font-bold" style={{ color: INK }}>お問い合わせを受け付けました。</p>
        <p className="text-[12px] mt-1" style={{ color: INK, opacity: 0.82 }}>担当者よりご連絡いたします。</p>
        <button
          type="button"
          onClick={onClose}
          className="mt-4 text-[11px] font-bold underline"
          style={{ color: INK, opacity: 0.75 }}
        >
          閉じる
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-5 space-y-3">
      <div className="text-[10px] font-black tracking-[0.18em] mb-3" style={{ color: accent }}>CONTACT FORM</div>

      <div>
        <label className="block text-[11px] font-bold mb-1" style={{ color: INK, opacity: 0.82 }}>お名前 *</label>
        <input
          required
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="山田 太郎"
          style={inputStyle}
        />
      </div>

      <div>
        <label className="block text-[11px] font-bold mb-1" style={{ color: INK, opacity: 0.82 }}>メールアドレス *</label>
        <input
          required
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="taro@example.com"
          style={inputStyle}
        />
      </div>

      <div>
        <label className="block text-[11px] font-bold mb-1" style={{ color: INK, opacity: 0.82 }}>お問い合わせ内容 *</label>
        <textarea
          required
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="広告掲載について詳しく教えてください..."
          style={{ ...inputStyle, resize: "vertical" }}
        />
      </div>

      {error && (
        <p className="text-[12px] font-bold" style={{ color: "#dc1e32" }}>{error}</p>
      )}

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="flex-1 h-11 font-black tracking-[0.08em] text-[12px] transition-opacity disabled:opacity-50"
          style={{ background: ACCENT, color: DARK, borderRadius: 2 }}
        >
          {isPending ? "送信中..." : "SEND / 送信する"}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="h-11 px-4 text-[12px] font-bold"
          style={{ color: INK, opacity: 0.75 }}
        >
          キャンセル
        </button>
      </div>
    </form>
  );
}

// ─── メインページ ─────────────────────────────────────────────────────────────

export default function PromotionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { state } = useMockStore();
  const { data: authSession, status: authStatus } = useSession();
  const [dbItem, setDbItem] = useState<Promotion | null | undefined>(undefined);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [applicationStatus, setApplicationStatus] = useState<PromotionApplicationStatus>(null);
  const [application, setApplication] = useState<PromotionApplication | null>(null);
  const [playTimeSummary, setPlayTimeSummary] = useState<PlayerPlayTimeSummary | null>(null);
  const isPlayerLoggedIn =
    authStatus === "authenticated" && authSession?.user?.role === "player";

  // mock-storeで見つからなければ /api/content/[id] で直接1件取得
  const mockItem = state.promotions.find((p) => p.id === id);
  useEffect(() => {
    setLoadError(false);
    if (mockItem) { setDbItem(null); return; }
    const controller = new AbortController();
    setDbItem(undefined);
    fetch(`/api/content/${id}`, { signal: controller.signal })
      .then(async (response) => {
        if (response.status === 404) return null;
        if (!response.ok) throw new Error("Failed to fetch promotion");
        const data: Promotion = await response.json();
        if (!data) throw new Error("Empty promotion response");
        return data;
      })
      .then((data: Promotion | null) => {
        if (controller.signal.aborted) return;
        setDbItem(data
          ? { ...data, imageKey: data.imageKey ?? undefined, sponsorName: data.sponsorName ?? undefined }
          : null
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true);
      });
    return () => controller.abort();
  }, [id, mockItem, retry]);

  useEffect(() => {
    if (!isPlayerLoggedIn) {
      setApplicationStatus(null);
      setApplication(null);
      setPlayTimeSummary(null);
      return;
    }

    const controller = new AbortController();
    const load = async () => {
      try {
        const [applicationResponse, summaryResponse] = await Promise.all([
          fetch(`/api/promo/me?promotionId=${encodeURIComponent(id)}`, {
            cache: "no-store",
            signal: controller.signal,
          }),
          fetch("/api/players/play-time-summary", {
            cache: "no-store",
            signal: controller.signal,
          }),
        ]);
        // 取得に失敗したら既知の申込状態を消さない（未申込と誤表示しない）。
        if (applicationResponse.ok) {
          const data = await applicationResponse.json() as {
            application?: PromotionApplication | null;
          };
          const nextApplication = data?.application ?? null;
          setApplication(nextApplication);
          setApplicationStatus(nextApplication?.adminStatus ?? null);
        } else {
          console.warn("[promotions] promo/me", applicationResponse.status);
        }
        if (summaryResponse.ok) {
          setPlayTimeSummary(await summaryResponse.json() as PlayerPlayTimeSummary);
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("[promotions] load", error);
      }
    };

    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [id, isPlayerLoggedIn]);

  // mockItem があればそれを使う。なければAPIの結果を保持する。undefined=読込中、null=不存在
  const item: Promotion | null | undefined = mockItem ?? dbItem;

  if (loadError && !mockItem) {
    return (
      <div className="min-h-screen" style={{ background: "transparent", color: INK }}>
        <HeaderBar />
        <main className="mx-auto w-full max-w-[680px] px-5 py-14 md:px-8 lg:max-w-7xl lg:px-8">
          <LoadErrorBanner message="読み込みに失敗しました" onRetry={() => setRetry((value) => value + 1)} />
        </main>
      </div>
    );
  }

  if (item === undefined) {
    return (
      <div className="min-h-screen" style={{ background: "transparent", color: INK }}>
        <HeaderBar />
        <p className="text-center py-20 text-[13px]" style={{ color: INK, opacity: 0.5 }}>読み込み中...</p>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="min-h-screen" style={{ background: "transparent", color: INK }}>
        <HeaderBar />
        <main className="mx-auto w-full max-w-[680px] px-5 py-14 md:px-8 lg:max-w-7xl lg:px-8">
          <span
            className="font-franklin tabular-nums text-[11px] tracking-widest"
            style={{ color: PINK, fontWeight: 700 }}
          >
            404 — NOT FOUND
          </span>
          <h1 className="mt-2" style={{ ...headingEn, color: INK, fontSize: "clamp(44px, 14vw, 72px)" }}>
            NOT
            <br />FOUND.
          </h1>
          <p className="text-[13px] leading-7 mt-4 mb-6" style={{ color: INK, opacity: 0.8 }}>
            ID: {id} の特典 / 広告は存在しません。すでに掲載終了している可能性があります。
          </p>
          <Link
            href="/"
            className="inline-flex h-12 items-center justify-between px-4 font-franklin italic font-black"
            style={{
              background: "var(--surface-1)",
              color: TEXT_SECONDARY,
              fontSize: 14,
              letterSpacing: "0.04em",
              minWidth: 240,
              border: `1px solid ${BORDER}`,
            }}
          >
            <span>← BACK TO TOP</span>
          </Link>
        </main>
      </div>
    );
  }

  const config = getKindConfig(item.kind);
  const metaRows = buildMetaRows(item);
  const ctaHref =
    item.kind === "promo" ? getPromoCtaHref(isPlayerLoggedIn, id) : "#";
  const hasAppliedPromotion = applicationStatus === "pending" || applicationStatus === "approved";
  const playTime = application
    ? playTimeSummary?.promotions.find((promotion) => promotion.applicationId === application.id)
    : undefined;
  const bg = "transparent";
  const fg = INK;
  const accent = item.kind === "promo" ? PINK : TEXT_SECONDARY;
  const returnHref = isPlayerLoggedIn ? "/player/home" : "/";
  const returnLabel = isPlayerLoggedIn ? "← PLAYER HOME" : "← BACK TO TOP";

  return (
    <div className="min-h-screen" style={{ background: bg, color: fg }}>
      <HeaderBar invert={item.kind === "ad"} backHref={returnHref} />

      {/* Hero */}
      <section className="relative">
        <div className="mx-auto w-full max-w-[680px] px-5 pt-10 pb-6 md:px-8 lg:max-w-7xl lg:px-8">
          <span
            className="font-franklin tabular-nums text-[12px] font-black tracking-widest"
            style={{ color: accent }}
          >
            {config.indexLabel} — {config.eyebrow}
          </span>
          <p
            className="mt-2"
            style={{ ...headingEn, color: fg, fontSize: "clamp(40px, 12vw, 56px)", opacity: 0.6 }}
            aria-hidden="true"
          >
            {config.enTitle}
          </p>
          <h1
            className="article-title mt-3 font-bold"
            style={{ color: fg, fontSize: "clamp(24px, 5vw, 32px)", lineHeight: 1.4 }}
          >
            {item.title}
          </h1>
          {item.summary && (
            // 長い説明が1つの塊にならないよう、改行と文（。）ごとに行を分け、1行の長さも抑える。
            <div
              className="overflow-wrap-anywhere mt-4 max-w-[46em] space-y-1.5 text-[15px] leading-[1.85]"
              style={{ color: item.kind === "ad" ? TEXT_SECONDARY : fg, opacity: item.kind === "ad" ? 1 : 0.85 }}
            >
              {splitSummaryLines(item.summary).map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            </div>
          )}
          {item.kind === "promo" && (
            <p
              className="mt-3 rounded-[3px] border px-3 py-2 text-[13px] font-black leading-6"
              style={{ borderColor: `color-mix(in srgb, var(--accent) 40%, transparent)`, color: PINK }}
            >
              会場：{promotionVenue(item)}
            </p>
          )}

          {item.imageKey && (
            <div
              className="relative mt-8 overflow-hidden"
              style={{
                aspectRatio: "16 / 9",
                border: "none",
              }}
            >
              <Image
                src={item.imageKey}
                alt={item.title}
                fill
                sizes="(max-width: 680px) calc(100vw - 40px), (max-width: 1023px) 616px, (max-width: 1280px) calc(100vw - 64px), 1216px"
                className="object-cover"
                priority
              />
            </div>
          )}
        </div>
      </section>

      {/* Meta DL */}
      {metaRows.length > 0 && (
        <section className="mx-auto w-full max-w-[680px] px-5 mt-2 md:px-8 lg:max-w-7xl lg:px-8">
          <div
            className="border-y py-4"
            style={{ borderColor: "rgba(var(--overlay-rgb),0.08)" }}
          >
          <dl className="divide-y" style={{ borderColor: "rgba(var(--overlay-rgb),0.08)" }}>
            {metaRows.map((row, idx) => (
              <div
                key={row.label}
                className="grid grid-cols-[96px_1fr] gap-3 py-3"
                style={{ borderTop: idx === 0 ? undefined : "1px dashed rgba(var(--overlay-rgb),0.08)" }}
              >
                <dt
                  className="font-franklin tabular-nums text-[12px] font-black tracking-widest"
                  style={{ color: accent }}
                >
                  {row.label}
                </dt>
                <dd
                  className="text-[13px] leading-6 break-words"
                  style={{ color: fg }}
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
          </div>
        </section>
      )}

      {item.kind === "promo" && isPlayerLoggedIn && application && (
        <section className="mx-auto w-full max-w-[680px] px-5 pt-7 md:px-8 lg:max-w-7xl lg:px-8" aria-labelledby="applied-promotion-status">
          <div
            className="overflow-hidden rounded-[4px] border"
            style={{ borderColor: `color-mix(in srgb, var(--accent) 53%, transparent)`, background: `linear-gradient(135deg, color-mix(in srgb, var(--accent) 9%, transparent), rgba(var(--overlay-rgb),0.03))` }}
          >
            <div className="border-b px-4 py-3" style={{ borderColor: `color-mix(in srgb, var(--accent) 33%, transparent)` }}>
              <p className="font-franklin text-[10px] font-black tracking-[0.16em]" style={{ color: PINK }}>
                ACTIVE MEMBER BENEFIT
              </p>
              <h3 id="applied-promotion-status" className="mt-1 text-[18px] font-black" style={{ color: fg }}>
                特典利用状況
              </h3>
            </div>

            <div className="grid grid-cols-2 divide-x divide-y" style={{ borderColor: `color-mix(in srgb, var(--accent) 20%, transparent)` }}>
              <div className="p-4">
                <p className="text-[9px] font-black tracking-[0.12em] opacity-50">適用状況</p>
                <p className="mt-1 text-[14px] font-black" style={{ color: application.adminStatus === "approved" ? "#31C48D" : PINK }}>
                  {application.adminStatus === "approved" ? "適用中" : "承認待ち"}
                </p>
              </div>
              <div className="p-4">
                <p className="text-[9px] font-black tracking-[0.12em] opacity-50">稼働状況</p>
                <p className="mt-1 text-[14px] font-black" style={{ color: playTime?.includesActive ? "#31C48D" : fg }}>
                  {playTime?.includesActive ? "稼働中" : (playTime?.totalMinutes ?? 0) > 0 ? "稼働実績あり" : "稼働待ち"}
                </p>
              </div>
              <div className="p-4">
                <p className="text-[9px] font-black tracking-[0.12em] opacity-50">期間累計</p>
                <p className="mt-1 text-[18px] font-black tabular-nums" style={{ color: fg }}>
                  {formatDuration(playTime?.totalMinutes ?? 0)}
                </p>
              </div>
              <div className="p-4">
                <p className="text-[9px] font-black tracking-[0.12em] opacity-50">累計ポイント</p>
                <p className="mt-1 text-[18px] font-black tabular-nums" style={{ color: PINK }}>
                  {application.mission ? `${application.mission.earnedPoints.toLocaleString()}pt` : "未設定"}
                </p>
              </div>
            </div>

            <div className="border-t px-4 py-4" style={{ borderColor: `color-mix(in srgb, var(--accent) 33%, transparent)` }}>
              <p className="text-[9px] font-black tracking-[0.12em] opacity-50">特典の詳細</p>
              <p className="mt-1 text-[13px] font-black" style={{ color: fg }}>会場：{promotionVenue(item)}</p>
              <p className="mt-1 text-[12px] tabular-nums opacity-65" style={{ color: fg }}>
                利用期間：{application.visitStartDate.replace(/-/g, ".")} 〜 {application.visitEndDate.replace(/-/g, ".")}
              </p>
              <p className="mt-2 text-[11px] leading-5 opacity-65" style={{ color: fg }}>
                対象店舗・利用期間内の実プレイ時間のみを集計します。休憩時間は稼働時間に含まれません。
              </p>
              {application.mission && (
                <div className="mt-3">
                  <p className="text-[11px] font-bold" style={{ color: fg }}>
                    ミッション進捗：{formatHours(application.mission.completedHours)} / {formatHours(application.mission.requiredHours)}時間
                    ・達成時 {application.mission.totalPoints.toLocaleString()}pt
                  </p>
                  <div className="mt-2 h-2 overflow-hidden rounded-full" style={{ background: "rgba(var(--overlay-rgb),0.12)" }}>
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, (application.mission.completedHours / application.mission.requiredHours) * 100)}%`,
                        background: ACCENT,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Body */}
      <article
        className="mx-auto w-full max-w-[680px] px-5 pt-10 md:px-8 lg:max-w-7xl lg:px-8"
        style={{ paddingBottom: 160 }}
      >
        {item.body && (
          <section>
            <span
              className="font-franklin tabular-nums text-[12px] font-black tracking-widest"
              style={{ color: accent }}
            >
              #A — DETAIL
            </span>
            <h3
              className="mt-1 mb-3"
              style={{ ...headingEn, color: fg, fontSize: 28 }}
            >
              ABOUT
            </h3>
            <p
              // 管理画面で入れた改行をそのまま出す。PC では1行が長くなりすぎないよう幅を抑える。
              className={`overflow-wrap-anywhere max-w-[46em] ${item.kind === "ad" ? "text-[16px] leading-[1.9]" : "text-[14px] leading-[1.9]"}`}
              style={{ whiteSpace: "pre-wrap", color: fg }}
            >
              {stripBodyMeta(item.body)}
            </p>
          </section>
        )}

        {item.terms && item.terms.length > 0 && (
          <section className="mt-10">
            <span
              className="font-franklin tabular-nums text-[12px] font-black tracking-widest"
              style={{ color: accent }}
            >
              #B — TERMS
            </span>
            <h3
              className="mt-1 mb-3"
              style={{ ...headingEn, color: fg, fontSize: 28 }}
            >
              NOTES
            </h3>
            <ul className={item.kind === "ad" ? "space-y-2 text-[14px] leading-7" : "space-y-2 text-[13px] leading-7"}>
              {item.terms.map((term, idx) => (
                <li key={idx} className="flex gap-3">
                  <span
                    className="font-franklin tabular-nums text-[12px] mt-[2px] font-black"
                    style={{ color: accent }}
                  >
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <span style={{ color: fg }}>{term}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* ─── LINE 公式アカウント CTA ─── */}
        <section className="mt-12 mb-6">
          <span
            className="font-franklin tabular-nums text-[12px] font-black tracking-widest"
            style={{ color: accent }}
          >
            #C — CONTACT
          </span>
          <h3
            className="mt-1 mb-4"
            style={{ ...headingEn, color: fg, fontSize: 28 }}
          >
            LINE
          </h3>
          <LineContactCta />
        </section>
      </article>

      {/* 下部固定 CTA */}
      {/* 固定の ENTRY バー（最大 2 ボタン＋リンク）の高さぶん本文の下に余白を取り、最後のカード（LINE 等）を覆わない。 */}
      <div aria-hidden="true" className="h-[calc(152px+env(safe-area-inset-bottom))]" />
      <div
        className="fixed bottom-0 left-0 right-0 z-30"
        style={{
          background: "color-mix(in srgb, var(--canvas) 97%, transparent)",
          backdropFilter: "blur(12px)",
          borderTop: "1px solid rgba(var(--overlay-rgb),0.08)",
        }}
      >
        <div className="mx-auto flex w-full max-w-[680px] flex-col gap-2 px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:px-8 lg:max-w-7xl lg:px-8">
          {item.kind === "ad" ? (
            /* 広告の場合: 専用の問い合わせ画面へ遷移 */
            <Link
              href={`/promotions/${item.id}/contact`}
              className="inline-flex h-12 items-center justify-between px-4 font-franklin italic font-black w-full"
              style={{
                background: "transparent",
                color: INK,
                fontSize: 14,
                letterSpacing: "0.04em",
                border: "1px solid rgba(var(--overlay-rgb),0.25)",
                borderRadius: 2,
              }}
            >
              <span>{config.ctaLabel}</span>
            </Link>
          ) : !hasAppliedPromotion && (
            /* 特典の場合: 特典別の専用申込ページ */
            <Link
              href={ctaHref}
              className="inline-flex h-12 items-center justify-between px-4 font-franklin italic font-black"
              style={{
                background: config.ctaBg,
                color: config.ctaFg,
                fontSize: 14,
                letterSpacing: "0.04em",
                border: `1px solid ${BORDER}`,
                borderRadius: 2,
              }}
            >
              <span>{config.ctaLabel}</span>
            </Link>
          )}
          <Link
            href={returnHref}
            className="inline-flex h-9 items-center text-[12px] font-franklin italic font-bold"
            style={{ color: INK }}
          >
            {returnLabel}
          </Link>
        </div>
      </div>

    </div>
  );
}

function HeaderBar({ invert = false, backHref = "/" }: { invert?: boolean; backHref?: string }) {
  return (
    <header
      className="sticky top-0 z-40"
      style={{
        background: "color-mix(in srgb, var(--canvas) 95%, transparent)",
      }}
    >
      <div className="mx-auto flex h-14 w-full max-w-[680px] items-center justify-between px-5 md:px-8 lg:max-w-7xl lg:px-8">
        <Link
          href={backHref}
          className="flex items-center gap-2 font-franklin italic font-black text-[18px]"
          style={{ color: INK, letterSpacing: "-0.02em" }}
        >
          <BrandLogo size={28} />
          banana
        </Link>
        <div className="flex items-center gap-3">
          <ThemeMenu />
          <LanguageMenu />
          <Link
            href={backHref}
            className="inline-flex min-h-6 items-center font-franklin italic font-bold text-[12px] tracking-widest"
            style={{ color: PINK }}
          >
            ← BACK
          </Link>
        </div>
      </div>
    </header>
  );
}
