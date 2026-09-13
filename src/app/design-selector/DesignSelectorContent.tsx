"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import Link from "next/link";
import Image from "next/image";

/* ─────────────────────────── Types ─────────────────────────── */

type ScreenId = "home" | "playerHome" | "tools" | "login" | "admin" | "shop";

type DesignSystem = {
  id: string;
  number: string;
  name: string;
  shortName: string;
  description: string;
  bestFor: string;
  tags: [string, string, string];
  bg: string;
  surface: string;
  surfaceRaised: string;
  text: string;
  muted: string;
  accent: string;
  accent2: string;
  border: string;
  radius: number;
  shadow: string;
  chrome: "bar" | "floating" | "rail" | "minimal" | "utility";
  treatment: "editorial" | "cards" | "outline" | "glass" | "terminal";
  density: "compact" | "balanced" | "comfortable";
  pattern: "none" | "grid" | "scan" | "glow" | "stripe";
  table: "heritage" | "signal" | "precision" | "lounge" | "outline";
  buttonShape: "pill" | "sharp" | "soft" | "3d" | "glow" | "notch";
  navPosition: "top-bar" | "bottom-tab" | "floating-pill" | "sidebar" | "split-header";
  layoutStructure: "hero-card" | "grid-dashboard" | "timeline" | "editorial-stream" | "compact-metrics" | "social-feed";
};

/* ─────────────────────────── 10 Designs ─────────────────────────── */

const DESIGNS: DesignSystem[] = [
  {
    id: "hyper-gold", number: "01", name: "Hyper Gold", shortName: "HYPER GOLD",
    description: "POKER BANANAのような黒い舞台に、王道のゴールドを一本通す案。大きな見出しと情報カードが最も映える本命。",
    bestFor: "ブランドの第一候補・ホーム画面", tags: ["王道ゴールド", "黒ベース", "本命"],
    bg: "#050505", surface: "#0D0D0D", surfaceRaised: "#171717",
    text: "#FFFDF2", muted: "#A7A28F", accent: "#F5C542", accent2: "#FFE58A",
    border: "#39321A", radius: 6, shadow: "0 12px 35px rgba(245,197,66,.12)",
    chrome: "bar", treatment: "editorial", density: "balanced", pattern: "none",
    table: "heritage", buttonShape: "notch", navPosition: "top-bar", layoutStructure: "hero-card",
  },
  {
    id: "lemon-signal", number: "02", name: "Lemon Signal", shortName: "LEMON SIGNAL",
    description: "レモンイエローを通知・進行・稼働中のシグナルに使う高視認性案。黒との明度差が最も大きい。",
    bestFor: "リアルタイム監視・店舗フロア", tags: ["レモン", "高視認性", "ライブ"],
    bg: "#060606", surface: "#101010", surfaceRaised: "#1B1B1B",
    text: "#FFFFF0", muted: "#A3A38E", accent: "var(--tone-warning-ink)", accent2: "#FEF08A",
    border: "#3D3A18", radius: 3, shadow: "0 8px 28px rgba(253,224,71,.1)",
    chrome: "utility", treatment: "terminal", density: "compact", pattern: "scan",
    table: "signal", buttonShape: "sharp", navPosition: "top-bar", layoutStructure: "compact-metrics",
  },
  {
    id: "poker-yellow", number: "03", name: "Poker Yellow", shortName: "POKER YELLOW",
    description: "トランプのチップとテーブル照明を思わせる標準イエロー。カード、残高、ポイントの視線誘導に強い案。",
    bestFor: "ポイント・決済・残高確認", tags: ["チップ色", "決済", "見やすい"],
    bg: "#080808", surface: "#121212", surfaceRaised: "#202020",
    text: "#FFFCE8", muted: "#AAA58D", accent: "var(--accent)", accent2: "var(--tone-warning-ink)",
    border: "#403817", radius: 8, shadow: "0 10px 30px rgba(250,204,21,.11)",
    chrome: "floating", treatment: "cards", density: "balanced", pattern: "glow",
    table: "heritage", buttonShape: "soft", navPosition: "floating-pill", layoutStructure: "grid-dashboard",
  },
  {
    id: "amber-club", number: "04", name: "Amber Club", shortName: "AMBER CLUB",
    description: "琥珀色の照明を落とした会場のような落ち着き。長時間使っても刺激が強すぎない大人向けの案。",
    bestFor: "VIP・ホテル・長時間閲覧", tags: ["琥珀", "落ち着き", "VIP"],
    bg: "#080604", surface: "#14100A", surfaceRaised: "#211A0E",
    text: "#FFF8E1", muted: "#B8A987", accent: "#F59E0B", accent2: "var(--tone-warning-ink)",
    border: "#493313", radius: 12, shadow: "0 14px 40px rgba(245,158,11,.12)",
    chrome: "minimal", treatment: "editorial", density: "comfortable", pattern: "stripe",
    table: "lounge", buttonShape: "soft", navPosition: "split-header", layoutStructure: "editorial-stream",
  },
  {
    id: "casino-gold", number: "05", name: "Casino Gold", shortName: "CASINO GOLD",
    description: "金属的なカジノゴールドと太い罫線。大会・ランキング・キャンペーンをイベントらしく見せる案。",
    bestFor: "大会・ランキング・キャンペーン", tags: ["カジノ", "大会", "高級感"],
    bg: "#040404", surface: "#0F0F0F", surfaceRaised: "#1A1A1A",
    text: "#FFFBEA", muted: "#A59B7D", accent: "#EAB308", accent2: "var(--tone-warning-ink)",
    border: "#4A3D11", radius: 4, shadow: "0 10px 30px rgba(234,179,8,.13)",
    chrome: "bar", treatment: "outline", density: "compact", pattern: "grid",
    table: "precision", buttonShape: "sharp", navPosition: "top-bar", layoutStructure: "grid-dashboard",
  },
  {
    id: "electric-yellow", number: "06", name: "Electric Yellow", shortName: "ELECTRIC",
    description: "電光イエローを細いラインと進捗バーに限定して使う、テック寄りで軽快な案。",
    bestFor: "稼働タイマー・進捗・通知", tags: ["電光", "テック", "進捗"],
    bg: "#050505", surface: "#0B0B0B", surfaceRaised: "#141414",
    text: "#F7F7E8", muted: "#9B9B83", accent: "#FFE600", accent2: "#FFF59D",
    border: "#3B3B12", radius: 2, shadow: "0 0 25px rgba(255,230,0,.12)",
    chrome: "rail", treatment: "outline", density: "compact", pattern: "scan",
    table: "precision", buttonShape: "glow", navPosition: "sidebar", layoutStructure: "compact-metrics",
  },
  {
    id: "saffron-editorial", number: "07", name: "Saffron Editorial", shortName: "SAFFRON EDIT",
    description: "サフランの深みと余白を活かしたエディトリアル案。HyperPokerの読み物・プロフィール面を参考にした構成。",
    bestFor: "プロモ記事・ニュース・プロフィール", tags: ["サフラン", "記事", "余白"],
    bg: "#090806", surface: "#13110C", surfaceRaised: "#201B10",
    text: "#FFF7D6", muted: "#ADA180", accent: "#DFAE24", accent2: "#F6D365",
    border: "#423512", radius: 0, shadow: "none",
    chrome: "minimal", treatment: "editorial", density: "comfortable", pattern: "none",
    table: "outline", buttonShape: "sharp", navPosition: "split-header", layoutStructure: "editorial-stream",
  },
  {
    id: "champagne-black", number: "08", name: "Champagne Black", shortName: "CHAMPAGNE",
    description: "シャンパンイエローを淡く光らせ、黒の面積を大きく取るラグジュアリー案。",
    bestFor: "プレミアム会員・高級感", tags: ["シャンパン", "静けさ", "上品"],
    bg: "#050505", surface: "#11100D", surfaceRaised: "#1D1A13",
    text: "#FFF9E8", muted: "#B2A98F", accent: "#F8D568", accent2: "#FFF0B3",
    border: "#514323", radius: 16, shadow: "0 16px 45px rgba(248,213,104,.12)",
    chrome: "floating", treatment: "glass", density: "balanced", pattern: "glow",
    table: "lounge", buttonShape: "pill", navPosition: "floating-pill", layoutStructure: "hero-card",
  },
  {
    id: "chartreuse-live", number: "09", name: "Chartreuse Live", shortName: "CHARTREUSE LIVE",
    description: "黄色とライムの間を攻めたライブ感のある案。空席・稼働中・通知の状態を瞬時に拾える。",
    bestFor: "フロア状況・ライブデータ", tags: ["ライム", "ライブ", "状態表示"],
    bg: "#050605", surface: "#0D100B", surfaceRaised: "#161D10",
    text: "#F7FFE8", muted: "#9BA887", accent: "#DFFF00", accent2: "#EEFF8A",
    border: "#35400E", radius: 6, shadow: "0 10px 30px rgba(223,255,0,.1)",
    chrome: "utility", treatment: "terminal", density: "compact", pattern: "grid",
    table: "signal", buttonShape: "notch", navPosition: "top-bar", layoutStructure: "grid-dashboard",
  },
  {
    id: "acid-lime", number: "10", name: "Acid Lime", shortName: "ACID LIME",
    description: "ネオン寄りの黄緑を大胆なCTAに使う攻めの案。若いプレイヤーとSNS拡散を意識した強い個性。",
    bestFor: "新規獲得・SNS・キャンペーン", tags: ["ネオン", "拡散", "大胆"],
    bg: "#030403", surface: "#0A0D08", surfaceRaised: "#141A0D",
    text: "#F6FFE8", muted: "#99A884", accent: "#C6F000", accent2: "#E8FF72",
    border: "#33400D", radius: 10, shadow: "0 12px 38px rgba(198,240,0,.15)",
    chrome: "floating", treatment: "cards", density: "comfortable", pattern: "glow",
    table: "signal", buttonShape: "3d", navPosition: "bottom-tab", layoutStructure: "social-feed",
  },
];

/* Mobile screens */
const MOBILE_SCREENS: { id: ScreenId; label: string; short: string }[] = [
  { id: "playerHome", label: "プレイヤーホーム", short: "PLAYER" },
  { id: "home", label: "ホーム", short: "HOME" },
  { id: "tools", label: "ツール", short: "TOOLS" },
  { id: "login", label: "ログイン", short: "LOGIN" },
];

/* PC screens */
const PC_SCREENS: { id: ScreenId; label: string; short: string }[] = [
  { id: "admin", label: "管理者画面", short: "ADMIN" },
  { id: "shop", label: "店舗画面", short: "SHOP" },
];

/* ─────────────────────────── Utilities ─────────────────────────── */

function alpha(hex: string, opacity: number) {
  if (!hex.startsWith("#") || (hex.length !== 7 && hex.length !== 4)) return hex;
  const n = hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
  const v = Number.parseInt(n.slice(1), 16);
  return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${opacity})`;
}

function btnR(d: DesignSystem): string {
  const s = d.buttonShape;
  if (s === "pill") return "9999px";
  if (s === "sharp") return "0px";
  if (s === "soft" || s === "3d") return "14px";
  if (s === "glow") return "16px";
  if (s === "notch") return "4px";
  return `${d.radius}px`;
}

function card(d: DesignSystem, raised = false): CSSProperties {
  return {
    background: raised ? d.surfaceRaised : d.surface,
    border: `1px solid ${d.border}`,
    borderRadius: `${Math.max(d.radius, 6)}px`,
  };
}

function pill(d: DesignSystem, active: boolean): CSSProperties {
  return {
    background: active ? alpha(d.accent, 0.15) : "transparent",
    border: `1.5px solid ${active ? d.accent : alpha(d.text, 0.28)}`,
    borderRadius: "9999px",
    color: active ? d.accent : d.text,
    fontWeight: 700, fontSize: "12px", padding: "6px 16px", whiteSpace: "nowrap" as const,
  };
}

/* ─────────────────────────── Data ─────────────────────────── */

const CLUBS = [
  {
    name: "Metro Card Club",
    short: "MC",
    image: "/promo/casino-metro-card.png",
    badge: "01",
    location: "Makati, Manila",
    country: "🇵🇭",
    tables: 12,
  },
  {
    name: "Solaire Poker Room",
    short: "SL",
    image: "/promo/casino-solaire.png",
    badge: "02",
    location: "Parañaque, Manila",
    country: "🇵🇭",
    tables: 18,
  },
  {
    name: "Resorts World Manila",
    short: "RW",
    image: "/promo/casino-resorts-world.png",
    badge: "03",
    location: "Pasay, Manila",
    country: "🇵🇭",
    tables: 15,
  },
  {
    name: "Paradise Walkerhill",
    short: "PW",
    image: "/promo/casino-paradise.png",
    badge: "04",
    location: "Gwangjin, Seoul",
    country: "🇰🇷",
    tables: 10,
  },
];

const TOURNAMENTS = [
  { time: "14:30", zone: "Manila Time", name: "[NLH Daily] 2/5 NL", venue: "Metro Card Club", buyin: "$300", seats: 22, maxSeats: 18 },
  { time: "15:00", zone: "Manila Time", name: "[NLH Turbo] $1,200 GTD", venue: "Solaire Poker Room", buyin: "$1,200", seats: 14, maxSeats: 20 },
  { time: "16:00", zone: "Manila Time", name: "[PLO] $2,000 GTD", venue: "Resorts World Manila", buyin: "$2,000", seats: 8, maxSeats: 16 },
  { time: "19:00", zone: "Seoul Time", name: "[主賽事] $3,400 GTD", venue: "Paradise Casino Walkerhill", buyin: "$3,400", seats: 24, maxSeats: 30 },
];

const TOOLS = [
  { icon: "💰", title: "バンクロール", desc: "トーナメントを手動で記録し、累計の収支と ROI を確認できます", section: "記録と振り返り", bg1: "#276749", bg2: "#48BB78" },
  { icon: "▶", title: "ハンドリプレイヤー", desc: "ハンドを記録・再生して、1つ1つの判断を振り返ります", section: "記録と振り返り", bg1: "#2B6CB0", bg2: "#63B3ED" },
  { icon: "🃏", title: "テキサスホールデム エクイティ計算ツール", desc: "2〜5人のモンテカルロシミュレーション", section: "計算ツール", bg1: "#553C9A", bg2: "#9F7AEA" },
  { icon: "📊", title: "スコアプールオッズ計算ツール", desc: "コールが有利かどうかを判断します", section: "計算ツール", bg1: "#2D3748", bg2: "#718096" },
  { icon: "📈", title: "バリアンス計算ツール", desc: "長期的な収支、ダウンスイングをシミュレーション", section: "計算ツール", bg1: "#22543D", bg2: "#68D391" },
];

const PLAYER_HOME_TOPICS = [
  {
    title: "マニラ春キャンペーン 2026",
    date: "2026.05.11",
    description: "特定レート稼働で最大 +500pt。期間中に2/5 NLで通算10時間プレイ達成でボーナス加算。",
    image: "/promo/casino-metro-card.png",
  },
  {
    title: "ソウル渡航サポート",
    date: "2026.05.31",
    description: "往復航空券＋宿泊をポイントでプレゼント。韓国 Paradise Walkerhill で稼働開始。",
    image: "/promo/casino-paradise.png",
  },
  {
    title: "Solaire ハイローラー招待",
    date: "2026.06.15",
    description: "Solaire Poker Room で$5/10以上を50時間達成でVIPラウンジ＆宿泊をご招待。",
    image: "/promo/casino-solaire.png",
  },
  {
    title: "RWM サマーシリーズ",
    date: "2026.07.01",
    description: "Resorts World Manila 夏季限定トーナメントシリーズ。参加費の20%をポイント還元。",
    image: "/promo/casino-resorts-world.png",
  },
  {
    title: "Newport リゾートステイ",
    date: "2026.07.20",
    description: "累計100時間プレイ達成でNewport World Resorts 2泊3日宿泊券プレゼント。",
    image: "/promo/newport-resort.jpeg",
  },
  {
    title: "Prime Poker 新店OPEN記念",
    date: "2026.08.01",
    description: "Prime Poker Club 新店オープン記念。初回稼働で500ptボーナス＆レーキバック50%。",
    image: "/promo/prime-poker-club.jpeg",
  },
];

const PLAYER_HOME_CAMPAIGNS = [
  {
    title: "週末限定 レーキバック30%",
    date: "2026.05.11",
    description: "2/5 NL以上で金〜日の稼働に対し、通常の1.3倍のレーキバックを還元。",
    image: "/promo/manila-low-rate.jpeg",
  },
  {
    title: "新規プレイヤー登録ボーナス",
    date: "2026.05.11",
    description: "仮登録から30日以内にプロモ申込＆初プレイ達成で3,000ポイントプレゼント。",
    image: "/promo/monkey-jackpot.jpeg",
  },
  {
    title: "SNS投稿キャンペーン",
    date: "2026.06.01",
    description: "#PokerBanana をつけて投稿で毎月抽選5名に1,000ptプレゼント。",
    image: "/promo/monkey-standup.jpeg",
  },
];

const PLAYER_HOME_ADS = [
  {
    brand: "JOPT",
    title: "JOPT Manila 2026 タイアップ",
    description: "アジア最大級のライブトーナメントシリーズ JOPT Manila 2026 とのタイアップ広告枠。",
    image: "/promo/casino-resorts-world.png",
  },
  {
    brand: "APT",
    title: "APT Taipei 2026",
    description: "APT Taipei 2026 の開催・サテライトへの導線を提供。",
    image: "/promo/casino-metro-card.png",
  },
  {
    brand: "POKER QUEST",
    title: "POKER QUEST 公式",
    description: "ポーカーアミューズメント POKER QUEST との連携企画を紹介。",
    image: "/promo/casino-solaire.png",
  },
];

/* ─────────────────────────── Shared Components ─────────────────────────── */

function BottomTabNav({ d, active }: { d: DesignSystem; active: ScreenId }) {
  const tabs: { id: ScreenId; svg: ReactNode; label: string }[] = [
    { id: "home", label: "ホーム", svg: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg> },
    { id: "playerHome", label: "プレイヤー", svg: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-3.866 3.134-7 7-7h2c3.866 0 7 3.134 7 7"/></svg> },
    { id: "tools", label: "ツール", svg: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg> },
    { id: "login", label: "ログイン", svg: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg> },
  ];
  return (
    <nav className="flex items-center justify-around border-t px-1" style={{ background: d.surface, borderTopColor: d.border, paddingTop: 8, paddingBottom: 10 }}>
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <div key={tab.id} className="flex flex-col items-center gap-1 px-3">
            <div style={{ color: isActive ? d.accent : alpha(d.text, 0.6) }}>{tab.svg}</div>
            <span className="font-bold" style={{ color: isActive ? d.accent : alpha(d.text, 0.6), fontSize: "10px" }}>{tab.label}</span>
          </div>
        );
      })}
    </nav>
  );
}

const HERO_SLIDES = [
  { title: "今、どの席に空きがありますか？", subtitle: "スマホで一括予約、会場での待ち時間を減らせます" },
  { title: "今夜の予定を先に確認", subtitle: "トーナメント・イベント・配信を一覧でチェック" },
  { title: "ポイント管理をシンプルに", subtitle: "予約・入場・受け取りを一つの画面で確認" },
];

function HeroBanner({ d }: { d: DesignSystem }) {
  const [slideIndex, setSlideIndex] = useState(0);
  const totalSlides = HERO_SLIDES.length;

  useEffect(() => {
    const timer = setInterval(() => {
      setSlideIndex((i) => (i + 1) % HERO_SLIDES.length);
    }, 4500);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="mx-4 mt-3">
      <div className="relative overflow-hidden" style={{ ...card(d, true), background: `linear-gradient(135deg, ${alpha(d.accent, 0.15)}, ${alpha(d.accent, 0.05)})`, padding: "20px 20px 16px" }}>
        <div className="flex items-center gap-2 mb-3">
          <div className="flex h-8 w-8 items-center justify-center text-[11px] font-black" style={{ background: d.accent, borderRadius: 6, color: "#000" }}>PB</div>
          <span className="text-[14px] font-black" style={{ color: d.text }}>PokerBanana</span>
        </div>
        <div className="overflow-hidden">
          <div
            className="flex transition-transform duration-500"
            style={{
              width: `${totalSlides * 100}%`,
              transform: `translateX(-${slideIndex * (100 / totalSlides)}%)`,
            }}
          >
            {HERO_SLIDES.map((slide, idx) => (
              <div
                key={`${slide.title}-${idx}`}
                className="shrink-0"
                style={{ width: `${100 / totalSlides}%` }}
              >
                <div className="text-[22px] font-black leading-tight" style={{ color: d.text }}>{slide.title}</div>
                <div className="mt-2 text-[12px]" style={{ color: alpha(d.text, 0.68) }}>{slide.subtitle}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-4 flex gap-2 justify-center">
          {HERO_SLIDES.map((_, idx) => (
            <span key={idx} className="h-2.5 w-2.5 rounded-full" style={{ background: idx === slideIndex ? d.accent : alpha(d.text, 0.22) }} />
          ))}
        </div>
      </div>
    </div>
  );
}

function ClubIconScroller({ d }: { d: DesignSystem }) {
  return (
    <div className="mt-4 px-4">
      <div tabIndex={0} role="region" aria-label="おすすめ店舗" className="flex gap-3 overflow-x-auto pb-4" style={{ scrollbarWidth: "none" }}>
        {CLUBS.map((club, idx) => (
          <article
            key={club.name}
            className="group relative isolate flex shrink-0 overflow-hidden"
            style={{
              width: 200,
              height: 140,
              borderRadius: Math.max(d.radius, 12),
              background: `linear-gradient(135deg, ${alpha(d.accent, 0.25)}, transparent 60%)`,
              padding: 1,
            }}
          >
            <div
              className="relative w-full h-full overflow-hidden"
              style={{ borderRadius: Math.max(d.radius, 11) }}
            >
              <Image
                src={club.image}
                alt={club.name}
                fill
                sizes="200px"
                className="object-cover transition-all duration-700 group-hover:scale-110 group-hover:brightness-110"
              />
              {/* Cinematic gradient overlay */}
              <div
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(180deg, transparent 10%, ${alpha('#000', 0.3)} 40%, ${alpha('#000', 0.85)} 100%)`,
                }}
              />
              {/* Accent glow at bottom */}
              <div
                className="absolute inset-x-0 bottom-0 h-16 opacity-40 transition-opacity duration-500 group-hover:opacity-70"
                style={{
                  background: `linear-gradient(to top, ${alpha(d.accent, 0.3)}, transparent)`,
                }}
              />
              {/* Short code badge - top left */}
              <div
                className="absolute left-2.5 top-2.5 flex items-center gap-1.5"
              >
                <div
                  className="flex h-7 w-7 items-center justify-center text-[10px] font-black"
                  style={{
                    background: alpha(d.accent, 0.9),
                    borderRadius: 6,
                    color: '#000',
                    boxShadow: `0 2px 8px ${alpha(d.accent, 0.4)}`,
                  }}
                >
                  {club.short}
                </div>
              </div>
              {/* Live indicator - top right */}
              <div className="absolute right-2.5 top-2.5 flex items-center gap-1 px-2 py-0.5" style={{ background: alpha('#000', 0.5), backdropFilter: 'blur(8px)', borderRadius: 9999, border: `1px solid ${alpha(d.text, 0.15)}` }}>
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75" style={{ background: '#48BB78' }} />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: '#48BB78' }} />
                </span>
                <span className="text-[8px] font-bold" style={{ color: '#48BB78' }}>LIVE</span>
              </div>
              {/* Bottom info */}
              <div className="absolute inset-x-0 bottom-0 p-3">
                <div className="text-[12px] font-black tracking-wide text-white leading-tight" style={{ textShadow: '0 1px 4px rgba(0,0,0,0.6)' }}>
                  {club.name}
                </div>
                <div className="flex items-center gap-2 mt-1.5">
                  <span className="text-[9px]">{club.country}</span>
                  <span className="text-[9px] font-medium" style={{ color: alpha(d.text, 0.75) }}>{club.location}</span>
                </div>
                <div className="flex items-center gap-2 mt-1.5">
                  <span className="px-1.5 py-0.5 text-[8px] font-bold" style={{ background: alpha(d.accent, 0.15), color: d.accent, borderRadius: 4, border: `1px solid ${alpha(d.accent, 0.3)}` }}>
                    {club.tables} Tables
                  </span>
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

/* ─────────────────────── CountUp Animation ─────────────────────── */

function CountUp({ target, duration = 2000, d }: { target: number; duration?: number; d: DesignSystem }) {
  const [count, setCount] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !started.current) {
          started.current = true;
          const start = performance.now();
          const step = (now: number) => {
            const elapsed = now - start;
            const progress = Math.min(elapsed / duration, 1);
            // easeOutQuart
            const eased = 1 - Math.pow(1 - progress, 4);
            setCount(Math.floor(eased * target));
            if (progress < 1) requestAnimationFrame(step);
            else setCount(target);
          };
          requestAnimationFrame(step);
        }
      },
      { threshold: 0.3 }
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [target, duration]);

  return (
    <span ref={ref} className="tabular-nums" style={{ color: d.accent }}>
      {count.toLocaleString()}
    </span>
  );
}

/* ─────────────────────── Auto Marquee ─────────────────────── */

function Marquee({ children, speed = 30 }: { children: ReactNode; speed?: number }) {
  return (
    <div className="overflow-hidden -mx-4" style={{ maskImage: "linear-gradient(90deg, transparent 0%, black 5%, black 95%, transparent 100%)" }}>
      <div
        className="flex gap-3 w-max"
        style={{
          animation: `marquee ${speed}s linear infinite`,
          paddingLeft: 16,
        }}
        onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.animationPlayState = "paused"; }}
        onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.animationPlayState = "running"; }}
      >
        {children}
        {children}
      </div>
      <style>{`
        @keyframes marquee {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
      `}</style>
    </div>
  );
}

function CircleProgress({ d, current, max }: { d: DesignSystem; current: number; max: number }) {
  const pct = Math.min(current / max, 1);
  const r = 20; const circ = 2 * Math.PI * r; const offset = circ * (1 - pct);
  const ringColor = pct > 0.8 ? "#E53E3E" : d.accent;
  return (
    <div className="relative flex items-center justify-center shrink-0" style={{ width: 52, height: 52 }}>
      <svg width="52" height="52" viewBox="0 0 52 52" className="absolute inset-0">
        <circle cx="26" cy="26" r={r} fill="none" stroke={alpha(d.text, 0.12)} strokeWidth="4" />
        <circle cx="26" cy="26" r={r} fill="none" stroke={ringColor} strokeWidth="4" strokeDasharray={`${circ}`} strokeDashoffset={`${offset}`} strokeLinecap="round" transform="rotate(-90 26 26)" />
      </svg>
      <span className="relative text-[14px] font-black" style={{ color: d.text }}>{current}<span className="text-[9px]" style={{ color: alpha(d.text, 0.5) }}>/{max}</span></span>
    </div>
  );
}

function TournamentCard({ d, t }: { d: DesignSystem; t: typeof TOURNAMENTS[0] }) {
  return (
    <div className="flex items-center gap-4 px-4 py-4 border-b" style={{ borderColor: d.border }}>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2">
          <span className="text-[22px] font-black tabular-nums tracking-tight" style={{ color: d.text }}>{t.time}</span>
          <span className="text-[11px] font-bold" style={{ color: alpha(d.text, 0.5) }}>{t.zone}</span>
        </div>
        <div className="mt-1 text-[13px] font-bold truncate" style={{ color: d.text }}>{t.name}</div>
        <div className="mt-1"><span className="text-[10px] font-bold px-2 py-0.5" style={{ background: alpha(d.accent, 0.12), color: d.accent, borderRadius: 4 }}>{t.venue}</span></div>
      </div>
      <CircleProgress d={d} current={t.seats} max={t.maxSeats} />
    </div>
  );
}

function ToolCard({ d, tool }: { d: DesignSystem; tool: typeof TOOLS[0] }) {
  return (
    <div className="flex items-center gap-4 px-4 py-4 border-b last:border-b-0" style={{ borderColor: d.border }}>
      <div className="flex h-12 w-12 shrink-0 items-center justify-center text-[20px]" style={{ background: `linear-gradient(135deg, ${tool.bg1}, ${tool.bg2})`, borderRadius: Math.max(d.radius, 10), boxShadow: `0 3px 8px ${alpha(tool.bg1, 0.4)}` }}>{tool.icon}</div>
      <div className="flex-1 min-w-0">
        <div className="text-[15px] font-black leading-tight" style={{ color: d.text }}>{tool.title}</div>
        <div className="mt-1 text-[11px] leading-4 line-clamp-2" style={{ color: alpha(d.text, 0.6) }}>{tool.desc}</div>
      </div>
      <span className="shrink-0 text-[20px]" style={{ color: alpha(d.text, 0.35) }}>›</span>
    </div>
  );
}

/* ─────────────────────────── Mobile Screens ─────────────────────────── */

function HomeScreen({ d }: { d: DesignSystem }) {
  const buyins = ["すべて", "$300", "$1,200", "$2,000", "$3,400"];
  const [activeBuyin, setActiveBuyin] = useState(0);
  const [dayOffset, setDayOffset] = useState(0);
  const [today, setToday] = useState<Date | null>(null);
  useEffect(() => { setToday(new Date()); }, []);

  // 静的生成時の日付やサーバーの時差を持ち込まず、hydration後に利用者の今日を表示する。
  const baseDate = today ? new Date(today) : null;
  if (baseDate) baseDate.setDate(baseDate.getDate() + dayOffset);
  const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
  const dateLabel = baseDate ? `${baseDate.getMonth() + 1}/${baseDate.getDate()}（${weekdays[baseDate.getDay()]}）` : "--/--";
  const isToday = dayOffset === 0;

  // フィルタリング
  const filteredTournaments = activeBuyin === 0
    ? TOURNAMENTS
    : TOURNAMENTS.filter((t) => t.buyin === buyins[activeBuyin]);

  return (
    <div className="flex flex-col min-h-full">
      <div className="flex items-center justify-between px-4 pt-5 pb-3">
        <h1 className="text-[24px] font-black leading-tight" style={{ color: d.text }}>準備はできましたか？</h1>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={alpha(d.text, 0.55)} strokeWidth="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
      </div>
      <HeroBanner d={d} />
      <div className="flex items-center gap-3 px-4 mt-4">
        <span style={pill(d, true)}>すべて</span>
        <span className="ml-auto"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={alpha(d.text, 0.45)} strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></span>
      </div>
      <ClubIconScroller d={d} />

      {/* 日付ナビ - 矢印クリック可能 */}
      <div className="flex items-center justify-center gap-5 py-3">
        <button type="button" aria-label="前の日" onClick={() => setDayOffset((p) => p - 1)} className="flex items-center justify-center" style={{ cursor: "pointer", background: "none", border: "none", padding: 6 }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={alpha(d.text, 0.55)} strokeWidth="3"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <div className="flex items-center gap-2">
          {isToday && <span className="px-3 py-1 text-[11px] font-black" style={{ background: d.accent, color: "#000", borderRadius: "9999px" }}>今日</span>}
          <span className="text-[14px] font-bold" style={{ color: d.text }}>{dateLabel}</span>
        </div>
        <button type="button" aria-label="次の日" onClick={() => setDayOffset((p) => p + 1)} className="flex items-center justify-center" style={{ cursor: "pointer", background: "none", border: "none", padding: 6 }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={alpha(d.text, 0.55)} strokeWidth="3"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      </div>

      {/* バイインフィルター - タップ可能 */}
      <div className="flex gap-2 px-4 overflow-x-auto pb-3" style={{ scrollbarWidth: "none" }}>
        {buyins.map((b, i) => (
          <button key={b} type="button" onClick={() => setActiveBuyin(i)} style={{ ...pill(d, i === activeBuyin), cursor: "pointer", border: pill(d, i === activeBuyin).border }}>
            {b}
          </button>
        ))}
      </div>

      {/* フィルタ結果 */}
      <div className="flex-1" style={{ background: d.surface }}>
        {filteredTournaments.length > 0 ? (
          filteredTournaments.map((t, i) => (<TournamentCard key={i} d={d} t={t} />))
        ) : (
          <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
            <span className="text-[28px] mb-3">🔍</span>
            <span className="text-[13px] font-bold" style={{ color: alpha(d.text, 0.4) }}>この条件のトーナメントはありません</span>
            <button type="button" onClick={() => setActiveBuyin(0)} className="mt-3 text-[11px] font-black px-4 py-2" style={{ background: alpha(d.accent, 0.15), color: d.accent, borderRadius: "9999px", border: "none", cursor: "pointer" }}>すべて表示</button>
          </div>
        )}
      </div>
    </div>
  );
}

function PlayerHomeScreen({ d }: { d: DesignSystem }) {
  const navTabs = ["ホーム", "トピックス", "SNSキャンペーン", "イベント", "公式"];
  const topicHeader = "注目のプロモーションやニュースをご紹介しています。";
  return (
    <div className="flex flex-col min-h-full">
      <div className="relative overflow-hidden px-4 pt-6 pb-3">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0"
          style={{
            backgroundImage:
              "linear-gradient(180deg, color-mix(in srgb, var(--canvas) 72%, transparent) 0%, color-mix(in srgb, var(--canvas) 45%, transparent) 50%, color-mix(in srgb, var(--canvas) 78%, transparent) 100%), url('/download.jpg')",
            backgroundSize: "cover",
            backgroundPosition: "center",
            backgroundRepeat: "no-repeat",
            opacity: 0.38,
          }}
        />
        <div className="relative z-10 text-[32px] font-black tracking-[0.3em] text-[color:rgba(var(--overlay-rgb),0.85)] leading-none">POKER</div>
        <div className="relative z-10 mt-1 text-[48px] font-black leading-none" style={{ color: d.accent }}>BANANA</div>
        <div className="relative z-10 mt-3 text-[12px] leading-6" style={{ color: d.text }}>
          海外ポーカールームでのプレイ時間を、円建てポイントへ。
          <br />
          ニュースやキャンペーンを縦スクロールでお届けします。
        </div>
        <p className="relative z-10 mt-3 text-[11px] tracking-wide" style={{ color: alpha(d.text, 0.65) }}>LOGGED IN AS プレイヤー</p>
      </div>

      <div className="mx-4 mt-2">
        <div className="px-3 py-2 text-[12px] font-black border" style={{ borderColor: alpha(d.accent, 0.45), color: d.accent, background: alpha(d.accent, 0.09), borderRadius: 9999 }}>PLAYER HOME →</div>
      </div>

      <div className="mt-4 flex gap-2 overflow-x-auto px-4 pb-2" style={{ scrollbarWidth: "none" }}>
        {navTabs.map((tab) => (
          <span key={tab} className="shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-black" style={{ borderColor: alpha(d.text, 0.22), color: d.text }}>{tab}</span>
        ))}
      </div>

      <div className="mt-3 border-t pt-2 px-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-black" style={{ color: alpha(d.text, 0.5) }}>JA</span>
          <span className="text-[11px] font-black" style={{ color: alpha(d.text, 0.5) }}>注目</span>
        </div>

        <section className="mt-2">
          <div className="flex items-center gap-2">
            <span className="text-[10px] px-2 py-1" style={{ background: d.accent, color: "#000", borderRadius: 9999, fontWeight: 900 }}>広告</span>
            <h3 className="text-[14px] font-black" style={{ color: d.text }}>JOPT</h3>
          </div>
          <div className="mt-2 rounded-[8px] border p-3" style={card(d, true)}>
            <div className="text-[13px] font-black" style={{ color: d.accent }}>{PLAYER_HOME_ADS[0].title}</div>
            <p className="mt-1 text-[11px] leading-5" style={{ color: alpha(d.text, 0.7) }}>{PLAYER_HOME_ADS[0].description}</p>
            <div className="mt-3">
              <span className="inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-black" style={{ borderColor: d.accent, color: d.accent }}>開く</span>
            </div>
          </div>
        </section>

        {/* 統計セクション - カウントアップ */}
        <section className="mt-6 rounded-[12px] p-4" style={{ background: alpha(d.accent, 0.06), border: `1px solid ${alpha(d.accent, 0.15)}` }}>
          <div className="text-[9px] font-black tracking-[0.2em] uppercase" style={{ color: alpha(d.text, 0.45) }}>REAL-TIME · リアルタイム指標</div>
          <h3 className="mt-1 text-[16px] font-black leading-tight" style={{ color: d.text }}>成長し続ける<br />ポーカーネットワーク</h3>
          <div className="grid grid-cols-2 gap-2 mt-3">
            {[
              { value: 41756, label: "プラットフォーム利用者数" },
              { value: 1949, label: "予約成立した大会数" },
              { value: 27227, label: "累計予約回数" },
              { value: 8316722, label: "節約できた待ち時間（秒）" },
            ].map((stat) => (
              <div key={stat.label} className="rounded-[8px] p-3" style={{ background: alpha(d.accent, 0.08), border: `1px solid ${alpha(d.accent, 0.12)}` }}>
                <div className="text-[20px] font-black leading-none">
                  <CountUp target={stat.value} d={d} />
                </div>
                <div className="mt-1.5 text-[8px] font-bold" style={{ color: alpha(d.text, 0.5) }}>{stat.label}</div>
              </div>
            ))}
          </div>
        </section>

        {/* トピックス - 横スクロール画像カード */}
        <section className="mt-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-black" style={{ color: alpha(d.text, 0.7) }}>トピックス</span>
            <span className="text-[10px]" style={{ color: d.accent }}>{PLAYER_HOME_TOPICS.length}件</span>
          </div>
          <Marquee speed={35}>
            {PLAYER_HOME_TOPICS.map((topic) => (
              <div key={topic.title} className="shrink-0 w-[220px] rounded-[10px] overflow-hidden border" style={{ borderColor: d.border }}>
                <div className="relative h-[100px] overflow-hidden">
                  <div style={{ position: "absolute", inset: 0, backgroundImage: `url(${topic.image})`, backgroundSize: "cover", backgroundPosition: "center" }} />
                  <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, transparent 30%, rgba(0,0,0,0.75) 100%)" }} />
                  <div className="absolute bottom-2 left-2 right-2">
                    <div className="text-[8px] font-black" style={{ color: "rgba(var(--overlay-rgb),0.6)" }}>{topic.date}</div>
                    <div className="text-[12px] font-black leading-tight" style={{ color: "#fff" }}>{topic.title}</div>
                  </div>
                </div>
                <div className="p-2.5" style={{ background: d.surface }}>
                  <p className="text-[10px] leading-4 line-clamp-2" style={{ color: alpha(d.text, 0.72) }}>{topic.description}</p>
                  <div className="mt-2 text-[10px] font-black" style={{ color: d.accent }}>開く ›</div>
                </div>
              </div>
            ))}
          </Marquee>
        </section>

        {/* SNSキャンペーン - 横スクロール画像カード */}
        <section className="mt-5">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-[10px] px-2 py-1" style={{ background: alpha(d.accent, 0.1), color: d.accent, borderRadius: 9999, fontWeight: 900 }}>キャンペーン</span>
            <span className="text-[12px] font-black" style={{ color: d.text }}>SNSキャンペーン</span>
          </div>
          <Marquee speed={25}>
            {PLAYER_HOME_CAMPAIGNS.map((item) => (
              <div key={item.title} className="shrink-0 w-[200px] rounded-[10px] overflow-hidden border" style={{ borderColor: d.border }}>
                <div className="relative h-[80px] overflow-hidden">
                  <div style={{ position: "absolute", inset: 0, backgroundImage: `url(${item.image})`, backgroundSize: "cover", backgroundPosition: "center" }} />
                  <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, transparent 20%, rgba(0,0,0,0.7) 100%)" }} />
                  <div className="absolute bottom-2 left-2 right-2">
                    <div className="text-[11px] font-black leading-tight" style={{ color: "#fff" }}>{item.title}</div>
                  </div>
                </div>
                <div className="p-2" style={{ background: d.surface }}>
                  <p className="text-[9px] leading-4 line-clamp-2" style={{ color: alpha(d.text, 0.65) }}>{item.description}</p>
                  <div className="text-[8px] mt-1 font-black" style={{ color: alpha(d.text, 0.4) }}>{item.date}</div>
                </div>
              </div>
            ))}
          </Marquee>
        </section>

        {/* イベント・広告 - 画像付き自動スクロール */}
        <section className="mt-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] px-2 py-1 font-black" style={{ background: alpha(d.accent, 0.1), color: d.accent, borderRadius: 9999 }}>イベント</span>
            <span className="text-[11px] font-black" style={{ color: alpha(d.text, 0.6) }}>広告</span>
          </div>
          <Marquee speed={20}>
            {PLAYER_HOME_ADS.map((item) => (
              <div key={item.title} className="shrink-0 w-[200px] rounded-[10px] overflow-hidden border" style={{ borderColor: d.border }}>
                <div className="relative h-[90px] overflow-hidden">
                  <div style={{ position: "absolute", inset: 0, backgroundImage: `url(${item.image})`, backgroundSize: "cover", backgroundPosition: "center" }} />
                  <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, transparent 20%, rgba(0,0,0,0.75) 100%)" }} />
                  <div className="absolute top-2 left-2">
                    <span className="px-1.5 py-0.5 text-[7px] font-black" style={{ background: d.accent, color: "#000", borderRadius: 4 }}>広告</span>
                  </div>
                  <div className="absolute bottom-2 left-2 right-2">
                    <div className="text-[9px] font-black" style={{ color: "rgba(var(--overlay-rgb),0.6)" }}>{item.brand}</div>
                    <div className="text-[12px] font-black leading-tight" style={{ color: "#fff" }}>{item.title}</div>
                  </div>
                </div>
                <div className="p-2.5" style={{ background: d.surface }}>
                  <p className="text-[9px] leading-4 line-clamp-2" style={{ color: alpha(d.text, 0.65) }}>{item.description}</p>
                </div>
              </div>
            ))}
          </Marquee>
        </section>
      </div>

      <section className="mt-5 border-t px-4 py-4" style={{ borderColor: alpha(d.text, 0.18) }}>
        <div className="text-[10px] font-black" style={{ color: alpha(d.text, 0.6) }}>ナビゲーション</div>
        <div className="mt-2 flex flex-wrap gap-2">
          {["ホーム", "トピックス", "SNSキャンペーン", "イベント", "公式", "新規登録", "ログイン", "プレイヤーホーム", "店舗ダッシュボード"].map((item) => (
            <span key={item} className="rounded-full px-3 py-1.5 text-[10px] font-black border" style={{ borderColor: alpha(d.accent, 0.35), color: d.text }}>
              {item}
            </span>
          ))}
        </div>
        <div className="mt-3 text-[10px]" style={{ color: alpha(d.text, 0.62) }}>banana 海外ポーカールームのプレイ時間を、宿泊や食事券へ変えるモバイル特化リワードLP。</div>
      </section>
    </div>
  );
}

function ToolsScreen({ d }: { d: DesignSystem }) {
  const sections = [
    { title: "記録と振り返り", tools: TOOLS.filter((t) => t.section === "記録と振り返り") },
    { title: "計算ツール", tools: TOOLS.filter((t) => t.section === "計算ツール") },
  ];
  return (
    <div className="flex flex-col min-h-full">
      <div className="px-4 pt-6 pb-4"><h1 className="text-[24px] font-black" style={{ color: d.text }}>便利ツールを見る</h1></div>
      {sections.map((section) => (
        <div key={section.title} className="mb-4">
          <div className="px-4 py-2"><span className="text-[12px] font-bold" style={{ color: alpha(d.text, 0.52) }}>{section.title}</span></div>
          <div className="mx-4" style={card(d, true)}>{section.tools.map((tool) => (<ToolCard key={tool.title} d={d} tool={tool} />))}</div>
        </div>
      ))}
    </div>
  );
}

function LoginScreen({ d }: { d: DesignSystem }) {
  return (
    <div className="flex min-h-[520px] items-center justify-center px-4 py-6">
      <div className="w-full" style={card(d, true)}>
        <div className="p-6 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center text-[18px] font-black" style={{ background: d.accent, borderRadius: Math.max(d.radius, 12), color: "#000" }}>PB</div>
          <div className="mt-4 text-[10px] font-black tracking-widest" style={{ color: d.accent }}>WELCOME BACK</div>
          <h2 className="mt-2 text-[24px] font-black" style={{ color: d.text }}>ログイン</h2>
        </div>
        <div className="px-6 pb-2 space-y-4">
          {["メールアドレス", "パスワード"].map((label, i) => (
            <label key={label} className="block">
              <span className="mb-1.5 block text-[11px] font-bold" style={{ color: alpha(d.text, 0.62) }}>{label}</span>
              <div className="flex h-12 items-center border px-4 text-[13px]" style={{ ...card(d), color: i === 0 ? d.text : alpha(d.text, 0.65), borderColor: d.border }}>{i === 0 ? "taro@example.com" : "••••••••••••"}</div>
            </label>
          ))}
        </div>
        <div className="px-6 pb-6 pt-3">
          <button className="w-full py-3.5 text-[14px] font-black" style={{ background: d.accent, borderRadius: btnR(d), color: "#000", border: "none" }}>ログイン</button>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────── PC Screen: Admin Dashboard ─────────────────────────── */

function AdminScreen({ d }: { d: DesignSystem }) {
  const sidebarItems = [
    { group: "ダッシュボード", items: [{ label: "ダッシュボード", active: true }] },
    { group: "承認", items: [{ label: "プロモ申請" }, { label: "ポイント付与" }, { label: "稼働時間修正" }, { label: "交換申請" }, { label: "本人確認" }] },
    { group: "オペレーション", items: [{ label: "稼働セッション" }, { label: "ポイント決済履歴" }, { label: "テーブル移動履歴" }] },
    { group: "マスター", items: [{ label: "プレイヤー" }, { label: "国・ルーム" }, { label: "テーブル・レート" }, { label: "アカウント" }] },
  ];

  return (
    <div className="flex h-full min-h-[480px]" style={{ background: d.bg }}>
      {/* Sidebar */}
      <aside className="w-[170px] shrink-0 border-r overflow-y-auto" style={{ background: d.surface, borderColor: d.border }}>
        {/* Logo */}
        <div className="flex items-center gap-2 px-3 py-3 border-b" style={{ borderColor: d.border }}>
          <div className="flex h-6 w-6 items-center justify-center text-[7px] font-black" style={{ background: d.accent, borderRadius: 4, color: "#000" }}>PB</div>
          <div>
            <div className="text-[6px] font-black tracking-wider" style={{ color: d.accent }}>POKER BANANA</div>
            <div className="text-[9px] font-black" style={{ color: "#FFFFFF" }}>管理者</div>
          </div>
        </div>
        {sidebarItems.map((group) => (
          <div key={group.group} className="px-2 pt-3 pb-1">
            <div className="text-[7px] font-black tracking-wider px-2 pb-1.5" style={{ color: "rgba(var(--overlay-rgb),0.3)" }}>{group.group}</div>
            {group.items.map((item) => (
              <div
                key={item.label}
                className="px-2 py-1.5 text-[9px] font-bold"
                style={{
                  color: "active" in item ? "#FFFFFF" : "rgba(var(--overlay-rgb),0.5)",
                  background: "active" in item ? alpha(d.accent, 0.08) : "transparent",
                  borderLeft: "active" in item ? `2px solid ${d.accent}` : "2px solid transparent",
                  borderRadius: 3,
                }}
              >{item.label}</div>
            ))}
          </div>
        ))}
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto p-4">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="text-[8px] font-bold tracking-wider" style={{ color: "rgba(var(--overlay-rgb),0.4)" }}>OPERATIONS CONSOLE</div>
          <div className="flex items-center gap-2">
            <span className="text-[8px] font-bold px-2 py-1 border" style={{ borderColor: d.border, borderRadius: 3, color: "#FFFFFF" }}>JA</span>
            <span className="text-[8px] font-bold px-2 py-1" style={{ color: "#FFFFFF" }}>HOME ↗</span>
            <span className="text-[8px] font-bold px-2 py-1 border" style={{ borderColor: d.border, borderRadius: 3, color: "#FFFFFF" }}>ログアウト</span>
          </div>
        </div>

        {/* Title */}
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-[18px] font-black" style={{ color: "#FFFFFF" }}>ダッシュボード</h1>
            <p className="text-[9px] mt-0.5" style={{ color: "rgba(var(--overlay-rgb),0.4)" }}>全体サマリーと直近の動き</p>
          </div>
          <button className="text-[9px] font-bold px-3 py-1.5" style={{ background: "#E53E3E", color: "#FFFFFF", borderRadius: btnR(d) }}>稼働の強制終了</button>
        </div>

        {/* Approval Queue */}
        <div className="p-3 mb-4" style={card(d, true)}>
          <h2 className="text-[12px] font-black mb-1" style={{ color: "#FFFFFF" }}>承認キュー</h2>
          <p className="text-[8px] mb-3" style={{ color: "rgba(var(--overlay-rgb),0.4)" }}>未処理の申請を優先度順に確認します</p>
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: "プロモ 承認待ち", value: "1人（1件）", color: d.accent },
              { label: "ポイント承認待ち", value: "1 件", color: "var(--info-ink)" },
              { label: "稼働時間修正待ち", value: "1 件", color: d.accent },
            ].map((item) => (
              <div key={item.label} className="p-2.5" style={card(d)}>
                <div className="text-[8px] font-bold" style={{ color: "rgba(var(--overlay-rgb),0.5)" }}>{item.label}</div>
                <div className="text-[16px] font-black mt-1" style={{ color: item.color }}>{item.value}</div>
                <div className="text-[7px] font-bold mt-1.5" style={{ color: "rgba(var(--overlay-rgb),0.4)" }}>一覧を見る →</div>
              </div>
            ))}
          </div>
        </div>

        {/* Today's operations */}
        <div className="p-3 mb-4" style={card(d, true)}>
          <h2 className="text-[12px] font-black mb-1" style={{ color: "#FFFFFF" }}>本日の稼働</h2>
          <p className="text-[8px] mb-3" style={{ color: "rgba(var(--overlay-rgb),0.4)" }}>現在の稼働と、本日発生したポイントの動き</p>
          <div className="grid grid-cols-4 gap-2">
            {[
              { label: "稼働中", value: "2", unit: "人" },
              { label: "本日付与予定", value: "123", unit: "pt" },
              { label: "本日ポイント利用", value: "0", unit: "pt" },
              { label: "登録プレイヤー", value: "33", unit: "人" },
            ].map((item) => (
              <div key={item.label} className="p-2.5" style={card(d)}>
                <div className="text-[8px] font-bold" style={{ color: "rgba(var(--overlay-rgb),0.5)" }}>{item.label}</div>
                <div className="mt-1">
                  <span className="text-[20px] font-black tabular-nums" style={{ color: "#FFFFFF" }}>{item.value}</span>
                  <span className="text-[9px] ml-0.5" style={{ color: "rgba(var(--overlay-rgb),0.4)" }}>{item.unit}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Promo section */}
        <div className="p-3" style={card(d, true)}>
          <h2 className="text-[12px] font-black mb-1" style={{ color: "#FFFFFF" }}>プロモごとの申込状況</h2>
          <p className="text-[8px] mb-3" style={{ color: "rgba(var(--overlay-rgb),0.4)" }}>申込者・承認状況・現在利用中をプロモ単位で確認</p>
          <div className="p-2.5 border-t" style={{ borderColor: d.border }}>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black" style={{ color: "#FFFFFF" }}>マニラ春キャンペーン 2026</span>
              <span className="text-[7px] font-bold px-2 py-0.5" style={{ border: `1px solid ${d.accent}`, borderRadius: 3, color: d.accent }}>公開中</span>
            </div>
            <div className="text-[8px] mt-1" style={{ color: d.accent }}>会場：全店舗</div>
            <div className="grid grid-cols-3 gap-2 mt-2">
              {[{ label: "申込者", value: "0" }, { label: "承認待ち", value: "0" }, { label: "累計承認", value: "0" }].map((s) => (
                <div key={s.label} className="text-center">
                  <div className="text-[7px]" style={{ color: "rgba(var(--overlay-rgb),0.4)" }}>{s.label}</div>
                  <div className="text-[14px] font-black mt-0.5" style={{ color: d.accent }}>{s.value}<span className="text-[8px] ml-0.5" style={{ color: "rgba(var(--overlay-rgb),0.4)" }}>人</span></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

/* ─────────────────────────── PC Screen: Shop Dashboard ─────────────────────────── */

function ShopScreen({ d }: { d: DesignSystem }) {
  const shopTabs = ["QR会計", "席", "ポイント", "履歴", "その他"];
  const tables = [
    { name: "卓1", rate: "2/5 NL", seats: 13, used: 0 },
    { name: "テーブル 2", rate: "5/10 NL", seats: 9, used: 3 },
    { name: "テーブル 3", rate: "2/5 NL", seats: 13, used: 1 },
    { name: "Table4", rate: "10/20 NL", seats: 9, used: 0 },
    { name: "テーブル 8", rate: "2/5 NL", seats: 9, used: 0 },
  ];

  /* Simple oval seat map for the selected table */
  function SeatMapPreview({ table }: { table: typeof tables[0] }) {
    const seatCount = table.seats;
    const cx = 140; const cy = 90; const rx = 110; const ry = 65;
    const seats = Array.from({ length: seatCount }, (_, i) => {
      const angle = (2 * Math.PI * i) / seatCount - Math.PI / 2;
      return { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle), n: i + 1, occupied: i < table.used };
    });
    return (
      <div className="relative" style={{ width: 280, height: 180, margin: "0 auto" }}>
        <svg width="280" height="180" viewBox="0 0 280 180">
          {/* Table felt */}
          <ellipse cx={cx} cy={cy} rx={80} ry={50} fill={alpha(d.accent, 0.08)} stroke={d.accent} strokeWidth="1.5" opacity={0.6} />
          {/* Dealer button */}
          <circle cx={cx} cy={cy - 52} r="5" fill={d.accent} opacity={0.5} />
          {/* Seats */}
          {seats.map((s) => (
            <g key={s.n}>
              <circle cx={s.x} cy={s.y} r="12" fill={s.occupied ? alpha(d.accent, 0.25) : alpha("#FFFFFF", 0.06)} stroke={s.occupied ? d.accent : "rgba(var(--overlay-rgb),0.15)"} strokeWidth="1.5" />
              <text x={s.x} y={s.y + 3.5} textAnchor="middle" fontSize="8" fontWeight="bold" fill={s.occupied ? d.accent : "rgba(var(--overlay-rgb),0.5)"}>{s.n}</text>
            </g>
          ))}
        </svg>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-[480px]" style={{ background: d.bg }}>
      {/* Header */}
      <header className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: d.border, background: d.surface }}>
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center text-[7px] font-black" style={{ background: d.accent, borderRadius: 4, color: "#000" }}>PB</div>
          <div>
            <div className="text-[6px] font-black tracking-wider" style={{ color: d.accent }}>POKER BANANA</div>
            <div className="text-[9px] font-black" style={{ color: "#FFFFFF" }}>店舗スタッフ</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[8px] font-bold" style={{ color: d.accent }}>Metro Card Club</span>
          <span className="text-[8px] font-bold px-2 py-1 border" style={{ borderColor: d.border, borderRadius: 3, color: "#FFFFFF" }}>ログアウト</span>
        </div>
      </header>

      {/* Page title */}
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <div>
          <h1 className="text-[18px] font-black" style={{ color: "#FFFFFF" }}>フロア管理</h1>
          <p className="text-[9px] mt-0.5" style={{ color: "rgba(var(--overlay-rgb),0.4)" }}>席をタップして操作します</p>
        </div>
        <button className="text-[9px] font-bold px-3 py-1.5 border flex items-center gap-1" style={{ borderColor: d.border, borderRadius: btnR(d), color: "#FFFFFF" }}>↻ 更新</button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3 px-4 mb-4">
        {[
          { label: "稼働中", value: "4", color: "var(--info-ink)" },
          { label: "休憩中", value: "1", color: d.accent },
          { label: "空席", value: "52", color: "rgba(var(--overlay-rgb),0.5)" },
        ].map((s) => (
          <div key={s.label} className="p-3" style={card(d, true)}>
            <div className="text-[9px] font-bold" style={{ color: "rgba(var(--overlay-rgb),0.5)" }}>{s.label}</div>
            <div className="text-[24px] font-black mt-1 tabular-nums" style={{ color: s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* Table tabs */}
      <div className="flex gap-2 px-4 mb-3 overflow-x-auto" style={{ scrollbarWidth: "none" }}>
        {tables.map((t, i) => (
          <button key={t.name} className="shrink-0 px-3 py-1.5 text-[9px] font-bold border" style={{
            borderColor: i === 0 ? d.accent : d.border,
            background: i === 0 ? alpha(d.accent, 0.1) : "transparent",
            borderRadius: btnR(d),
            color: i === 0 ? "#FFFFFF" : "rgba(var(--overlay-rgb),0.5)",
          }}>
            {t.name} <span style={{ color: d.accent }}>{t.used}/{t.seats}</span>
          </button>
        ))}
      </div>

      {/* Selected table detail */}
      <div className="flex-1 px-4">
        <div className="grid grid-cols-[1fr_auto] gap-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <div>
                <h2 className="text-[14px] font-black" style={{ color: "#FFFFFF" }}>{tables[0].name}</h2>
                <span className="text-[10px] font-bold" style={{ color: d.accent }}>{tables[0].rate}</span>
                <p className="text-[8px] mt-0.5" style={{ color: "rgba(var(--overlay-rgb),0.4)" }}>{tables[0].used}/{tables[0].seats} 着席 · 席を選択して操作</p>
              </div>
              <div className="flex gap-1.5">
                <button className="text-[8px] font-bold px-2 py-1 border" style={{ borderColor: d.accent, color: d.accent, borderRadius: 3 }}>＋ 席を追加</button>
                <button className="text-[8px] font-bold px-2 py-1 border" style={{ borderColor: "#E53E3E", color: "#E53E3E", borderRadius: 3 }}>－ 席を減らす</button>
              </div>
            </div>
            <SeatMapPreview table={tables[0]} />
          </div>
          <div className="w-[140px] p-3" style={card(d, true)}>
            <h3 className="text-[10px] font-black" style={{ color: "#FFFFFF" }}>着席中プレイヤー</h3>
            <p className="text-[8px] mt-1" style={{ color: "rgba(var(--overlay-rgb),0.4)" }}>プレイヤーを選択して席操作を開きます</p>
            <div className="mt-4 text-center text-[8px]" style={{ color: "rgba(var(--overlay-rgb),0.3)" }}>
              このテーブルに着席中の<br />プレイヤーはいません。
            </div>
          </div>
        </div>
      </div>

      {/* Bottom tabs */}
      <nav className="flex items-center justify-around border-t px-1 mt-auto" style={{ background: d.surface, borderColor: d.border, paddingTop: 6, paddingBottom: 8 }}>
        {shopTabs.map((tab, i) => (
          <div key={tab} className="flex flex-col items-center gap-0.5 px-2">
            <span className="text-[9px] font-bold" style={{ color: i === 1 ? d.accent : "rgba(var(--overlay-rgb),0.4)" }}>{tab}</span>
            {i === 1 && <div className="h-0.5 w-6 rounded-full" style={{ background: d.accent }} />}
          </div>
        ))}
      </nav>
    </div>
  );
}

/* ─────────────────────────── Preview Wrapper ─────────────────────────── */

function MobilePreview({ d, activeScreen, children }: { d: DesignSystem; activeScreen: ScreenId; children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-col" style={{ background: d.bg }}>
      <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>
      <div className="sticky bottom-0 z-10"><BottomTabNav d={d} active={activeScreen} /></div>
    </div>
  );
}

function ScreenPreview({ design, screen }: { design: DesignSystem; screen: ScreenId }) {
  if (screen === "admin") return <AdminScreen d={design} />;
  if (screen === "shop") return <ShopScreen d={design} />;
  let content: ReactNode;
  switch (screen) {
    case "playerHome":
      content = <PlayerHomeScreen d={design} />;
      break;
    case "tools": content = <ToolsScreen d={design} />; break;
    case "login": content = <LoginScreen d={design} />; break;
    default: content = <HomeScreen d={design} />;
  }
  return <MobilePreview d={design} activeScreen={screen}>{content}</MobilePreview>;
}

const IS_PC_SCREEN = (id: ScreenId) => id === "admin" || id === "shop";

/* ─────────────────────────── Main Selector ─────────────────────────── */

const STORAGE_KEY = "poker-banana-design-system-v2";

export default function DesignSelectorContent() {
  const [activeId, setActiveId] = useState(DESIGNS[0].id);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [activeScreen, setActiveScreen] = useState<ScreenId>("home");
  const [showAllScreens, setShowAllScreens] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && DESIGNS.some((d) => d.id === saved)) { setActiveId(saved); setSavedId(saved); }
  }, []);

  const activeDesign = useMemo(() => DESIGNS.find((d) => d.id === activeId) ?? DESIGNS[0], [activeId]);
  const isSaffronEditorial = activeDesign.id === "saffron-editorial";
  const detailPanelBg = isSaffronEditorial ? "#F8F3E7" : "var(--surface-1)";
  const detailPanelBorder = isSaffronEditorial ? "#E4DCC6" : "rgba(var(--overlay-rgb),.1)";
  const detailPanelText = isSaffronEditorial ? "#4B3A1F" : "#FFFFFF";
  const detailPanelMuted = isSaffronEditorial ? "rgba(75,58,31,0.65)" : "rgba(var(--overlay-rgb),.65)";
  const detailTokenBorder = isSaffronEditorial ? "rgba(75,58,31,0.16)" : "rgba(var(--overlay-rgb),.1)";

  function saveDesign() {
    window.localStorage.setItem(STORAGE_KEY, activeDesign.id);
    setSavedId(activeDesign.id);
  }

  const isPc = IS_PC_SCREEN(activeScreen);

  return (
    <div
      data-no-translate
      className="min-h-screen bg-[color:var(--canvas)] text-[#F4F5F7]"
      style={{
        "--canvas": "#090C10",
        "--surface-1": "#141820",
        "--overlay-rgb": "255,255,255",
      } as CSSProperties}
    >
      <header className="border-b border-[color:rgba(var(--overlay-rgb),0.1)] bg-[color:var(--canvas)] px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex h-10 w-10 items-center justify-center rounded-[4px] bg-[#F5C542] text-[11px] font-black text-[#090909]">PB</Link>
            <div>
              <div className="text-[10px] font-black tracking-[0.18em] text-[#F5C542]">DESIGN LAB / 2026</div>
              <h1 className="text-[20px] font-black text-[#F4F5F7] sm:text-[24px]">Poker Banana UIデザイン比較</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-[color:rgba(var(--overlay-rgb),0.1)] px-3 py-1.5 text-[11px] font-bold text-white">♠ 黒×黄色・10案</span>
            <Link href="/" className="rounded-full border border-[color:rgba(var(--overlay-rgb),0.1)] px-3 py-1.5 text-[11px] font-bold text-white">← ホームへ</Link>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1680px] lg:grid-cols-[340px_minmax(0,1fr)]">
        <aside className="border-b border-[color:rgba(var(--overlay-rgb),0.1)] bg-[#0E1116] p-4 lg:sticky lg:top-0 lg:h-[calc(100vh-73px)] lg:overflow-y-auto lg:border-b-0 lg:border-r sm:p-5">
          <div className="rounded-[5px] border border-[color:rgba(var(--overlay-rgb),0.1)] bg-[#141820] p-4">
            <div className="text-[11px] font-black tracking-[0.16em] text-[#F5C542]">01 / DESIGN DIRECTION</div>
            <h2 className="mt-2 text-[18px] font-black text-white">POKER BANANAを参考にした黒×黄色の10案</h2>
            <p className="mt-2 text-[12px] leading-5 text-[#CCCCCC]">モバイル3画面 + PC管理画面2画面でプレビューできます。</p>
          </div>

          <div className="mt-4 space-y-2">
            {DESIGNS.map((design) => {
              const selected = design.id === activeDesign.id;
              const saved = design.id === savedId;
              return (
                <button key={design.id} type="button" data-allow-wrap="true" onClick={() => setActiveId(design.id)}
                  className="w-full border p-3 text-left transition"
                  style={{ background: selected ? alpha(design.accent, 0.09) : "var(--surface-1)", borderColor: selected ? design.accent : "rgba(var(--overlay-rgb),.08)", borderRadius: 5, boxShadow: selected ? `inset 3px 0 0 ${design.accent}` : "none" }}>
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 text-[11px] font-black tabular-nums" style={{ color: selected ? design.accent : "#888" }}>{design.number}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-[13px] font-black text-white">{design.name}</h3>
                        {saved && <span className="text-[9px] font-black text-[#42D392]">✓ 保存済み</span>}
                      </div>
                      <p className="mt-1 text-[10px] leading-4 text-[#AAAAAA]">{design.description}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {design.tags.map((tag) => (<span key={tag} className="rounded-full border border-[color:rgba(var(--overlay-rgb),0.15)] px-2.5 py-0.5 text-[8px] font-bold text-[color:rgba(var(--overlay-rgb),0.7)]">{tag}</span>))}
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-1 pt-0.5">
                      <span className="h-3.5 w-3.5 rounded-full" style={{ background: design.accent }} />
                      <span className="h-3.5 w-3.5 rounded-full" style={{ background: design.accent2 }} />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        <main className="min-w-0 p-4 sm:p-6 lg:p-8">
          <section className="mx-auto max-w-[1240px]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-[11px] font-black tracking-[0.16em]" style={{ color: activeDesign.accent }}>{activeDesign.number} / SELECTED DIRECTION</div>
                <h2 className="mt-2 text-[clamp(28px,4vw,48px)] font-black leading-none text-white">{activeDesign.name}</h2>
                <p className="mt-3 max-w-2xl text-[13px] leading-6 text-[#BBBBBB]">{activeDesign.description}</p>
                <p className="mt-1 text-[11px] font-bold text-white">最適用途：{activeDesign.bestFor}</p>
              </div>
              <button type="button" onClick={saveDesign} disabled={savedId === activeDesign.id}
                className="rounded-[3px] px-5 py-3 text-[12px] font-black text-[#090909] disabled:opacity-45"
                style={{ background: activeDesign.accent }}>
                {savedId === activeDesign.id ? "✓ 選定候補として保存済み" : "♠ この案を選定候補に保存"}
              </button>
            </div>

            {/* Screen tabs - split into Mobile and PC */}
            <div className="mt-6 rounded-[5px] border border-[color:rgba(var(--overlay-rgb),0.1)] bg-[#0E1116] p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  {/* Mobile label */}
                  <span className="text-[9px] font-black tracking-wider text-[color:rgba(var(--overlay-rgb),0.65)]">📱 MOBILE</span>
                  <div className="flex gap-1.5">
                    {MOBILE_SCREENS.map((screen) => (
                      <button key={screen.id} type="button"
                        onClick={() => { setActiveScreen(screen.id); setShowAllScreens(false); }}
                        className="rounded-[3px] border px-3 py-2 text-[10px] font-black transition"
                        style={{
                          background: !showAllScreens && activeScreen === screen.id ? activeDesign.accent : "transparent",
                          borderColor: !showAllScreens && activeScreen === screen.id ? activeDesign.accent : "rgba(var(--overlay-rgb),.1)",
                          color: !showAllScreens && activeScreen === screen.id ? "#000" : "#CCCCCC",
                        }}>{screen.label}</button>
                    ))}
                  </div>
                  {/* Divider */}
                  <div className="w-px h-6 bg-[color:rgba(var(--overlay-rgb),0.1)]" />
                  {/* PC label */}
                  <span className="text-[9px] font-black tracking-wider text-[color:rgba(var(--overlay-rgb),0.65)]">🖥 PC</span>
                  <div className="flex gap-1.5">
                    {PC_SCREENS.map((screen) => (
                      <button key={screen.id} type="button"
                        onClick={() => { setActiveScreen(screen.id); setShowAllScreens(false); }}
                        className="rounded-[3px] border px-3 py-2 text-[10px] font-black transition"
                        style={{
                          background: !showAllScreens && activeScreen === screen.id ? activeDesign.accent : "transparent",
                          borderColor: !showAllScreens && activeScreen === screen.id ? activeDesign.accent : "rgba(var(--overlay-rgb),.1)",
                          color: !showAllScreens && activeScreen === screen.id ? "#000" : "#CCCCCC",
                        }}>{screen.label}</button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Preview */}
            <div
              className={`mt-7 grid grid-cols-1 items-start gap-7 ${
                isPc ? "" : "xl:grid-cols-[minmax(0,430px)_minmax(300px,1fr)]"
              }`}
            >
            <div
                className="mx-auto overflow-y-auto bg-black shadow-[0_32px_90px_rgba(0,0,0,.55)]"
                style={{
                  borderRadius: isPc ? 12 : Math.max(14, activeDesign.radius + 14),
                  border: isPc ? "4px solid #20252E" : "10px solid #20252E",
                  background: isPc ? activeDesign.bg : "#000",
                  height: isPc ? "auto" : 760,
                  minHeight: isPc ? 520 : undefined,
                  maxHeight: isPc ? 700 : undefined,
                  width: "100%",
                  maxWidth: isPc ? "100%" : 410,
                }}
              >
                <ScreenPreview design={activeDesign} screen={activeScreen} />
              </div>

              {!isPc && (
                <div className="space-y-4">
                  <section className="rounded-[5px] border p-5" style={{ background: detailPanelBg, borderColor: detailPanelBorder }}>
                    <div className="text-[10px] font-black tracking-[0.16em]" style={{ color: detailPanelMuted }}>◆ DIFFERENTIATION</div>
                    <h3 className="mt-2 text-[18px] font-black" style={{ color: detailPanelText }}>この案の差別化ポイント</h3>
                    <div className="mt-4 grid gap-2 sm:grid-cols-3 xl:grid-cols-1">
                      {activeDesign.tags.map((tag, i) => (
                        <div key={tag} className="flex items-center gap-3 border-t py-3" style={{ borderColor: detailPanelBorder }}>
                          <span className="text-[11px] font-black" style={{ color: activeDesign.accent }}>0{i + 1}</span>
                          <span className="text-[13px] font-bold" style={{ color: detailPanelText }}>{tag}</span>
                        </div>
                      ))}
                    </div>
                  </section>
                  <section className="rounded-[5px] border p-5" style={{ background: detailPanelBg, borderColor: detailPanelBorder }}>
                    <div className="text-[10px] font-black tracking-[0.16em]" style={{ color: detailPanelMuted }}>◆ SYSTEM TOKENS</div>
                    <div className="mt-4 grid grid-cols-2 gap-3 text-[11px]">
                      {[["情報密度", activeDesign.density], ["レイアウト", activeDesign.treatment], ["角丸", `${activeDesign.radius}px`], ["ボタン形状", activeDesign.buttonShape]].map(([l, v]) => (
                        <div key={l} className="rounded-[3px] border p-3" style={{ borderColor: detailTokenBorder }}>
                          <span className="block" style={{ color: detailPanelMuted }}>{l}</span>
                          <strong className="mt-1 block capitalize" style={{ color: detailPanelText }}>{v}</strong>
                        </div>
                      ))}
                    </div>
                    <div className="mt-4 flex gap-2">
                      {[activeDesign.bg, activeDesign.surface, activeDesign.accent, activeDesign.accent2, activeDesign.text].map((c, i) => (
                        <div key={`${c}-${i}`} className="h-10 flex-1 rounded-[3px] border" style={{ background: c, borderColor: detailPanelBorder }} title={c} />
                      ))}
                    </div>
                  </section>
                </div>
              )}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
