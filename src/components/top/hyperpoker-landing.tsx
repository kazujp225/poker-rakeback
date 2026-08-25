"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { LanguageMenu } from "@/components/language-menu";
import { useAuth } from "@/lib/hooks/use-auth";
import { INK, BORDER, headingEn } from "@/lib/theme";

// アクセントカラー（ポーカーイエロー ＆ ポーカーバナナピンク）
const YELLOW = "#FACC15";
const YELLOW_MUTED = "rgba(250, 204, 21, 0.15)";
const PINK = "#E8192C";

// カウントアップ数値コンポーネント
function CountUpNumber({ endValue, incrementInterval = 4000 }: { endValue: number; incrementInterval?: number }) {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    let start = 0;
    const duration = 1500;
    const stepTime = 30;
    const steps = duration / stepTime;
    const increment = endValue / steps;

    const timer = setInterval(() => {
      start += increment;
      if (start >= endValue) {
        setDisplayValue(endValue);
        clearInterval(timer);
      } else {
        setDisplayValue(Math.floor(start));
      }
    }, stepTime);

    return () => clearInterval(timer);
  }, [endValue]);

  useEffect(() => {
    const liveTimer = setInterval(() => {
      setDisplayValue((prev) => prev + Math.floor(Math.random() * 3) + 1);
    }, incrementInterval);
    return () => clearInterval(liveTimer);
  }, [incrementInterval]);

  return <span>{displayValue.toLocaleString()}</span>;
}

// ─── デザイン選びの各種コンテンツデータ ───

// トピックス
const PLAYER_HOME_TOPICS = [
  {
    date: "2026.05.11",
    title: "マニラ春キャンペーン 2026",
    description: "特定レート稼働で最大 +500pt。期間中に2/5 NLで通算10時間プレイ達成でボーナス加算。",
    image: "/images/poker_hero_bg.png",
  },
  {
    date: "2026.05.31",
    title: "ソウル渡航サポート",
    description: "往復航空券＋宿泊をポイントでプレゼント。韓国 Paradise Walkerhill で稼働開始。",
    image: "/images/poker_app_booking.png",
  },
  {
    date: "2026.06.15",
    title: "Solaire ハイローラー招待",
    description: "Solaire Poker Room で$5/10以上を50時間達成でVIPラウンジ＆宿泊をご招待。",
    image: "/images/poker_app_balance.png",
  },
  {
    date: "2026.07.01",
    title: "RWM サマーシリーズ",
    description: "Resorts World Manila 夏季限定トーナメントシリーズ。参加費の20%をポイント還元。",
    image: "/images/poker_app_analytics.png",
  },
  {
    date: "2026.07.20",
    title: "Newport リゾートステイ",
    description: "累計100時間プレイ達成でNewport World Resorts 2泊3日宿泊券プレゼント。",
    image: "/images/poker_app_handreplay.png",
  },
  {
    date: "2026.08.01",
    title: "Prime Poker 新店OPEN記念",
    description: "Prime Poker Club 新店オープン記念。初回稼働で500ptボーナス＆レーキバック50%。",
    image: "/images/poker_app_leaderboard.png",
  },
];

// SNSキャンペーン
const PLAYER_HOME_CAMPAIGNS = [
  {
    date: "2026.06.01",
    title: "週末限定 レーキバック30%",
    description: "2/5 NL以上で金〜日の稼働に対し、通常の1.3倍のレーキバックを還元。",
    image: "/images/poker_hero_bg.png",
  },
  {
    date: "2026.05.11",
    title: "新規プレイヤー登録ボーナス",
    description: "仮登録から30日以内にプロモ申込＆初プレイ達成で3,000ポイントプレゼント。",
    image: "/images/poker_app_balance.png",
  },
  {
    date: "2026.05.11",
    title: "SNS投稿キャンペーン",
    description: "#PokerBanana をつけて投稿で毎月抽選5名に1,000ptプレゼント。",
    image: "/images/poker_app_leaderboard.png",
  },
];

// イベント・広告
const PLAYER_HOME_ADS = [
  {
    brand: "JOPT",
    title: "JOPT Manila 2026 タイアップ",
    description: "アジア最大級のライブトーナメントシリーズ JOPT Manila 2026 とのタイアップ広告枠。",
    image: "/images/poker_hero_bg.png",
  },
  {
    brand: "APT",
    title: "APT Taipei 2026",
    description: "APT Taipei 2026 の開催・サテライトへの導線を提供。",
    image: "/images/poker_app_analytics.png",
  },
  {
    brand: "POKER QUEST",
    title: "POKER QUEST 公式",
    description: "ポーカーアミューズメント POKER QUEST との連携企画を紹介。",
    image: "/images/poker_app_booking.png",
  },
];

// 大会/稼働データ
const UPCOMING_GAMES = [
  {
    id: "g1",
    city: "マニラ",
    time: "今日 16:30",
    title: "[限時錦標賽] 2/5 NLH 特別集計",
    room: "Metro Card Club マニラ店",
    reserved: 14,
    capacity: 20,
    buyin: "50/100 PHP",
    tag: "NOW OPEN",
  },
  {
    id: "g2",
    city: "マニラ",
    time: "今日 17:00",
    title: "Solaire High Rollers 5/10",
    room: "Solaire Resort Poker Room",
    reserved: 8,
    capacity: 10,
    buyin: "100/200 PHP",
    tag: "NOW OPEN",
  },
  {
    id: "g3",
    city: "ソウル",
    time: "今日 18:00",
    title: "Paradise Walkerhill 特設デイリー",
    room: "Paradise Walkerhill ソウル",
    reserved: 11,
    capacity: 18,
    buyin: "1,000/2,000 KRW",
    tag: "人気",
  },
  {
    id: "g4",
    city: "台北",
    time: "今日 19:30",
    title: "6BET Poker Club 11,000 GTD",
    room: "6BET Poker Club 台北大巨蛋店",
    reserved: 18,
    capacity: 20,
    buyin: "11,000 TWD",
    tag: "保底10萬",
  },
  {
    id: "g5",
    city: "マニラ",
    time: "今日 20:00",
    title: "Resorts World Manila NLH 100/200",
    room: "Resorts World Manila",
    reserved: 6,
    capacity: 9,
    buyin: "100/200 PHP",
    tag: "締切間近",
  },
  {
    id: "g6",
    city: "台北",
    time: "今日 21:15",
    title: "Win Win Poker 旗艦館 ナイトサテライト",
    room: "Win Win Poker 旗艦館",
    reserved: 4,
    capacity: 10,
    buyin: "3,400 TWD",
    tag: "NOW OPEN",
  },
];

// LIVE NOW 進行中卓ボードデータ
const LIVE_TABLES = [
  {
    id: "l1",
    room: "Metro Card Club マニラ店",
    title: "2/5 NL Cash Table #3",
    level: "レベル 4",
    timeRemaining: "00:14:22",
    cards: ["2♦", "3♥", "A♦", "8♥", "8♣"],
    players: "9人",
  },
  {
    id: "l2",
    room: "Solaire Resort Poker Room",
    title: "5/10 Deepstack Cash #1",
    level: "レベル 2",
    timeRemaining: "01:06:48",
    cards: ["3♠", "9♥", "8♦", "4♥", "Q♠"],
    players: "7人",
  },
  {
    id: "l3",
    room: "Paradise Walkerhill",
    title: "1,000/2,000 KRW Table #5",
    level: "レベル 3",
    timeRemaining: "00:45:10",
    cards: ["9♣", "Q♥", "2♦", "3♦", "T♠"],
    players: "8人",
  },
  {
    id: "l4",
    room: "6BET Poker Club 台北店",
    title: "33,000 TWD ハイローラー",
    level: "レベル 5",
    timeRemaining: "01:39:29",
    cards: ["A♠", "K♣", "Q♥", "J♦", "T♠"],
    players: "9人",
  },
  {
    id: "l5",
    room: "Win Win Poker 旗艦館",
    title: "10,000 GTD Final Table",
    level: "レベル 7",
    timeRemaining: "00:22:15",
    cards: ["K♦", "K♠", "7♣", "2♥", "A♣"],
    players: "6人",
  },
];

// 提携パートナー
const PARTNERS = [
  "Metro Card Club",
  "Solaire Resort",
  "Resorts World Manila",
  "Paradise Walkerhill",
  "6BET Poker Club",
  "Win Win Poker",
  "Showcard Taiwan",
  "POKER QUEST",
  "Hero Poker",
  "ABC Poker Club",
];

// FAQアコーディオンデータ
const FAQS = [
  {
    q: "POKER BANANA とは何ですか？",
    a: "アジア最大級のライブポーカー・プラットフォームです。提携しているポーカールームの卓状況、予約、稼働チェックイン、ポイント獲得をスマートフォン1つでリアルタイムに管理・完結できます。",
  },
  {
    q: "台湾やフィリピンでポーカーの稼働や大会に参加するには？予約はどうしますか？",
    a: "会員登録後、都市や店舗を選んでオンラインで約10秒で予約・申込が完了します。現地会場ではQRコードチェックインでそのままスムーズに着席できます。",
  },
  {
    q: "プレイヤーの利用手数料はかかりますか？",
    a: "基本機能（大会・卓予約、稼働追跡、ポイント獲得、戦績記録）はプレイヤーはすべて無料でご利用いただけます。",
  },
  {
    q: "稼働時間に応じたポイントや還元はどのように計算・反映されますか？",
    a: "チェックイン後の実プレイ時間（休憩時間を除く）が自動集計され、対象店舗の還元率や適用中のプロモーションに応じてリアルタイムにアカウントへポイントが加算されます。",
  },
];

type LpCard = { date?: string; brand?: string; title: string; description: string; image: string };

type PublishedContent = {
  id: string;
  kind: "promo" | "ad";
  title: string;
  summary?: string | null;
  body?: string | null;
  imageKey?: string | null;
  sponsorName?: string | null;
  placement?: string | null;
  displayStart?: string | null;
  createdAt?: string | null;
};

type LpSection = { key: string; label: string; eyebrow: string | null; sortOrder: number };

// 管理者が編集・追加できる表示枠マスタ。取得できない場合の既定値。
const FALLBACK_LP_SECTIONS: LpSection[] = [
  { key: "top_hero", label: "最上部（ヒーロー）", eyebrow: "KEY VISUAL", sortOrder: 0 },
  { key: "sponsor", label: "SNSキャンペーン", eyebrow: "AD SPACE", sortOrder: 1 },
  { key: "topics", label: "トピックス", eyebrow: "TOPICS", sortOrder: 2 },
  { key: "event", label: "イベント", eyebrow: "EVENT", sortOrder: 3 },
  { key: "other", label: "その他", eyebrow: "MORE", sortOrder: 4 },
];

// LPで独自デザインを持つ枠。これ以外（管理者が追加した枠）は汎用セクションで出す。
const LP_BUILTIN_SECTION_KEYS = ["top_hero", "sponsor", "topics", "event", "other"];

// 枠キー → LP内のアンカーID（既存セクションのIDに合わせる）
function lpAnchorId(key: string) {
  if (key === "sponsor") return "campaign";
  if (key === "topics") return "topics";
  if (key === "event") return "event";
  return `section-${key}`;
}

export function HyperPokerLanding() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("ホーム");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // 表示枠（名称・並び順・追加された枠）を取得する
  const [sections, setSections] = useState<LpSection[]>(FALLBACK_LP_SECTIONS);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/content/sections")
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (!cancelled && Array.isArray(rows) && rows.length > 0) setSections(rows);
      })
      .catch(() => {
        // 取得できなければ既定の枠名で表示する
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const sectionLabel = (key: string, fallback: string) =>
    sections.find((section) => section.key === key)?.label ?? fallback;
  const sectionEyebrow = (key: string, fallback: string) =>
    sections.find((section) => section.key === key)?.eyebrow ?? fallback;

  // 管理者が作成・公開したコンテンツ（プロモ/広告）を取得してLP各枠へ反映する
  const [published, setPublished] = useState<PublishedContent[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/content/published")
      .then((r) => (r.ok ? r.json() : []))
      .then((items) => {
        if (!cancelled) setPublished(Array.isArray(items) ? items : []);
      })
      .catch(() => {
        if (!cancelled) setPublished([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const toCard = (it: PublishedContent): LpCard => {
    const raw = it.displayStart || (it.createdAt ? String(it.createdAt).slice(0, 10) : "");
    return {
      date: raw ? raw.replaceAll("-", ".") : "",
      brand: it.sponsorName || "PR",
      title: it.title,
      description: it.summary || it.body || "",
      image: it.imageKey || "/images/poker_hero_bg.png",
    };
  };
  const bySlot = (slot: string): LpCard[] =>
    (published ?? []).filter((i) => (i.placement || "other") === slot).map(toCard);

  // 管理者コンテンツがあればそれを、無ければ従来のプレースホルダーを表示（LPが空にならないように）
  const topicsData: LpCard[] = published && bySlot("topics").length ? bySlot("topics") : PLAYER_HOME_TOPICS;
  const campaignData: LpCard[] = published && bySlot("sponsor").length ? bySlot("sponsor") : PLAYER_HOME_CAMPAIGNS;
  const eventData: LpCard[] = published && bySlot("event").length ? bySlot("event") : PLAYER_HOME_ADS;
  // 管理者が追加した枠（組み込み以外）。コンテンツがある枠だけ汎用セクションで表示する。
  const customSections = sections
    .filter((section) => !LP_BUILTIN_SECTION_KEYS.includes(section.key))
    .map((section) => ({ ...section, cards: bySlot(section.key) }))
    .filter((section) => section.cards.length > 0);

  return (
    <div className="relative min-h-screen bg-[#0B0E11] text-[#E5E7EB] font-sans selection:bg-yellow-500 selection:text-black">
      {/* ─── 1. TOP HEADER ─── */}
      <header className="sticky top-0 z-50 border-b backdrop-blur-md bg-[#0B0E11]/90" style={{ borderColor: BORDER }}>
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          {/* LOGO */}
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full text-[10px] font-black tracking-widest text-black shadow-lg shadow-yellow-500/20" style={{ background: YELLOW }}>
              PB
            </span>
            <div>
              <div className="text-[9px] font-black tracking-[0.2em] text-[#FACC15]">
                POKER BANANA
              </div>
              <div className="text-base font-extrabold tracking-tight text-white" style={headingEn}>
                POKER BANANA PLATFORM
              </div>
            </div>
          </Link>

          {/* RIGHT ACTIONS */}
          <div className="flex items-center gap-3">
            <LanguageMenu />
            {user ? (
              <Link
                href={
                  user.role === "admin"
                    ? "/admin/dashboard"
                    : user.role === "shop_staff"
                    ? "/shop/dashboard"
                    : "/player/home"
                }
                className="rounded-full px-5 py-2 text-xs font-bold text-black transition-transform hover:scale-105 shadow-md shadow-yellow-500/20"
                style={{ background: YELLOW }}
              >
                マイページへ
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden rounded-full border px-4 py-1.5 text-xs font-bold transition-all hover:bg-white/10 sm:block"
                  style={{ borderColor: BORDER, color: INK }}
                >
                  LOGIN / ログイン
                </Link>
                <Link
                  href="/signup"
                  className="rounded-full px-5 py-2 text-xs font-black text-black transition-transform hover:scale-105 shadow-md shadow-yellow-500/20"
                  style={{ background: YELLOW }}
                >
                  SIGN UP / 新規登録
                </Link>
              </>
            )}
          </div>
        </div>

        {/* ─── デザイン選びにあったサブナビゲーション ─── */}
        <div className="border-t bg-black/60 px-4 py-2 overflow-x-auto" style={{ borderColor: `${BORDER}55` }}>
          <div className="mx-auto flex max-w-7xl items-center gap-2">
            {[
              { label: "ホーム", anchor: "" },
              // 表示枠マスタ（管理者が名称・並び・追加を編集できる）から生成する
              ...sections
                .filter((section) => section.key !== "top_hero" && section.key !== "other")
                .map((section) => ({ label: section.label, anchor: lpAnchorId(section.key) })),
              { label: "公式", anchor: "official" },
            ].map(({ label: tab, anchor }) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setActiveTab(tab);
                  if (!anchor) {
                    window.scrollTo({ top: 0, behavior: "smooth" });
                    return;
                  }
                  document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className={`rounded-full px-4 py-1 text-xs font-black transition-all whitespace-nowrap ${
                  activeTab === tab
                    ? "bg-yellow-400 text-black shadow-md shadow-yellow-500/20"
                    : "text-gray-400 hover:text-white hover:bg-white/5"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* ─── 2. HERO SECTION (シームレスフルスクリーンカジノビジュアル) ─── */}
      <section className="relative py-24 lg:py-32 overflow-hidden">
        {/* download.jpg 背景 (フルスクリーンカバー ＋ シームレスフェード) */}
        <div className="absolute inset-0 z-0 pointer-events-none">
          <Image
            src="/images/download.jpg"
            alt="Poker Room Main Background"
            fill
            priority
            className="object-cover object-center brightness-110 contrast-105 scale-105 transition-transform duration-1000"
          />
          {/* 上・中央・下の多段階同化グラデーション */}
          <div className="absolute inset-0 bg-gradient-to-b from-[#0B0E11]/60 via-[#0B0E11]/40 to-[#0B0E11]" />
          <div className="absolute inset-0 bg-radial-gradient from-transparent via-[#0B0E11]/40 to-[#0B0E11]" />
        </div>

        {/* 空間ネオン発光エフェクト */}
        <div className="pointer-events-none absolute -top-40 left-1/2 h-[650px] w-[650px] -translate-x-1/2 rounded-full bg-yellow-500/15 blur-[160px]" />

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center">
            {/* 公式バッジ */}
            <div className="inline-flex items-center gap-2 rounded-full border px-5 py-2 text-xs font-black tracking-widest shadow-2xl shadow-yellow-500/20 backdrop-blur-md" style={{ borderColor: "rgba(250, 204, 21, 0.6)", background: "rgba(15, 18, 22, 0.85)", color: YELLOW }}>
              <span className="h-2 py-0.5 w-2 rounded-full bg-yellow-400 animate-ping" />
              POKER BANANA OFFICIAL PLATFORM
            </div>

            {/* 大見出し */}
            <h1 className="mt-5 sm:mt-8 text-4xl font-black tracking-tight sm:text-5xl lg:text-7xl text-white drop-shadow-2xl leading-tight">
              アジア最大のライブポーカー・プラットフォーム
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base sm:text-lg leading-relaxed text-gray-200 drop-shadow font-medium">
              都市・日付・バイイン帯を選べば、いま予約できる大会がすぐに表示。
              <br className="hidden sm:inline" />
              スマホからオンラインで10秒で席を確保、会場ではそのまま着席できます。
            </p>

            {/* 新規登録 / ログイン 2大アクションボタン */}
            <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4 max-w-md mx-auto">
              <Link
                href="/signup"
                className="w-full sm:w-1/2 text-center rounded-2xl py-4 px-6 text-sm font-black text-black transition-all hover:scale-105 active:scale-95 shadow-2xl shadow-yellow-500/40 border"
                style={{ background: YELLOW, borderColor: YELLOW }}
              >
                新規登録 (SIGN UP)
              </Link>
              <Link
                href="/login"
                className="w-full sm:w-1/2 text-center rounded-2xl py-4 px-6 text-sm font-black text-white transition-all hover:scale-105 active:scale-95 backdrop-blur-xl border hover:bg-white/10 shadow-xl"
                style={{ borderColor: `${YELLOW}aa`, background: "rgba(15, 18, 22, 0.85)" }}
              >
                ログイン (LOGIN)
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ─── 3. REAL-TIME STATS & LIVE NOW (スクリーンショット完全再現 2カラム構造) ─── */}
      <section className="py-16 relative overflow-hidden bg-black/60">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

            {/* 左カラム (7列): REAL-TIME 指標 & 2x2 イエローゴールドカード */}
            <div className="lg:col-span-7 space-y-6">
              <div>
                <p className="text-xs font-black tracking-widest text-[#FACC15] font-mono">
                  REAL-TIME · リアルタイム指標
                </p>
                <h2 className="mt-1 text-2xl sm:text-4xl font-black text-white leading-tight">
                  成長し続けるポーカーネットワーク
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  { num: 41845, label: "プラットフォーム利用者数" },
                  { num: 2021, label: "予約成立した大会数" },
                  { num: 27651, label: "累計予約回数" },
                  { num: 8246156, label: "節約できた待ち時間（秒）" },
                ].map((stat, i) => (
                  <div
                    key={i}
                    className="relative overflow-hidden rounded-3xl border p-6 flex flex-col justify-center min-h-[160px] shadow-2xl transition-all hover:scale-102 hover:border-yellow-400/80"
                    style={{
                      borderColor: "rgba(250, 204, 21, 0.4)",
                      background: "rgba(15, 18, 22, 0.95)",
                      boxShadow: "0 10px 30px -10px rgba(0, 0, 0, 0.5)",
                    }}
                  >
                    <div className="text-3xl sm:text-4xl font-black text-[#FACC15] tabular-nums tracking-tight font-mono drop-shadow">
                      <CountUpNumber endValue={stat.num} />
                    </div>
                    <div className="mt-3 text-xs font-bold text-gray-300">
                      {stat.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 右カラム (5列): LIVE NOW 進行中大会 (高さ固定 ＆ 縦自動スライド MARQUEE) */}
            <div className="lg:col-span-5 space-y-4">
              <div>
                <p className="text-xs font-black tracking-widest text-[#FACC15] font-mono">
                  LIVE NOW · リアルタイム
                </p>
                <h2 className="mt-1 text-2xl font-black text-white" suppressHydrationWarning>
                  <span className="text-[#FACC15]">直近の</span>大会
                </h2>
                <p className="text-[11px] text-gray-400 font-bold mt-0.5">ボードカードはイメージです</p>
              </div>

              {/* 縦自動スライドコンテナ (h-[480px] でクリッピングされ縦無限ループ) */}
              <div className="relative h-[480px] overflow-hidden rounded-3xl border p-2" style={{ borderColor: `${BORDER}bb`, background: "rgba(15, 18, 22, 0.85)" }}>
                <div className="animate-marquee-vertical space-y-3 py-1">
                  {[...LIVE_TABLES, ...LIVE_TABLES, ...LIVE_TABLES].map((table, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border p-4 shadow-lg transition-all hover:border-yellow-400/80"
                      style={{ borderColor: "rgba(255,255,255,0.08)", background: "rgba(20, 24, 30, 0.95)" }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 truncate">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-yellow-400/10 text-yellow-400 text-xs font-black border border-yellow-400/20">
                            ♠️
                          </span>
                          <div className="truncate">
                            <div className="text-[10px] font-bold text-gray-400 truncate">{table.room}</div>
                            <div className="text-xs font-black text-white truncate">{table.title}</div>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full px-2 py-0.5 text-[9px] font-extrabold bg-white/10 text-gray-300">
                          {table.level}
                        </span>
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t pt-2.5" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
                        <div>
                          <span className="text-[9px] text-gray-400 block font-bold">終了予定</span>
                          <span className="font-mono text-xs font-black text-white">{table.timeRemaining}</span>
                        </div>

                        {/* ボードカード */}
                        <div className="flex gap-1">
                          {table.cards.slice(0, 3).map((card, cIdx) => (
                            <span key={cIdx} className="rounded border px-1.5 py-0.5 text-[10px] font-black bg-white text-black font-mono shadow">
                              {card}
                            </span>
                          ))}
                        </div>

                        <div className="text-right">
                          <span className="text-xs font-black text-white">{table.players}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* ─── 4. トピックス (横スライド Marquee & 画像カード) ─── */}
      <section id="topics" className="scroll-mt-28 py-12 overflow-hidden">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 mb-6 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-black tracking-widest text-[#FACC15]">
              {sectionEyebrow("topics", "TOPICS")} · 最新ニュース
            </p>
            <h2 className="text-xl font-black text-white sm:text-2xl mt-0.5">{sectionLabel("topics", "トピックス")}</h2>
          </div>
          <span className="text-xs font-bold text-yellow-400">{topicsData.length}件</span>
        </div>

        <div className="relative flex w-full overflow-hidden">
          <div className="animate-marquee flex shrink-0 items-center gap-5 whitespace-nowrap py-2">
            {[...topicsData, ...topicsData, ...topicsData, ...topicsData].map((topic, idx) => (
              <div key={idx} className="w-64 shrink-0 rounded-2xl border overflow-hidden shadow-xl transition-all hover:border-yellow-400/60 hover:scale-102" style={{ borderColor: BORDER, background: "rgba(20, 23, 28, 0.9)" }}>
                <div className="relative h-32 overflow-hidden">
                  <Image src={topic.image} alt={topic.title} fill className="object-cover object-center" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
                  <div className="absolute bottom-2 left-3 right-3">
                    <span className="text-[10px] font-black text-yellow-400">{topic.date}</span>
                    <h3 className="text-sm font-black text-white leading-snug truncate">{topic.title}</h3>
                  </div>
                </div>
                <div className="p-3 whitespace-normal">
                  <p className="text-xs text-gray-400 leading-relaxed line-clamp-2">{topic.description}</p>
                  <div className="mt-3 text-right text-xs font-black text-yellow-400 hover:underline">開く ›</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── 5. SNSキャンペーン (横スライド Marquee & 画像カード) ─── */}
      <section id="campaign" className="scroll-mt-28 py-12 overflow-hidden">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 mb-6 flex items-center gap-3">
          <span className="rounded-full px-3 py-1 text-xs font-black text-black" style={{ background: YELLOW }}>
            キャンペーン
          </span>
          <h2 className="text-xl font-black text-white sm:text-2xl">{sectionLabel("sponsor", "SNSキャンペーン")}</h2>
        </div>

        <div className="relative flex w-full overflow-hidden">
          <div className="animate-marquee flex shrink-0 items-center gap-5 whitespace-nowrap py-2">
            {[...campaignData, ...campaignData, ...campaignData, ...campaignData, ...campaignData].map((item, idx) => (
              <div key={idx} className="w-64 shrink-0 rounded-2xl border overflow-hidden shadow-xl transition-all hover:border-yellow-400/60" style={{ borderColor: BORDER, background: "rgba(20, 23, 28, 0.9)" }}>
                <div className="relative h-28 overflow-hidden">
                  <Image src={item.image} alt={item.title} fill className="object-cover object-center" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
                  <div className="absolute bottom-2 left-3 right-3">
                    <h3 className="text-sm font-black text-white leading-snug truncate">{item.title}</h3>
                  </div>
                </div>
                <div className="p-3 whitespace-normal">
                  <p className="text-xs text-gray-400 leading-relaxed line-clamp-2">{item.description}</p>
                  <span className="mt-2 block text-[10px] font-bold text-gray-500">{item.date}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── 6. イベント・広告 (横スライド Marquee & タイアップ枠) ─── */}
      <section id="event" className="scroll-mt-28 py-12 overflow-hidden">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 mb-6 flex items-center justify-between">
          <span className="rounded-full px-3 py-1 text-xs font-black text-white border" style={{ borderColor: `${YELLOW}66`, background: "rgba(250,204,21,0.1)" }}>
            {sectionLabel("event", "イベント")}
          </span>
          <span className="text-xs font-bold text-gray-400">広告</span>
        </div>

        <div className="relative flex w-full overflow-hidden">
          <div className="animate-marquee flex shrink-0 items-center gap-5 whitespace-nowrap py-2">
            {[...eventData, ...eventData, ...eventData, ...eventData, ...eventData].map((item, idx) => (
              <div key={idx} className="w-64 shrink-0 rounded-2xl border overflow-hidden shadow-xl transition-all hover:border-yellow-400/60" style={{ borderColor: BORDER, background: "rgba(20, 23, 28, 0.9)" }}>
                <div className="relative h-32 overflow-hidden">
                  <Image src={item.image} alt={item.title} fill className="object-cover object-center" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
                  <div className="absolute top-2 left-2">
                    <span className="rounded px-2 py-0.5 text-[10px] font-black text-black" style={{ background: YELLOW }}>
                      広告
                    </span>
                  </div>
                  <div className="absolute bottom-2 left-3 right-3">
                    <span className="text-[10px] font-black text-yellow-400">{item.brand}</span>
                    <h3 className="text-sm font-black text-white leading-snug truncate">{item.title}</h3>
                  </div>
                </div>
                <div className="p-3 whitespace-normal">
                  <p className="text-xs text-gray-400 leading-relaxed line-clamp-2">{item.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>



      {/* ─── 7. 管理者が追加した表示枠（コンテンツがある枠だけ表示） ─── */}
      {customSections.map((section) => (
        <section key={section.key} id={lpAnchorId(section.key)} className="scroll-mt-28 py-12">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="mb-6 flex items-end justify-between gap-4">
              <div>
                {section.eyebrow && (
                  <p className="text-[10px] font-black tracking-widest text-[#FACC15]">{section.eyebrow}</p>
                )}
                <h2 className="mt-0.5 text-xl font-black text-white sm:text-2xl">{section.label}</h2>
              </div>
              <span className="text-xs font-bold text-yellow-400">{section.cards.length}件</span>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {section.cards.map((card, idx) => (
                <div
                  key={`${section.key}-${idx}`}
                  className="overflow-hidden rounded-2xl border shadow-xl transition-all hover:border-yellow-400/60"
                  style={{ borderColor: BORDER, background: "rgba(20, 23, 28, 0.9)" }}
                >
                  <div className="relative h-36 overflow-hidden">
                    <Image src={card.image} alt={card.title} fill className="object-cover object-center" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
                    <div className="absolute bottom-2 left-3 right-3">
                      {card.date && <span className="text-[10px] font-black text-yellow-400">{card.date}</span>}
                      <h3 className="truncate text-sm font-black leading-snug text-white">{card.title}</h3>
                    </div>
                  </div>
                  <div className="p-3">
                    <p className="line-clamp-2 text-xs leading-relaxed text-gray-400">{card.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      ))}

      {/* ─── 8. PARTNERS MARQUEE TICKER ─── */}
      <section className="py-6 overflow-hidden bg-black/40">
        <div className="flex items-center gap-2 px-6 mb-3 mx-auto max-w-7xl">
          <span className="text-[10px] font-black tracking-widest text-[#FACC15]">PARTNER CLUBS</span>
          <span className="h-px flex-1 bg-white/10" />
        </div>
        <div className="relative flex w-full overflow-hidden">
          <div className="animate-marquee flex shrink-0 items-center gap-6 whitespace-nowrap py-2">
            {[...PARTNERS, ...PARTNERS, ...PARTNERS].map((p, i) => (
              <span key={i} className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-5 py-2 text-xs font-extrabold text-white shadow-sm transition-all hover:border-yellow-400/60" style={{ borderColor: BORDER, background: "rgba(20,23,28,0.85)" }}>
                <span className="text-yellow-400">♠️</span>
                <span className="whitespace-nowrap">{p}</span>
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ─── 9. 5大特徴 SECTIONS (01〜05) WITH IMAGE MOCKUP ─── */}
      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-20">
          {[
            {
              no: "01",
              title: "即予約、クラブをまたいだ補欠も逃さない",
              desc: "スマホで30秒で大会を選び、QRでチェックイン、卓状況はリアルタイム同期。対応クラブは自動同期、未対応クラブも基本情報を表示。対応店舗は順次拡大中。",
              tags: ["地図でクラブ検索", "リアルタイム卓状況", "補欠リスト同期", "プッシュ通知"],
              image: "/images/poker_app_booking.png",
            },
            {
              no: "02",
              title: "残高一覧、参加費・ポイント・チケットが一目で",
              desc: "アプリで各クラブの保有状況をいつでも確認 — 前払い参加費、アクティビティポイント、未使用チケットを一画面で。カウンターに聞いたり記録を探す必要はありません。クラブをまたいだ保有も同じアカウントに集約。",
              tags: ["前払い参加費", "アクティビティポイント", "未使用チケット", "全クラブ横断"],
              image: "/images/poker_app_balance.png",
            },
            {
              no: "03",
              title: "戦績記録、都市をまたいでワンタップ生成",
              desc: "バイイン / キャッシュ / ファイナルテーブル、ROI を自動精算。プラットフォーム外のプライベートゲームも bankroll ツールで手動記録が可能。アジア各クラブで同じプロフィールが付いてまわり、出資デッキや履歴にはシェアリンクをそのまま。",
              tags: ["クラブ横断で集計", "ROI 分析", "手動 Bankroll 記録", "グラフ自動生成"],
              image: "/images/poker_app_analytics.png",
            },
            {
              no: "04",
              title: "ハンドリプレイ、一手ずつ完全再現",
              desc: "プリフロップからリバーまでの各アクション、ポットの変化、最終ボードを一枚の画像で再現。セッション後の振り返り、判断の検討、重要ハンドの共有まで一目瞭然。",
              tags: ["ストリート再生", "アクションとポット", "最終ボード", "ワンタップ共有"],
              image: "/images/poker_app_handreplay.png",
            },
            {
              no: "05",
              title: "ランキング、出資者や見込みの生徒に見せられる",
              desc: "月間 / 年間リーダーボード、アジア・都市別ランキングを PBP（Poker Banana Points）で集計、戦績は公開検証可能。スポンサー探し・生徒募集・個人ブランディングに、POKER BANANA プロフィールはあなたのポーカー版 LinkedIn。",
              tags: ["公開戦績", "出資者フレンドリー", "生徒募集", "ソーシャルプルーフ"],
              image: "/images/poker_app_leaderboard.png",
            },
          ].map((item, idx) => (
            <div key={idx} className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-center">
              <div className="lg:col-span-6 space-y-4">
                <div className="text-4xl font-black text-yellow-400 font-mono tracking-wider">{item.no}</div>
                <h3 className="text-2xl font-black text-white sm:text-3xl leading-snug">{item.title}</h3>
                <p className="text-sm text-gray-300 leading-relaxed">{item.desc}</p>
                <div className="flex flex-wrap gap-2 pt-2">
                  {item.tags.map((t, i) => (
                    <span key={i} className="rounded-full border px-3 py-1 text-xs font-bold text-yellow-300 shadow-sm" style={{ borderColor: `${YELLOW}55`, background: YELLOW_MUTED }}>
                      ✓ {t}
                    </span>
                  ))}
                </div>
              </div>
              <div className="lg:col-span-6 flex justify-center">
                <div className="relative aspect-square w-full max-w-sm overflow-hidden rounded-3xl border p-4 shadow-2xl shadow-yellow-500/15 transition-all hover:scale-105 hover:border-yellow-400/70" style={{ borderColor: `${YELLOW}55`, background: "rgba(20,23,28,0.85)" }}>
                  <Image
                    src={item.image}
                    alt={`POKER BANANA Feature ${item.no}`}
                    fill
                    className="object-cover object-center rounded-2xl"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ─── 10. FAQ ACCORDION ─── */}
      <section className="py-14">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <div className="text-center mb-10">
            <p className="text-[10px] font-black tracking-widest text-[#FACC15]">FAQ · よくある質問</p>
            <h2 className="mt-1 text-2xl font-black text-white sm:text-3xl">
              POKER BANANA に関するご質問
            </h2>
          </div>

          <div className="space-y-3">
            {FAQS.map((faq, i) => (
              <div key={i} className="rounded-2xl border overflow-hidden transition-all" style={{ borderColor: BORDER, background: "rgba(20,23,28,0.6)" }}>
                <button
                  type="button"
                  data-allow-wrap="true"
                  onClick={() => setOpenFaq(openFaq === i ? null : i)}
                  className="flex w-full min-w-0 items-center justify-between gap-3 p-5 text-left text-sm font-extrabold text-white hover:text-yellow-400"
                >
                  <span className="min-w-0 whitespace-normal break-words">{faq.q}</span>
                  <span className="shrink-0 text-base font-mono">{openFaq === i ? "−" : "+"}</span>
                </button>
                {openFaq === i && (
                  <div className="px-5 pb-5 text-xs leading-relaxed text-gray-400 border-t pt-3" style={{ borderColor: `${BORDER}44` }}>
                    {faq.a}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── 11. FOOTER & ナビゲーション ─── */}
      <footer id="official" className="scroll-mt-28 py-12 bg-black text-center text-xs text-gray-400">
        <div className="mx-auto max-w-7xl px-4 space-y-6">
          <div className="text-[11px] font-black text-yellow-400">ナビゲーション</div>
          <div className="flex flex-wrap justify-center gap-2">
            {[
              { name: "ホーム", href: "/" },
              // 表示枠マスタから生成（管理者が名称・並び・追加を編集できる）
              ...sections
                .filter((section) => section.key !== "top_hero" && section.key !== "other")
                .map((section) => ({ name: section.label, href: `#${lpAnchorId(section.key)}` })),
              { name: "公式", href: "/" },
              { name: "新規登録", href: "/signup" },
              { name: "ログイン", href: "/login" },
              { name: "プレイヤーホーム", href: "/player/home" },
              { name: "店舗ダッシュボード", href: "/shop/dashboard" },
            ].map((item) => (
              <Link
                key={item.name}
                href={item.href}
                className="rounded-full px-4 py-1.5 text-xs font-bold border transition-all hover:bg-yellow-400 hover:text-black"
                style={{ borderColor: `${YELLOW}55`, color: "#E5E7EB" }}
              >
                {item.name}
              </Link>
            ))}
          </div>

          <div className="flex flex-wrap justify-center gap-3" aria-label="Poker Banana social media">
            {[
              {
                name: "LINEはこちら",
                href: "https://line.me/R/ti/p/@282qvjvq?ts=04172359&oat_content=url",
                icon: "https://cdn.simpleicons.org/line/FACC15",
              },
              {
                name: "Xはこちら",
                href: "https://x.com/pokerbananaoffi?s=20",
                icon: "https://cdn.simpleicons.org/x/FACC15",
              },
            ].map((item) => (
              <a
                key={item.name}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-w-36 items-center justify-center gap-2 rounded-full border px-5 py-2.5 text-xs font-black text-gray-100 transition-colors hover:border-yellow-400 hover:bg-yellow-400/10 hover:text-yellow-300"
                style={{ borderColor: `${YELLOW}55` }}
              >
                <Image src={item.icon} alt="" width={18} height={18} unoptimized aria-hidden="true" />
                <span>{item.name}</span>
              </a>
            ))}
          </div>

          <p className="max-w-xl mx-auto text-xs text-gray-400 leading-relaxed pt-2">
            banana 海外ポーカールームのプレイ時間を、宿泊や食事券へ変えるモバイル特化リワードLP。
          </p>

          <p className="pt-4 text-gray-500">© 2026 POKER BANANA. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
