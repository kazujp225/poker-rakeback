"use client";

// プロモ / 広告の詳細ページ。
// - antscr.co.jp デザイン言語: 白地 + warm black (#241916) + pink accent (#E4007F) + yellow (#FAEE00)
// - Libre Franklin イタリック大見出しと tabular-nums のメタ
// - 下部固定CTAは pink(promo) / dark(ad) で色を分ける

import Link from "next/link";
import Image from "next/image";
import { useSession } from "next-auth/react";
import { use, useEffect, useState, useTransition } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { formatJstDate } from "@/lib/mock-store/selectors";
import { DARK, INK, PINK, SURFACE_MUTED, TEXT_SECONDARY, headingEn, BORDER, SURFACE_SECONDARY } from "@/lib/theme";
import type { Promotion } from "@/lib/mock-store/types";
import { submitContact } from "@/lib/actions/contact";
import { LanguageMenu } from "@/components/language-menu";
import type { PlayerPlayTimeSummary, PlayTimePromoSummary } from "@/lib/sessions/play-time-summary";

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
      eyebrow: "WORKS / PROMOTION",
      indexLabel: "#01",
      enTitle: "PROMO.",
      ctaLabel: "ENTRY / プロモに申し込む",
      ctaBg: PINK,
      ctaFg: "#fff",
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
  if (item.displayStart) rows.push({ label: "START", value: formatJstDate(item.displayStart) });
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
    background: "rgba(255,248,246,0.06)",
    border: "1px solid rgba(255,248,246,0.15)",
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
      <div className="mt-5 rounded-[3px] border p-5 text-center" style={{ borderColor: "rgba(255,248,246,0.15)", background: "rgba(255,248,246,0.04)" }}>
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
          style={{ background: accent, color: "#0B0E11", borderRadius: 2 }}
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
  const [applicationStatus, setApplicationStatus] = useState<PromotionApplicationStatus>(null);
  const [application, setApplication] = useState<PromotionApplication | null>(null);
  const [playTimeSummary, setPlayTimeSummary] = useState<PlayerPlayTimeSummary | null>(null);
  const isPlayerLoggedIn =
    authStatus === "authenticated" && authSession?.user?.role === "player";

  // mock-storeで見つからなければ /api/content/[id] で直接1件取得
  const mockItem = state.promotions.find((p) => p.id === id);
  useEffect(() => {
    if (mockItem) { setDbItem(null); return; }
    fetch(`/api/content/${id}`)
      .then((r) => r.ok ? r.json() : null)
      .then((data: Promotion | null) => {
        setDbItem(data
          ? { ...data, imageKey: data.imageKey ?? undefined, sponsorName: data.sponsorName ?? undefined }
          : null
        );
      })
      .catch(() => setDbItem(null));
  }, [id, mockItem]);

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
        const data = applicationResponse.ok
          ? await applicationResponse.json() as { application?: PromotionApplication | null }
          : null;
        const nextApplication = data?.application ?? null;
        setApplication(nextApplication);
        setApplicationStatus(nextApplication?.adminStatus ?? null);
        if (summaryResponse.ok) {
          setPlayTimeSummary(await summaryResponse.json() as PlayerPlayTimeSummary);
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setApplication(null);
        setApplicationStatus(null);
        setPlayTimeSummary(null);
      }
    };

    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [id, isPlayerLoggedIn]);

  // mockItem があればそれを使う。なければAPIで取得したものを使う。undefined=ローディング中
  const item: Promotion | undefined =
    mockItem ?? (dbItem === undefined ? undefined : (dbItem ?? undefined));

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
        <main className="mx-auto max-w-[640px] px-4 py-14">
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
            ID: {id} のプロモ / 広告は存在しません。すでに掲載終了している可能性があります。
          </p>
          <Link
            href="/"
            className="inline-flex h-12 items-center justify-between px-4 font-franklin italic font-black"
            style={{
              background: DARK,
              color: SURFACE_MUTED,
              fontSize: 14,
              letterSpacing: "0.04em",
              minWidth: 240,
              border: `1px solid ${BORDER}`,
            }}
          >
            <span>← BACK TO TOP</span>
            <span>→</span>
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
  const accent = item.kind === "promo" ? PINK : SURFACE_MUTED;
  const returnHref = isPlayerLoggedIn ? "/player/home" : "/";
  const returnLabel = isPlayerLoggedIn ? "← PLAYER HOME" : "← BACK TO TOP";

  return (
    <div className="min-h-screen" style={{ background: bg, color: fg }}>
      <HeaderBar invert={item.kind === "ad"} backHref={returnHref} />

      {/* Hero */}
      <section className="relative">
        <div className="mx-auto max-w-[640px] px-4 pt-8 pb-6">
          <span
            className="font-franklin tabular-nums text-[12px] font-black tracking-widest"
            style={{ color: accent }}
          >
            {config.indexLabel} — {config.eyebrow}
          </span>
          <h1
            className="mt-2"
            style={{ ...headingEn, color: fg, fontSize: "clamp(40px, 12vw, 68px)" }}
          >
            {config.enTitle}
          </h1>
          <h2
            className="mt-3 text-[20px] font-bold leading-tight"
            style={{ color: fg }}
          >
            {item.title}
          </h2>
          {item.summary && (
            <p
              className="overflow-wrap-anywhere mt-3 text-[14px] leading-relaxed"
              style={{ color: item.kind === "ad" ? TEXT_SECONDARY : fg, opacity: item.kind === "ad" ? 1 : 0.85 }}
            >
              {item.summary}
            </p>
          )}
          {item.kind === "promo" && (
            <p
              className="mt-3 rounded-[3px] border px-3 py-2 text-[13px] font-black leading-6"
              style={{ borderColor: `${PINK}66`, color: PINK }}
            >
              会場：{promotionVenue(item)}
            </p>
          )}

          {item.imageKey && (
            <div
              className="relative mt-6 overflow-hidden"
              style={{
                aspectRatio: "16 / 9",
                border: "none",
              }}
            >
              <Image
                src={item.imageKey}
                alt={item.title}
                fill
                sizes="(max-width:640px) 100vw, 640px"
                className="object-cover"
                priority
              />
            </div>
          )}
        </div>
      </section>

      {/* Meta DL */}
      {metaRows.length > 0 && (
        <section className="mx-auto max-w-[640px] px-4">
          <div
            className="border-y py-4"
            style={{ borderColor: "rgba(255,248,246,0.08)" }}
          >
          <dl className="divide-y" style={{ borderColor: "rgba(255,248,246,0.08)" }}>
            {metaRows.map((row, idx) => (
              <div
                key={row.label}
                className="grid grid-cols-[88px_1fr] gap-3 py-3"
                style={{ borderTop: idx === 0 ? undefined : "1px dashed rgba(255,248,246,0.08)" }}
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
        <section className="mx-auto max-w-[640px] px-4 pt-7" aria-labelledby="applied-promotion-status">
          <div
            className="overflow-hidden rounded-[4px] border"
            style={{ borderColor: `${PINK}88`, background: `linear-gradient(135deg, ${PINK}18, rgba(255,248,246,0.03))` }}
          >
            <div className="border-b px-4 py-3" style={{ borderColor: `${PINK}55` }}>
              <p className="font-franklin text-[10px] font-black tracking-[0.16em]" style={{ color: PINK }}>
                ACTIVE PROMOTION
              </p>
              <h3 id="applied-promotion-status" className="mt-1 text-[18px] font-black" style={{ color: fg }}>
                プロモ利用状況
              </h3>
            </div>

            <div className="grid grid-cols-2 divide-x divide-y" style={{ borderColor: `${PINK}33` }}>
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

            <div className="border-t px-4 py-4" style={{ borderColor: `${PINK}55` }}>
              <p className="text-[9px] font-black tracking-[0.12em] opacity-50">プロモの詳細</p>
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
                  <div className="mt-2 h-2 overflow-hidden rounded-full" style={{ background: "rgba(255,248,246,0.12)" }}>
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, (application.mission.completedHours / application.mission.requiredHours) * 100)}%`,
                        background: PINK,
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
        className="mx-auto max-w-[640px] px-4 pt-8"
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
              className={item.kind === "ad" ? "text-[16px] leading-[1.9]" : "text-[14px] leading-[1.9]"}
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
        {(() => {
          const lineUrl = item.lineUrl || "https://lin.ee/tT9u1sw";
          const lineQr = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(lineUrl)}`;
          return (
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

              <div
                className="rounded-xl border overflow-hidden"
                style={{ borderColor: "rgba(255,255,255,0.1)", background: "rgba(20,23,28,0.7)" }}
              >
                {/* メインCTAボタン */}
                <a
                  href={lineUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-4 p-5 transition-colors hover:bg-white/[0.04]"
                >
                  <div
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl"
                    style={{ background: "#06C755" }}
                  >
                    {/* LINE icon */}
                    <svg viewBox="0 0 24 24" fill="white" width="32" height="32">
                      <path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.627-.63h2.386c.349 0 .63.285.63.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.627-.63.349 0 .631.285.631.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.349 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.281.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314" />
                    </svg>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[15px] font-black text-white">公式LINEで問い合わせ</p>
                    <p className="text-[12px] text-gray-400 mt-0.5">
                      タップして友だち追加 → トークで質問OK
                    </p>
                  </div>
                  <span className="shrink-0 text-[20px] text-gray-500">→</span>
                </a>

                {/* QRコードセクション */}
                <div
                  className="flex flex-col items-center gap-3 px-5 py-6 border-t"
                  style={{ borderColor: "rgba(255,255,255,0.08)" }}
                >
                  <p className="text-[11px] font-bold tracking-wider text-gray-500">
                    QRコードからも追加できます
                  </p>
                  <div className="rounded-xl bg-white p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={lineQr}
                      alt="LINE QRコード"
                      width={160}
                      height={160}
                      className="block"
                    />
                  </div>
                  <p className="text-[10px] text-gray-600 font-mono">@pokerbanana</p>
                </div>
              </div>
            </section>
          );
        })()}
      </article>

      {/* 下部固定 CTA */}
      <div
        className="fixed bottom-0 left-0 right-0 z-30"
        style={{
          background: "rgba(11,14,17,0.97)",
          backdropFilter: "blur(12px)",
          borderTop: "1px solid rgba(255,248,246,0.08)",
        }}
      >
        <div className="mx-auto max-w-[640px] px-4 py-3 flex flex-col gap-2">
          {item.kind === "ad" ? (
            /* 広告の場合: 専用の問い合わせ画面へ遷移 */
            <Link
              href={`/promotions/${item.id}/contact`}
              className="inline-flex h-12 items-center justify-between px-4 font-franklin italic font-black w-full"
              style={{
                background: config.ctaBg,
                color: config.ctaFg,
                fontSize: 14,
                letterSpacing: "0.04em",
                border: "1px solid rgba(255,248,246,0.1)",
                borderRadius: 2,
              }}
            >
              <span>{config.ctaLabel}</span>
              <span>→</span>
            </Link>
          ) : !hasAppliedPromotion && (
            /* プロモの場合: プロモ別の専用申込ページ */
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
              <span>→</span>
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
        background: "rgba(11,14,17,0.95)",
      }}
    >
      <div className="mx-auto max-w-[640px] px-4 h-14 flex items-center justify-between">
        <Link
          href={backHref}
          className="flex items-center gap-2 font-franklin italic font-black text-[18px]"
          style={{ color: INK, letterSpacing: "-0.02em" }}
        >
          <span className="ants-bob inline-block w-[26px] h-[26px] relative">
            <Image src="/antscr/m-ant01.png" alt="" fill className="object-contain" />
          </span>
          banana
        </Link>
        <div className="flex items-center gap-3">
          <LanguageMenu />
          <Link
            href={backHref}
            className="font-franklin italic font-bold text-[12px] tracking-widest"
            style={{ color: PINK }}
          >
            ← BACK
          </Link>
        </div>
      </div>
    </header>
  );
}
