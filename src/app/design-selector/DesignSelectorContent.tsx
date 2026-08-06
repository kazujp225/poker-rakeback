"use client";

import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import Link from "next/link";

type ScreenId =
  | "home"
  | "points"
  | "session"
  | "player"
  | "admin"
  | "floor"
  | "login"
  | "more";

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

const DESIGNS: DesignSystem[] = [
  {
    id: "banana-light-clean",
    number: "01",
    name: "Banana Pure White",
    shortName: "PURE WHITE",
    description: "白背景に映える赤と鮮烈な黄色のアクセント。圧倒的な明るさと清潔感を持つ新時代の本命ライト案。",
    bestFor: "ブランドの視認性向上と日中の快適操作",
    tags: ["純白ベース", "本命進化", "高コントラスト"],
    bg: "#FFFFFF",
    surface: "#F8F9FA",
    surfaceRaised: "#FFFFFF",
    text: "#111827",
    muted: "#6B7280",
    accent: "#E8192C",
    accent2: "#EAB308",
    border: "#E5E7EB",
    radius: 8,
    shadow: "0 10px 30px rgba(0,0,0,.06)",
    chrome: "bar",
    treatment: "editorial",
    density: "balanced",
    pattern: "none",
    table: "heritage",
    buttonShape: "pill",
    navPosition: "bottom-tab",
    layoutStructure: "hero-card",
  },
  {
    id: "bright-ops-studio",
    number: "02",
    name: "Bright Ops Studio",
    shortName: "BRIGHT OPS",
    description: "金融・医療システムのような澄み切った白と青の罫線。長時間の管理・承認業務でも疲れないオペレーション案。",
    bestFor: "管理者・店舗スタッフの長時間運用",
    tags: ["澄んだ白", "業務特化", "高精度"],
    bg: "#F4F6F9",
    surface: "#FFFFFF",
    surfaceRaised: "#F8FAFC",
    text: "#0F172A",
    muted: "#64748B",
    accent: "#0284C7",
    accent2: "#38BDF8",
    border: "#CBD5E1",
    radius: 4,
    shadow: "0 4px 20px rgba(0,0,0,.05)",
    chrome: "utility",
    treatment: "outline",
    density: "compact",
    pattern: "grid",
    table: "precision",
    buttonShape: "sharp",
    navPosition: "top-bar",
    layoutStructure: "compact-metrics",
  },
  {
    id: "fresh-turf-signal",
    number: "03",
    name: "Fresh Turf Signal",
    shortName: "FRESH TURF",
    description: "爽やかなペパーミントとエメラルドグリーン。リアルタイムの稼働・空席を一瞬で判別できるフレッシュなフロア案。",
    bestFor: "店舗フロア・セッションリアルタイム監視",
    tags: ["爽やかミント", "状態色", "高視認性"],
    bg: "#F0FDF4",
    surface: "#FFFFFF",
    surfaceRaised: "#DCFCE7",
    text: "#064E3B",
    muted: "#34D399",
    accent: "#10B981",
    accent2: "#84CC16",
    border: "#BBF7D0",
    radius: 12,
    shadow: "0 12px 35px rgba(16,185,129,.08)",
    chrome: "bar",
    treatment: "cards",
    density: "balanced",
    pattern: "glow",
    table: "signal",
    buttonShape: "soft",
    navPosition: "bottom-tab",
    layoutStructure: "grid-dashboard",
  },
  {
    id: "champagne-ivory",
    number: "04",
    name: "Champagne Ivory",
    shortName: "IVORY VIP",
    description: "暖かみのあるアイボリーと上品なシャンパンゴールド。ラグジュアリーホテルのような格調高きVIPサロン案。",
    bestFor: "VIP会員・高級ホテルプロモーション",
    tags: ["アイボリー", "ラグジュアリー", "VIP"],
    bg: "#FAF8F5",
    surface: "#FFFFFF",
    surfaceRaised: "#F3EFE6",
    text: "#292524",
    muted: "#78716C",
    accent: "#D97706",
    accent2: "#B45309",
    border: "#E7E5E4",
    radius: 14,
    shadow: "0 14px 40px rgba(217,119,6,.08)",
    chrome: "minimal",
    treatment: "editorial",
    density: "comfortable",
    pattern: "stripe",
    table: "lounge",
    buttonShape: "soft",
    navPosition: "top-bar",
    layoutStructure: "editorial-stream",
  },
  {
    id: "soft-daylight",
    number: "05",
    name: "Soft Daylight",
    shortName: "DAYLIGHT",
    description: "北欧インテリアのようなやわらかな自然光と丸み。毎日の閲覧でも目に優しい心地よいライト案。",
    bestFor: "親しみやすさ・一般ユーザーホーム",
    tags: ["北欧風", "目に優しい", "親しみ"],
    bg: "#F8FAF9",
    surface: "#FFFFFF",
    surfaceRaised: "#F1F5F9",
    text: "#1E293B",
    muted: "#64748B",
    accent: "#FF4757",
    accent2: "#2ED573",
    border: "#E2E8F0",
    radius: 16,
    shadow: "0 10px 30px rgba(0,0,0,.04)",
    chrome: "floating",
    treatment: "cards",
    density: "balanced",
    pattern: "none",
    table: "heritage",
    buttonShape: "pill",
    navPosition: "floating-pill",
    layoutStructure: "hero-card",
  },
  {
    id: "crimson-broadcast",
    number: "06",
    name: "Crimson Broadcast",
    shortName: "CRIMSON ON AIR",
    description: "白地に映える太い赤枠とスコアボード大数字。スポーツ中継のような白熱のトーナメント進行状況を見せる案。",
    bestFor: "大型イベント・実況タイマー・KPI",
    tags: ["大数字", "競技中継", "存在感"],
    bg: "#FAFAFA",
    surface: "#FFFFFF",
    surfaceRaised: "#F4F4F5",
    text: "#18181B",
    muted: "#71717A",
    accent: "#DC2626",
    accent2: "#F59E0B",
    border: "#E4E4E7",
    radius: 4,
    shadow: "0 8px 25px rgba(0,0,0,.08)",
    chrome: "utility",
    treatment: "cards",
    density: "compact",
    pattern: "stripe",
    table: "outline",
    buttonShape: "sharp",
    navPosition: "top-bar",
    layoutStructure: "compact-metrics",
  },
  {
    id: "light-coral-pop",
    number: "07",
    name: "Light Coral Pop",
    shortName: "CORAL POP",
    description: "明るいコーラルピンクとフレッシュイエロー。若いプレイヤーの発見性と回遊率を高めるポップカジュアル案。",
    bestFor: "ソーシャルフィード・プロモ発見",
    tags: ["コーラル", "ポップ", "コミュニティ"],
    bg: "#FFF5F5",
    surface: "#FFFFFF",
    surfaceRaised: "#FFE3E3",
    text: "#2D3748",
    muted: "#718096",
    accent: "#FF5A5F",
    accent2: "#FFB400",
    border: "#FED7D7",
    radius: 18,
    shadow: "0 12px 35px rgba(255,90,95,.12)",
    chrome: "floating",
    treatment: "cards",
    density: "comfortable",
    pattern: "glow",
    table: "signal",
    buttonShape: "pill",
    navPosition: "bottom-tab",
    layoutStructure: "social-feed",
  },
  {
    id: "editorial-paper",
    number: "08",
    name: "Editorial Paper",
    shortName: "PAPER JOURNAL",
    description: "高級な上質紙の質感と美しい明朝体活字。記事や運営告知を雑誌のように読ませるエレガント案。",
    bestFor: "プロモ記事・ニュース告知・運用レポート",
    tags: ["上質紙", "活字美", "品位"],
    bg: "#FBFBFA",
    surface: "#FFFFFF",
    surfaceRaised: "#F5F4F0",
    text: "#1C1917",
    muted: "#78716C",
    accent: "#E11D48",
    accent2: "#D97706",
    border: "#E7E5E4",
    radius: 2,
    shadow: "none",
    chrome: "minimal",
    treatment: "editorial",
    density: "balanced",
    pattern: "none",
    table: "outline",
    buttonShape: "sharp",
    navPosition: "split-header",
    layoutStructure: "editorial-stream",
  },
  {
    id: "ocean-breeze",
    number: "09",
    name: "Ocean Breeze",
    shortName: "OCEAN BLUE",
    description: "マニラのリゾートビーチを想起させる澄み渡るスカイブルー。遠征・ホテル・会場案内を旅感覚で楽しく見る案。",
    bestFor: "海外遠征・ホテル滞在・会場案内",
    tags: ["スカイブルー", "旅程", "リゾート"],
    bg: "#F0F9FF",
    surface: "#FFFFFF",
    surfaceRaised: "#E0F2FE",
    text: "#0C4A6E",
    muted: "#0369A1",
    accent: "#0EA5E9",
    accent2: "#14B8A6",
    border: "#BAE6FD",
    radius: 14,
    shadow: "0 12px 35px rgba(14,165,233,.1)",
    chrome: "floating",
    treatment: "cards",
    density: "comfortable",
    pattern: "stripe",
    table: "heritage",
    buttonShape: "soft",
    navPosition: "bottom-tab",
    layoutStructure: "timeline",
  },
  {
    id: "financial-minimal",
    number: "10",
    name: "Financial Minimal",
    shortName: "FINTECH PRO",
    description: "大手フィンテック・金融アプリのような、完璧な可読性と青基調の信頼感を持つ数字中心ダッシュボード案。",
    bestFor: "ポイント換算・残高・承認手続き",
    tags: ["フィンテック", "数字中心", "信頼感"],
    bg: "#F8FAFC",
    surface: "#FFFFFF",
    surfaceRaised: "#F1F5F9",
    text: "#090D16",
    muted: "#475569",
    accent: "#2563EB",
    accent2: "#059669",
    border: "#CBD5E1",
    radius: 6,
    shadow: "0 8px 30px rgba(37,99,235,.06)",
    chrome: "rail",
    treatment: "outline",
    density: "compact",
    pattern: "grid",
    table: "precision",
    buttonShape: "soft",
    navPosition: "sidebar",
    layoutStructure: "grid-dashboard",
  },
  {
    id: "mono-slate",
    number: "11",
    name: "Mono Slate",
    shortName: "MONO SLATE",
    description: "色付けを一切排し、明るいスレートグレーと漆黒の対比だけで構成された静寂なミニマルアート案。",
    bestFor: "長期閲覧・集中・アクセシビリティ",
    tags: ["モノトーン", "静寂", "構造美"],
    bg: "#F1F5F9",
    surface: "#FFFFFF",
    surfaceRaised: "#E2E8F0",
    text: "#0F172A",
    muted: "#64748B",
    accent: "#0F172A",
    accent2: "#475569",
    border: "#CBD5E1",
    radius: 2,
    shadow: "none",
    chrome: "minimal",
    treatment: "outline",
    density: "balanced",
    pattern: "none",
    table: "outline",
    buttonShape: "sharp",
    navPosition: "split-header",
    layoutStructure: "editorial-stream",
  },
  {
    id: "soft-cloud-mobile",
    number: "12",
    name: "Soft Cloud Mobile",
    shortName: "CLOUD MOBILE",
    description: "雲のように浮き立つやわらかなカードと超大型ボタン。スマホの片手操作を極限まで快適にしたデザイン。",
    bestFor: "スマホ第一・初めて使うプレイヤー",
    tags: ["巨大ボタン", "スマホ特化", "直感"],
    bg: "#F3F4F6",
    surface: "#FFFFFF",
    surfaceRaised: "#E5E7EB",
    text: "#1F2937",
    muted: "#6B7280",
    accent: "#FF3366",
    accent2: "#3B82F6",
    border: "#E5E7EB",
    radius: 24,
    shadow: "0 15px 40px rgba(0,0,0,.07)",
    chrome: "floating",
    treatment: "cards",
    density: "comfortable",
    pattern: "glow",
    table: "heritage",
    buttonShape: "3d",
    navPosition: "bottom-tab",
    layoutStructure: "hero-card",
  },
  {
    id: "sunlight-arena",
    number: "13",
    name: "Sunlight Arena",
    shortName: "SUN ARENA",
    description: "暖かな陽光のゴールドアンバー。ランキングや残時間の緊迫感を鮮やかに演出する熱量溢れるスポーツ案。",
    bestFor: "トーナメント・ランキング・競技演出",
    tags: ["ゴールド陽光", "熱量", "ランキング"],
    bg: "#FFFBEB",
    surface: "#FFFFFF",
    surfaceRaised: "#FEF3C7",
    text: "#451A03",
    muted: "#B45309",
    accent: "#EA580C",
    accent2: "#D97706",
    border: "#FDE68A",
    radius: 6,
    shadow: "0 10px 30px rgba(234,88,12,.1)",
    chrome: "bar",
    treatment: "terminal",
    density: "compact",
    pattern: "scan",
    table: "signal",
    buttonShape: "notch",
    navPosition: "top-bar",
    layoutStructure: "grid-dashboard",
  },
  {
    id: "frosted-glass-light",
    number: "14",
    name: "Frosted Glass Light",
    shortName: "AIR GLASS",
    description: "透明感あふれるすりガラスとやわらかなパステルグラデーション。次世代の透明感と浮遊感を醸し出す案。",
    bestFor: "先進的ショーケース・ブランドアピール",
    tags: ["すりガラス", "先進性", "エアリー"],
    bg: "linear-gradient(135deg, #E0E7FF 0%, #F3E8FF 50%, #FFE4E6 100%)",
    surface: "rgba(255,255,255,.75)",
    surfaceRaised: "rgba(255,255,255,.9)",
    text: "#1E1B4B",
    muted: "#6366F1",
    accent: "#4F46E5",
    accent2: "#EC4899",
    border: "rgba(255,255,255,.8)",
    radius: 16,
    shadow: "0 15px 45px rgba(99,102,241,.12)",
    chrome: "floating",
    treatment: "glass",
    density: "balanced",
    pattern: "glow",
    table: "precision",
    buttonShape: "glow",
    navPosition: "floating-pill",
    layoutStructure: "hero-card",
  },
  {
    id: "metro-transit-light",
    number: "15",
    name: "Metro Transit Light",
    shortName: "LIGHT TRANSIT",
    description: "白地に映えるモダンな路線図ラインとステップ番号。複雑な渡航申請や手続きを迷わず進められる案内案。",
    bestFor: "登録フロー・多段階渡航申請・店舗移動",
    tags: ["路線図", "明確な導線", "迷わない"],
    bg: "#F0F4F8",
    surface: "#FFFFFF",
    surfaceRaised: "#E2E8F0",
    text: "#1E293B",
    muted: "#64748B",
    accent: "#0284C7",
    accent2: "#EAB308",
    border: "#CBD5E1",
    radius: 8,
    shadow: "0 10px 30px rgba(2,132,199,.08)",
    chrome: "rail",
    treatment: "outline",
    density: "balanced",
    pattern: "grid",
    table: "precision",
    buttonShape: "soft",
    navPosition: "bottom-tab",
    layoutStructure: "timeline",
  },
];

const SCREENS: { id: ScreenId; label: string; short: string }[] = [
  { id: "home", label: "プレイヤーホーム", short: "HOME" },
  { id: "points", label: "ポイント", short: "POINTS" },
  { id: "session", label: "稼働中", short: "SESSION" },
  { id: "player", label: "プレイヤー詳細", short: "PLAYER" },
  { id: "admin", label: "管理ダッシュボード", short: "ADMIN" },
  { id: "floor", label: "テーブル・席", short: "FLOOR" },
  { id: "login", label: "ログイン", short: "LOGIN" },
  { id: "more", label: "管理メニュー", short: "MORE" },
];

function alpha(hex: string, opacity: number) {
  if (!hex.startsWith("#") || (hex.length !== 7 && hex.length !== 4)) return hex;
  const normalized = hex.length === 4
    ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
    : hex;
  const value = Number.parseInt(normalized.slice(1), 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red}, ${green}, ${blue}, ${opacity})`;
}

function patternBackground(design: DesignSystem): CSSProperties {
  if (design.pattern === "grid") {
    return {
      backgroundColor: design.bg,
      backgroundImage: `linear-gradient(${alpha(design.accent, 0.05)} 1px, transparent 1px), linear-gradient(90deg, ${alpha(design.accent, 0.05)} 1px, transparent 1px)`,
      backgroundSize: "24px 24px",
    };
  }
  if (design.pattern === "scan") {
    return {
      backgroundColor: design.bg,
      backgroundImage: `repeating-linear-gradient(0deg, transparent 0, transparent 5px, ${alpha(design.accent, 0.035)} 6px)`,
    };
  }
  if (design.pattern === "glow") {
    return {
      backgroundColor: design.bg,
      backgroundImage: `radial-gradient(circle at 82% 5%, ${alpha(design.accent, 0.2)}, transparent 34%), radial-gradient(circle at 10% 90%, ${alpha(design.accent2, 0.1)}, transparent 35%)`,
    };
  }
  if (design.pattern === "stripe") {
    return {
      backgroundColor: design.bg,
      backgroundImage: `linear-gradient(135deg, ${alpha(design.accent, 0.025)} 25%, transparent 25%, transparent 50%, ${alpha(design.accent, 0.025)} 50%, ${alpha(design.accent, 0.025)} 75%, transparent 75%)`,
      backgroundSize: "28px 28px",
    };
  }
  return { background: design.bg };
}

function cardStyle(design: DesignSystem, raised = false): CSSProperties {
  const shape = design.buttonShape;
  let radius = design.radius;
  if (shape === "pill") radius = Math.max(radius, 18);
  if (shape === "sharp") radius = 0;
  if (shape === "soft" || shape === "3d") radius = Math.max(radius, 14);

  let borderStyle = `1px solid ${design.border}`;
  if (design.treatment === "outline") borderStyle = `1.5px solid ${design.border}`;
  if (design.treatment === "editorial") borderStyle = `1px solid ${alpha(design.border, 0.6)}`;

  let shadow = "none";
  if (design.treatment === "glass") shadow = design.shadow;
  else if (raised) shadow = design.shadow;
  else if (shape === "3d") shadow = "0 4px 15px rgba(0,0,0,0.04)";

  return {
    background: raised ? design.surfaceRaised : design.surface,
    border: borderStyle,
    borderRadius: `${radius}px`,
    boxShadow: shadow,
    backdropFilter: design.treatment === "glass" ? "blur(20px)" : undefined,
  };
}

function actionStyle(design: DesignSystem, secondary = false): CSSProperties {
  const shape = design.buttonShape;
  let borderRadius = `${design.radius}px`;
  if (shape === "pill") borderRadius = "9999px";
  if (shape === "sharp") borderRadius = "0px";
  if (shape === "soft") borderRadius = "14px";
  if (shape === "3d") borderRadius = "12px";
  if (shape === "notch") borderRadius = "4px";
  if (shape === "glow") borderRadius = "16px";

  let shadow = "none";
  let border = secondary ? `1px solid ${design.border}` : `1px solid ${design.accent}`;
  let background = secondary ? "transparent" : design.accent;

  if (shape === "3d" && !secondary) {
    shadow = `0 4px 0 ${alpha(design.accent, 0.7)}, 0 6px 14px rgba(0,0,0,0.08)`;
    border = `1px solid ${design.accent}`;
  } else if (shape === "glow" && !secondary) {
    shadow = `0 4px 20px ${alpha(design.accent, 0.45)}`;
  } else if (shape === "pill" && !secondary) {
    shadow = `0 4px 14px ${alpha(design.accent, 0.22)}`;
  }

  return {
    background,
    border,
    borderRadius,
    boxShadow: shadow,
    color: secondary ? design.text : "#FFFFFF",
    fontWeight: shape === "sharp" ? 800 : 700,
    letterSpacing: shape === "sharp" ? "0.08em" : "normal",
    textTransform: shape === "sharp" ? "uppercase" : "none",
  };
}

function Eyebrow({ design, children }: { design: DesignSystem; children: ReactNode }) {
  return (
    <div
      className="text-[9px] font-black uppercase tracking-[0.18em]"
      style={{ color: design.accent }}
    >
      {children}
    </div>
  );
}

function Metric({
  design,
  label,
  value,
  suffix,
}: {
  design: DesignSystem;
  label: string;
  value: string;
  suffix?: string;
}) {
  const strip = design.treatment === "editorial" || design.treatment === "terminal";
  return (
    <div
      className={strip ? "border-t pt-2" : "p-3"}
      style={strip ? { borderColor: design.border } : cardStyle(design)}
    >
      <div className="text-[8px] font-bold" style={{ color: design.muted }}>{label}</div>
      <div className="mt-1 text-[20px] font-black tabular-nums" style={{ color: design.text }}>
        {value}<span className="ml-1 text-[8px] font-bold" style={{ color: design.muted }}>{suffix}</span>
      </div>
    </div>
  );
}

function ProgressBar({ design, value }: { design: DesignSystem; value: number }) {
  const radius = design.buttonShape === "sharp" ? "0px" : "9999px";
  return (
    <div className="h-1.5 overflow-hidden" style={{ background: alpha(design.muted, 0.18), borderRadius: radius }}>
      <div
        className="h-full"
        style={{ width: `${value}%`, background: `linear-gradient(90deg, ${design.accent}, ${design.accent2})`, borderRadius: radius }}
      />
    </div>
  );
}

function PreviewChrome({
  design,
  activeScreen,
  children,
}: {
  design: DesignSystem;
  activeScreen: ScreenId;
  children: ReactNode;
}) {
  const screen = SCREENS.find((item) => item.id === activeScreen)!;
  const isRail = design.chrome === "rail";
  const isBottomTab = design.navPosition === "bottom-tab";

  return (
    <div className="flex min-h-full flex-col justify-between" style={patternBackground(design)}>
      <div className="flex min-h-full flex-1">
        {isRail && (
          <div
            className="flex w-12 shrink-0 flex-col items-center border-r py-5"
            style={{ borderColor: design.border, background: design.surface }}
          >
            <div
              className="flex h-7 w-7 items-center justify-center text-[9px] font-black"
              style={{ background: design.accent, borderRadius: Math.max(2, design.radius), color: "white" }}
            >PB</div>
            <div className="mt-8 grid gap-4">
              {["01", "02", "03", "04", "05"].map((item, index) => (
                <span
                  key={item}
                  className="text-center text-[7px] font-black"
                  style={{ color: index === 0 ? design.accent : design.muted }}
                >{item}</span>
              ))}
            </div>
          </div>
        )}
        <div className="min-w-0 flex-1 flex flex-col">
          <header
            className={
              design.chrome === "floating"
                ? "mx-3 mt-3 flex items-center justify-between px-3 py-2.5"
                : "flex items-center justify-between border-b px-4 py-3"
            }
            style={
              design.chrome === "floating"
                ? cardStyle(design, true)
                : { borderColor: design.border, background: design.chrome === "minimal" ? "transparent" : design.surface }
            }
          >
            <div className="flex min-w-0 items-center gap-2.5">
              {!isRail && (
                <div
                  className="flex h-7 w-7 shrink-0 items-center justify-center text-[8px] font-black"
                  style={{ background: design.accent, borderRadius: Math.max(2, design.radius), color: "white" }}
                >PB</div>
              )}
              <div className="min-w-0">
                <div className="truncate text-[10px] font-black tracking-[0.08em]" style={{ color: design.text }}>
                  {design.shortName}
                </div>
                <div className="text-[7px] font-bold uppercase tracking-[0.14em]" style={{ color: design.muted }}>
                  {screen.short}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: design.accent2 }} />
              <span className="text-[9px] font-bold" style={{ color: design.muted }}>JA</span>
              <span className="text-[13px]" style={{ color: design.text }}>≡</span>
            </div>
          </header>

          <main
            className={`flex-1 ${design.density === "compact" ? "p-3" : design.density === "comfortable" ? "p-5" : "p-4"}`}
          >
            {children}
          </main>
        </div>
      </div>

      {isBottomTab && (
        <nav
          className="sticky bottom-0 z-10 flex items-center justify-around border-t px-2 py-2"
          style={{ background: design.surface, borderColor: design.border }}
        >
          {[
            { icon: "🏠", label: "ホーム" },
            { icon: "💎", label: "ポイント" },
            { icon: "⏱", label: "稼働中" },
            { icon: "👤", label: "マイページ" },
          ].map((tab, idx) => (
            <button key={tab.label} className="flex flex-col items-center gap-0.5 px-2 py-1">
              <span className="text-[14px]">{tab.icon}</span>
              <span
                className="text-[8px] font-bold"
                style={{ color: idx === 0 ? design.accent : design.muted }}
              >
                {tab.label}
              </span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

function HomeScreen({ design }: { design: DesignSystem }) {
  const layout = design.layoutStructure;

  // 1. Grid Dashboard (フロア・高密度・金融)
  if (layout === "grid-dashboard") {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <Eyebrow design={design}>SYSTEM DASHBOARD</Eyebrow>
          <span className="text-[9px] font-bold" style={{ color: design.accent2 }}>ONLINE</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Metric design={design} label="PTS BALANCE" value="4,517" suffix="pt" />
          <Metric design={design} label="ACTIVE ROOMS" value="2" suffix="st" />
          <Metric design={design} label="TOTAL HOURS" value="38.5" suffix="h" />
          <Metric design={design} label="RANKING" value="#4" suffix="pos" />
        </div>
        <button className="w-full py-3.5 text-[11px] font-black" style={actionStyle(design)}>
          ⚡ 稼働セッションを開始
        </button>
        <section className="p-4" style={cardStyle(design)}>
          <Eyebrow design={design}>PROMOTION STATUS</Eyebrow>
          <div className="mt-2 flex justify-between text-[11px] font-bold">
            <span style={{ color: design.text }}>マニラ春キャンペーン</span>
            <span style={{ color: design.accent }}>72%</span>
          </div>
          <div className="mt-2"><ProgressBar design={design} value={72} /></div>
        </section>
      </div>
    );
  }

  // 2. Timeline (旅程・コンシェルジュ・路線図)
  if (layout === "timeline") {
    return (
      <div className="space-y-4">
        <section className="p-4" style={cardStyle(design, true)}>
          <Eyebrow design={design}>STEP 01 / ROUTE ACTIVE</Eyebrow>
          <h2 className="mt-2 text-[20px] font-black" style={{ color: design.text }}>マニラ遠征コンシェルジュ</h2>
          <p className="mt-1 text-[10px]" style={{ color: design.muted }}>Metro Card Club & Solaire 承認済み</p>
        </section>
        <div className="space-y-2 pl-2 border-l-2" style={{ borderColor: design.accent }}>
          {[
            { step: "01", title: "店舗チェックイン", status: "完了", done: true },
            { step: "02", title: "2/5 NL レーキバック稼働", status: "進行中 (38.5h)", done: false },
            { step: "03", title: "達成ボーナス +500pt 受取", status: "未達成", done: false },
          ].map((item) => (
            <div key={item.step} className="p-3" style={cardStyle(design)}>
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-black" style={{ color: item.done ? design.accent : design.muted }}>STEP {item.step}</span>
                <span className="text-[8px] font-bold px-2 py-0.5 rounded-full" style={{ background: item.done ? alpha(design.accent, 0.15) : alpha(design.muted, 0.1), color: item.done ? design.accent : design.muted }}>{item.status}</span>
              </div>
              <h4 className="mt-1 text-[12px] font-bold" style={{ color: design.text }}>{item.title}</h4>
            </div>
          ))}
        </div>
        <button className="w-full py-3 text-[11px] font-black" style={actionStyle(design)}>
          稼働画面へ進む →
        </button>
      </div>
    );
  }

  // 3. Editorial Stream (活字・ニュース・VIP)
  if (layout === "editorial-stream") {
    return (
      <div className="space-y-5">
        <div className="border-b pb-3" style={{ borderColor: design.border }}>
          <Eyebrow design={design}>VOL. 2026 / OFFICIAL JOURNAL</Eyebrow>
          <h1 className="mt-2 text-[28px] font-black leading-none" style={{ color: design.text }}>
            taro_poker 様
          </h1>
          <p className="mt-2 text-[11px] leading-5" style={{ color: design.muted }}>
            今期の累計獲得ポイントは 4,517pt に到達しました。
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Metric design={design} label="保有ポイント" value="4,517" suffix="pt" />
          <Metric design={design} label="総プレイ時間" value="38.5" suffix="時間" />
        </div>
        <button className="w-full py-3 text-[11px] font-black" style={actionStyle(design)}>
          プレミアム特典を見る
        </button>
      </div>
    );
  }

  // 4. Compact Metrics (スポーツ・中継・数字特化)
  if (layout === "compact-metrics") {
    return (
      <div className="space-y-3">
        <section className="p-5 text-center" style={cardStyle(design, true)}>
          <Eyebrow design={design}>LIVE ACCUMULATION</Eyebrow>
          <div className="mt-2 text-[42px] font-black leading-none tabular-nums" style={{ color: design.accent }}>
            4,517 <span className="text-[14px]">PT</span>
          </div>
          <p className="mt-2 text-[9px] font-bold" style={{ color: design.muted }}>38.5 HOURS TOTAL</p>
          <button className="mt-4 w-full py-3 text-[11px] font-black" style={actionStyle(design)}>
            ▶ START SESSION NOW
          </button>
        </section>
        <div className="grid grid-cols-2 gap-2">
          {["稼働履歴", "ルール確認"].map((label) => (
            <button key={label} className="p-3 text-center text-[10px] font-bold" style={cardStyle(design)}>
              {label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // 5. Social Feed (ポップ・ソーシャル)
  if (layout === "social-feed") {
    return (
      <div className="space-y-4">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {["🔥 人気", "🏆 大会", "🎁 特典", "📍 マニラ"].map((tag, idx) => (
            <span
              key={tag}
              className="shrink-0 px-3 py-1.5 text-[9px] font-bold"
              style={actionStyle(design, idx !== 0)}
            >
              {tag}
            </span>
          ))}
        </div>
        <section className="p-4" style={cardStyle(design, true)}>
          <span className="text-[9px] font-black px-2 py-0.5 rounded-full" style={{ background: alpha(design.accent, 0.15), color: design.accent }}>注目キャンペーン</span>
          <h3 className="mt-2 text-[16px] font-black" style={{ color: design.text }}>マニラ春スペシャル</h3>
          <p className="mt-1 text-[10px]" style={{ color: design.muted }}>10時間で500ptの特別ボーナス付与中！</p>
          <button className="mt-3 w-full py-2.5 text-[10px] font-black" style={actionStyle(design)}>
            参加申請する
          </button>
        </section>
        <div className="grid grid-cols-2 gap-2">
          <Metric design={design} label="MY POINTS" value="4,517" suffix="pt" />
          <Metric design={design} label="PLAY TIME" value="38.5" suffix="h" />
        </div>
      </div>
    );
  }

  // 6. Default Hero Card (標準・本命)
  return (
    <div className="space-y-4">
      <section className="relative overflow-hidden p-5" style={cardStyle(design, true)}>
        <div
          className="absolute -right-10 -top-12 h-32 w-32 rounded-full blur-3xl"
          style={{ background: alpha(design.accent, 0.24) }}
        />
        <div className="relative">
          <Eyebrow design={design}>PLAYER STATUS / ACTIVE</Eyebrow>
          <h2 className="mt-3 text-[24px] font-black leading-tight" style={{ color: design.text }}>
            おかえりなさい、<br />taro_poker
          </h2>
          <p className="mt-2 text-[10px] leading-5" style={{ color: design.muted }}>
            承認済みの2ルームで、いつでも稼働を開始できます。
          </p>
          <button className="mt-4 px-5 py-2.5 text-[10px] font-black" style={actionStyle(design)}>
            稼働を開始する →
          </button>
        </div>
      </section>

      <div className="grid grid-cols-3 gap-2">
        <Metric design={design} label="POINTS" value="4,517" suffix="pt" />
        <Metric design={design} label="ROOMS" value="2" suffix="room" />
        <Metric design={design} label="PLAY" value="38.5" suffix="h" />
      </div>

      <section className="p-4" style={cardStyle(design)}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <Eyebrow design={design}>ACTIVE PROMOTION</Eyebrow>
            <h3 className="mt-2 text-[14px] font-black" style={{ color: design.text }}>マニラ春キャンペーン</h3>
            <p className="mt-1 text-[9px]" style={{ color: design.muted }}>2/5 NL・10時間達成で +500pt</p>
          </div>
          <span className="text-[16px] font-black" style={{ color: design.accent }}>72%</span>
        </div>
        <div className="mt-3"><ProgressBar design={design} value={72} /></div>
      </section>

      <div className="grid grid-cols-2 gap-2">
        {["稼働履歴", "プロモーション"].map((label, index) => (
          <button key={label} className="flex items-center justify-between p-3 text-left" style={cardStyle(design)}>
            <span className="text-[10px] font-bold" style={{ color: design.text }}>{label}</span>
            <span style={{ color: index === 0 ? design.accent : design.accent2 }}>↗</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function PointsScreen({ design }: { design: DesignSystem }) {
  const layout = design.layoutStructure;
  const activities = [
    ["Metro Card Club", "+320", "通常ポイント"],
    ["宿泊チケット", "-1,200", "ポイント利用"],
    ["プロモ達成", "+500", "ボーナス"],
  ];

  // 1. Grid Dashboard / Compact (数字＆高密度ウォレット)
  if (layout === "grid-dashboard" || layout === "compact-metrics") {
    return (
      <div className="space-y-3">
        <section className="p-4" style={cardStyle(design, true)}>
          <div className="flex items-center justify-between">
            <Eyebrow design={design}>PTS WALLET / ACTIVE</Eyebrow>
            <span className="text-[8px] font-bold px-2 py-0.5 rounded-full" style={{ background: alpha(design.accent, 0.15), color: design.accent }}>VERIFIED</span>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <div className="text-[36px] font-black leading-none tabular-nums" style={{ color: design.accent }}>
              4,517 <span className="text-[12px] font-bold" style={{ color: design.text }}>PT</span>
            </div>
            <button className="px-4 py-2 text-[9px] font-black" style={actionStyle(design)}>チャージ / 換算</button>
          </div>
        </section>
        <div className="grid grid-cols-2 gap-2">
          <Metric design={design} label="通常pt" value="4,017" suffix="pt" />
          <Metric design={design} label="ボーナスpt" value="500" suffix="pt" />
        </div>
        <section className="p-3" style={cardStyle(design)}>
          <div className="flex items-center justify-between text-[9px]">
            <span style={{ color: design.muted }}>次回有効期限 (2027.05.20)</span>
            <strong style={{ color: design.accent2 }}>2,140 pt</strong>
          </div>
          <div className="mt-2"><ProgressBar design={design} value={79} /></div>
        </section>
      </div>
    );
  }

  // 2. Timeline / Editorial Stream (活字・タイムライン)
  if (layout === "timeline" || layout === "editorial-stream") {
    return (
      <div className="space-y-4">
        <div className="border-b pb-3" style={{ borderColor: design.border }}>
          <Eyebrow design={design}>BALANCE & STATEMENT</Eyebrow>
          <div className="mt-1 text-[32px] font-black leading-none tabular-nums" style={{ color: design.text }}>
            4,517 <span className="text-[14px]" style={{ color: design.muted }}>pt</span>
          </div>
          <p className="mt-1 text-[9px]" style={{ color: design.muted }}>有効期限：2027年5月20日まで（あと287日）</p>
        </div>
        <div className="space-y-2 border-l-2 pl-3" style={{ borderColor: design.accent }}>
          {activities.map(([name, value, type], idx) => (
            <div key={name} className="p-3" style={cardStyle(design)}>
              <div className="flex justify-between items-center">
                <span className="text-[8px] font-bold uppercase tracking-wider" style={{ color: design.muted }}>0{idx + 1} / {type}</span>
                <span className="text-[11px] font-black" style={{ color: value.startsWith("+") ? design.accent : design.text }}>{value}pt</span>
              </div>
              <div className="mt-1 text-[11px] font-bold" style={{ color: design.text }}>{name}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 3. Default (標準・ポップ)
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <Eyebrow design={design}>AVAILABLE BALANCE</Eyebrow>
          <div className="mt-2 text-[40px] font-black leading-none tabular-nums" style={{ color: design.text }}>
            4,517<span className="ml-1 text-[11px]" style={{ color: design.muted }}>pt</span>
          </div>
        </div>
        <button className="px-4 py-2 text-[9px] font-black" style={actionStyle(design)}>使う</button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Metric design={design} label="通常ポイント" value="4,017" suffix="pt" />
        <Metric design={design} label="プロモポイント" value="500" suffix="pt" />
      </div>

      <section className="p-4" style={cardStyle(design, true)}>
        <div className="flex items-center justify-between">
          <Eyebrow design={design}>EXPIRATION</Eyebrow>
          <span className="text-[9px] font-bold" style={{ color: design.accent2 }}>あと 287日</span>
        </div>
        <div className="mt-3"><ProgressBar design={design} value={79} /></div>
        <p className="mt-2 text-[9px]" style={{ color: design.muted }}>次回失効予定 2027.05.20 / 2,140pt</p>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-[12px] font-black" style={{ color: design.text }}>最近の動き</h3>
          <span className="text-[8px] font-bold" style={{ color: design.muted }}>すべて表示</span>
        </div>
        <div className="overflow-hidden" style={cardStyle(design)}>
          {activities.map(([name, value, type], index) => (
            <div
              key={name}
              className="flex items-center justify-between border-b px-3 py-3 last:border-b-0"
              style={{ borderColor: design.border }}
            >
              <div>
                <div className="text-[10px] font-bold" style={{ color: design.text }}>{name}</div>
                <div className="mt-0.5 text-[8px]" style={{ color: design.muted }}>{type} · 08/0{6 - index}</div>
              </div>
              <span className="text-[11px] font-black tabular-nums" style={{ color: value.startsWith("+") ? design.accent2 : design.text }}>
                {value}pt
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function SessionScreen({ design }: { design: DesignSystem }) {
  const layout = design.layoutStructure;

  // 1. Compact / Sports (実況巨大タイマー)
  if (layout === "compact-metrics" || layout === "grid-dashboard") {
    return (
      <div className="space-y-3 text-center">
        <section className="p-6" style={cardStyle(design, true)}>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full mb-3" style={{ background: alpha(design.accent, 0.15) }}>
            <span className="h-2 w-2 rounded-full animate-pulse" style={{ background: design.accent }} />
            <span className="text-[9px] font-black tracking-widest text-[#E8192C]" style={{ color: design.accent }}>LIVE SESSION</span>
          </div>
          <div className="text-[52px] font-black leading-none tracking-tight tabular-nums" style={{ color: design.text }}>
            02:15:07
          </div>
          <p className="mt-2 text-[10px] font-bold" style={{ color: design.muted }}>Metro Card Club · Table 2 · 1/2 NL</p>
          <div className="mt-4 flex gap-2">
            <button className="flex-1 py-3 text-[10px] font-black" style={actionStyle(design, true)}>休憩</button>
            <button className="flex-1 py-3 text-[10px] font-black" style={actionStyle(design)}>終了する</button>
          </div>
        </section>
      </div>
    );
  }

  // 2. Timeline / Step (ステップ案内)
  if (layout === "timeline") {
    return (
      <div className="space-y-4">
        <section className="p-4" style={cardStyle(design, true)}>
          <Eyebrow design={design}>SESSION IN PROGRESS</Eyebrow>
          <div className="mt-2 flex items-baseline justify-between">
            <h2 className="text-[28px] font-black tabular-nums" style={{ color: design.text }}>02:15:07</h2>
            <span className="text-[10px] font-bold" style={{ color: design.accent2 }}>+225 pt 獲得見込</span>
          </div>
        </section>
        <div className="space-y-2 border-l-2 pl-3" style={{ borderColor: design.accent }}>
          <div className="p-3" style={cardStyle(design)}>
            <span className="text-[8px] font-bold" style={{ color: design.accent }}>STEP 1: CHECK-IN</span>
            <div className="text-[11px] font-bold" style={{ color: design.text }}>Metro Card Club Table 2 (Seat #6)</div>
          </div>
          <div className="p-3" style={cardStyle(design)}>
            <span className="text-[8px] font-bold" style={{ color: design.accent2 }}>STEP 2: PLAYING</span>
            <div className="text-[11px] font-bold" style={{ color: design.text }}>1/2 NL レーキバック適用中</div>
          </div>
        </div>
        <button className="w-full py-3 text-[11px] font-black" style={actionStyle(design)}>
          セッションを終了して集計
        </button>
      </div>
    );
  }

  // 3. Default
  return (
    <div className="space-y-4">
      <section className="overflow-hidden" style={cardStyle(design, true)}>
        <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: design.border }}>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full" style={{ background: design.accent, boxShadow: `0 0 14px ${design.accent}` }} />
            <span className="text-[9px] font-black uppercase tracking-[0.16em]" style={{ color: design.text }}>Playing now</span>
          </div>
          <span className="text-[10px] font-black" style={{ color: design.accent2 }}>SEAT #6</span>
        </div>
        <div className="px-4 py-7 text-center">
          <div className="text-[48px] font-black leading-none tracking-[-0.04em] tabular-nums" style={{ color: design.text }}>
            02:15:07
          </div>
          <p className="mt-3 text-[9px]" style={{ color: design.muted }}>休憩合計 00:15:00</p>
        </div>
        <div className="grid grid-cols-3 border-t" style={{ borderColor: design.border }}>
          {["Metro", "Table 2", "1/2 NL"].map((item) => (
            <div key={item} className="border-r px-2 py-3 text-center text-[9px] font-bold last:border-r-0" style={{ borderColor: design.border, color: design.text }}>
              {item}
            </div>
          ))}
        </div>
      </section>

      <section className="p-4" style={cardStyle(design)}>
        <div className="flex items-center justify-between text-[9px]">
          <span style={{ color: design.muted }}>開始時刻</span>
          <strong style={{ color: design.text }}>2026.08.06 13:45</strong>
        </div>
        <div className="mt-3 flex items-center justify-between text-[9px]">
          <span style={{ color: design.muted }}>現在の獲得見込</span>
          <strong style={{ color: design.accent2 }}>+225 pt</strong>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-2">
        <button className="py-3 text-[10px] font-black" style={actionStyle(design, true)}>休憩にする</button>
        <button className="py-3 text-[10px] font-black" style={{ ...actionStyle(design), background: design.accent }}>稼働を終了</button>
      </div>
    </div>
  );
}

function PlayerScreen({ design }: { design: DesignSystem }) {
  const layout = design.layoutStructure;

  // 1. Editorial / Mono (雑誌・名刺風)
  if (layout === "editorial-stream") {
    return (
      <div className="space-y-4">
        <div className="border-b pb-4" style={{ borderColor: design.border }}>
          <Eyebrow design={design}>PLAYER PROFILE / TIER 3</Eyebrow>
          <h1 className="mt-2 text-[26px] font-black leading-none" style={{ color: design.text }}>taro_poker</h1>
          <p className="mt-1 text-[10px]" style={{ color: design.muted }}>TARO YAMADA (taro@example.com)</p>
        </div>
        <div className="space-y-2">
          {[
            ["ステータス", "VERIFIED PLAYER"],
            ["承認店舗", "Metro Card Club, Solaire"],
            ["累計時間", "38.5 Hours"],
            ["保有ポイント", "4,517 Points"],
          ].map(([label, val]) => (
            <div key={label} className="flex justify-between p-3 border-b text-[10px]" style={{ borderColor: design.border }}>
              <span style={{ color: design.muted }}>{label}</span>
              <strong style={{ color: design.text }}>{val}</strong>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 2. Default
  const steps = [
    ["01", "仮登録", "完了"],
    ["02", "プロモ承認", "完了"],
    ["03", "カード登録", "進行中"],
  ];
  return (
    <div className="space-y-4">
      <section className="p-4" style={cardStyle(design, true)}>
        <div className="flex items-center gap-3">
          <div
            className="flex h-14 w-14 items-center justify-center text-[16px] font-black"
            style={{ background: `linear-gradient(135deg, ${design.accent}, ${design.accent2})`, borderRadius: Math.max(4, design.radius), color: "white" }}
          >TP</div>
          <div className="min-w-0 flex-1">
            <Eyebrow design={design}>PLAYER ID / 0048</Eyebrow>
            <h2 className="mt-1 text-[20px] font-black" style={{ color: design.text }}>taro_poker</h2>
            <p className="text-[8px]" style={{ color: design.muted }}>TARO YAMADA · taro@example.com</p>
          </div>
        </div>
      </section>

      <section className="p-4" style={cardStyle(design)}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[11px] font-black" style={{ color: design.text }}>登録ステータス</h3>
          <span className="text-[9px] font-bold" style={{ color: design.accent }}>2 / 3 完了</span>
        </div>
        <div className="space-y-3">
          {steps.map(([number, label, status], index) => (
            <div key={number} className="flex items-center gap-3">
              <div
                className="flex h-7 w-7 items-center justify-center text-[8px] font-black"
                style={{
                  background: index < 2 ? design.accent : "transparent",
                  border: `1px solid ${index < 2 ? design.accent : design.border}`,
                  borderRadius: Math.max(2, design.radius),
                  color: index < 2 ? "white" : design.muted,
                }}
              >{number}</div>
              <div className="flex-1 text-[10px] font-bold" style={{ color: design.text }}>{label}</div>
              <div className="text-[8px] font-bold" style={{ color: index < 2 ? design.accent2 : design.muted }}>{status}</div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-2">
        <Metric design={design} label="累計稼働" value="38.5" suffix="h" />
        <Metric design={design} label="ポイント" value="4,517" suffix="pt" />
      </div>
    </div>
  );
}

function AdminScreen({ design }: { design: DesignSystem }) {
  const layout = design.layoutStructure;
  const rows = [
    ["taro_poker", "プロモ申請", "確認待ち"],
    ["hanako_aces", "ポイント付与", "承認待ち"],
    ["kenta_bluff", "稼働中", "2h 15m"],
  ];

  // 1. Grid Dashboard / Compact (オペレーション管理画面)
  if (layout === "grid-dashboard" || layout === "compact-metrics") {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Eyebrow design={design}>OPERATIONS SYSTEM</Eyebrow>
          <span className="text-[8px] font-bold text-emerald-600">LIVE MONITOR</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Metric design={design} label="登録プレイヤー" value="128" suffix="名" />
          <Metric design={design} label="稼働中" value="12" suffix="名" />
        </div>
        <section className="p-3" style={cardStyle(design, true)}>
          <div className="mb-2 flex items-center justify-between text-[10px] font-bold">
            <span style={{ color: design.text }}>承認タスクキュー (7件)</span>
            <span style={{ color: design.accent }}>一括処理</span>
          </div>
          {rows.map(([name, type, status], idx) => (
            <div key={name} className="flex justify-between items-center py-2 border-b text-[9px] last:border-0" style={{ borderColor: design.border }}>
              <div>
                <strong style={{ color: design.text }}>{name}</strong>
                <span className="ml-2 text-[8px]" style={{ color: design.muted }}>{type}</span>
              </div>
              <span className="px-2 py-0.5 rounded text-[8px] font-bold" style={{ background: alpha(design.accent, 0.15), color: design.accent }}>{status}</span>
            </div>
          ))}
        </section>
      </div>
    );
  }

  // 2. Default
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between">
        <div>
          <Eyebrow design={design}>ADMIN CONTROL</Eyebrow>
          <h2 className="mt-1 text-[22px] font-black" style={{ color: design.text }}>Dashboard</h2>
        </div>
        <span className="text-[8px] font-bold" style={{ color: design.muted }}>08.06 / 15:00 JST</span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Metric design={design} label="登録プレイヤー" value="128" suffix="人" />
        <Metric design={design} label="現在稼働中" value="12" suffix="人" />
        <Metric design={design} label="承認待ち" value="7" suffix="件" />
        <Metric design={design} label="本日付与予定" value="8,420" suffix="pt" />
      </div>

      <section className="overflow-hidden" style={cardStyle(design, true)}>
        <div className="flex items-center justify-between border-b px-3 py-2.5" style={{ borderColor: design.border }}>
          <span className="text-[10px] font-black" style={{ color: design.text }}>対応が必要な項目</span>
          <span className="text-[8px] font-black" style={{ color: design.accent }}>VIEW ALL</span>
        </div>
        {rows.map(([name, type, status], index) => (
          <div key={name} className="grid grid-cols-[1fr_auto] gap-3 border-b px-3 py-3 last:border-0" style={{ borderColor: design.border }}>
            <div>
              <div className="text-[10px] font-bold" style={{ color: design.text }}>{name}</div>
              <div className="mt-0.5 text-[8px]" style={{ color: design.muted }}>{type}</div>
            </div>
            <span className="self-center text-[8px] font-black" style={{ color: index === 2 ? design.accent2 : design.accent }}>{status}</span>
          </div>
        ))}
      </section>
    </div>
  );
}

const SEAT_POSITIONS = [
  [28, 10], [50, 7], [72, 10], [92, 42], [78, 84], [50, 92], [22, 84], [8, 42], [50, 48],
] as const;

function FloorScreen({ design }: { design: DesignSystem }) {
  const felt = design.table === "lounge"
    ? "#332818"
    : design.table === "signal"
      ? alpha(design.accent, 0.18)
      : design.table === "precision"
        ? "#101C22"
        : design.table === "outline"
          ? "transparent"
          : "#123A2B";
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between">
        <div>
          <Eyebrow design={design}>FLOOR / METRO CARD CLUB</Eyebrow>
          <h2 className="mt-1 text-[20px] font-black" style={{ color: design.text }}>Table 2</h2>
        </div>
        <div className="text-right text-[8px]" style={{ color: design.muted }}>
          <strong className="block text-[12px]" style={{ color: design.accent2 }}>5 / 9</strong>着席
        </div>
      </div>

      <section className="relative aspect-[4/3] overflow-hidden" style={cardStyle(design, true)}>
        <div
          className="absolute left-[14%] top-[25%] h-[50%] w-[72%] rounded-[50%] border-[7px]"
          style={{
            background: felt,
            borderColor: design.table === "heritage" ? "#5B402C" : design.accent,
            boxShadow: design.table === "signal" ? `0 0 36px ${alpha(design.accent, 0.24)}` : "inset 0 0 30px rgba(0,0,0,.35)",
          }}
        >
          <div className="absolute inset-3 rounded-[50%] border" style={{ borderColor: alpha(design.accent2, 0.25) }} />
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[9px] font-black tracking-[0.15em]" style={{ color: design.accent2 }}>1 / 2 NL</span>
            <span className="mt-1 text-[7px]" style={{ color: design.muted }}>TABLE 2</span>
          </div>
        </div>
        {SEAT_POSITIONS.map(([left, top], index) => {
          const occupied = [1, 2, 4, 6, 7].includes(index);
          const onBreak = index === 4;
          return (
            <button
              key={index}
              className="absolute flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center border text-[9px] font-black"
              style={{
                left: `${left}%`,
                top: `${top}%`,
                background: occupied ? (onBreak ? alpha(design.accent2, 0.28) : design.accent) : design.surfaceRaised,
                borderColor: onBreak ? design.accent2 : occupied ? design.accent : design.border,
                borderRadius: design.buttonShape === "pill" ? 999 : design.buttonShape === "sharp" ? 0 : 8,
                color: occupied ? "#FFFFFF" : design.muted,
                boxShadow: occupied ? `0 0 15px ${alpha(onBreak ? design.accent2 : design.accent, 0.24)}` : "none",
              }}
            >{index + 1}</button>
          );
        })}
      </section>

      <div className="grid grid-cols-3 gap-2 text-center">
        {[['稼働中', '4', design.accent], ['休憩中', '1', design.accent2], ['空席', '4', design.muted]].map(([label, value, color]) => (
          <div key={label} className="p-2" style={cardStyle(design)}>
            <div className="text-[7px]" style={{ color: design.muted }}>{label}</div>
            <div className="mt-1 text-[16px] font-black" style={{ color }}>{value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function LoginScreen({ design }: { design: DesignSystem }) {
  return (
    <div className="flex min-h-[520px] items-center justify-center py-4">
      <section className="w-full p-5" style={cardStyle(design, true)}>
        <div className="text-center">
          <div
            className="mx-auto flex h-12 w-12 items-center justify-center text-[13px] font-black"
            style={{ background: design.accent, borderRadius: design.buttonShape === "pill" ? 999 : design.buttonShape === "sharp" ? 0 : 8, color: "white" }}
          >PB</div>
          <Eyebrow design={design}><span className="mt-3 block">WELCOME BACK</span></Eyebrow>
          <h2 className="mt-1 text-[22px] font-black" style={{ color: design.text }}>ログイン</h2>
        </div>

        <div className="mt-5 space-y-3">
          {["メールアドレス", "パスワード"].map((label, index) => (
            <label key={label} className="block">
              <span className="mb-1 block text-[8px] font-bold" style={{ color: design.muted }}>{label}</span>
              <div className="flex h-10 items-center border px-3 text-[10px]" style={{ ...cardStyle(design), color: index === 0 ? design.text : design.muted }}>
                {index === 0 ? "taro@example.com" : "••••••••••••"}
              </div>
            </label>
          ))}
        </div>
        <button className="mt-4 w-full py-3 text-[10px] font-black" style={actionStyle(design)}>ログイン</button>
      </section>
    </div>
  );
}

function MoreScreen({ design }: { design: DesignSystem }) {
  const groups = [
    ["運用", ["稼動の強制終了", "プロモ申請承認", "稼働時間修正申請"]],
    ["マスタ", ["プレイヤー管理", "国・ルーム管理", "テーブル・レート"]],
    ["ポイント設計", ["店舗別ポイント設定", "キャンペーン / ルール", "換算レート"]],
  ] as const;

  const layout = design.layoutStructure;

  // 1. Grid Dashboard (2列グリッドメニュー)
  if (layout === "grid-dashboard" || layout === "compact-metrics") {
    return (
      <div className="space-y-4">
        <div>
          <Eyebrow design={design}>GRID MENU SYSTEM</Eyebrow>
          <h2 className="mt-1 text-[20px] font-black" style={{ color: design.text }}>機能メニュー</h2>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {groups.flatMap(([title, items]) => items.map((item) => (
            <button key={item} className="p-3 text-left flex flex-col justify-between h-20" style={cardStyle(design)}>
              <span className="text-[8px] font-bold" style={{ color: design.muted }}>{title}</span>
              <span className="text-[10px] font-bold leading-tight" style={{ color: design.text }}>{item}</span>
            </button>
          )))}
        </div>
      </div>
    );
  }

  // 2. Default
  return (
    <div className="space-y-5">
      <div>
        <Eyebrow design={design}>ADMIN NAVIGATION</Eyebrow>
        <h2 className="mt-1 text-[22px] font-black" style={{ color: design.text }}>その他</h2>
        <p className="mt-1 text-[9px]" style={{ color: design.muted }}>管理者機能を目的別に整理しています</p>
      </div>
      {groups.map(([title, items], groupIndex) => (
        <section key={title}>
          <div className="mb-2 flex items-center gap-2">
            <span className="text-[8px] font-black" style={{ color: design.accent }}>0{groupIndex + 1}</span>
            <span className="text-[9px] font-black uppercase tracking-[0.14em]" style={{ color: design.muted }}>{title}</span>
          </div>
          <div className="overflow-hidden" style={cardStyle(design)}>
            {items.map((item, index) => (
              <div key={item} className="flex items-center justify-between border-b px-3 py-3 last:border-0" style={{ borderColor: design.border }}>
                <span className="text-[10px] font-bold" style={{ color: design.text }}>{item}</span>
                <span className="text-[12px]" style={{ color: index === 0 && groupIndex === 0 ? design.accent : design.muted }}>→</span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function ScreenPreview({ design, screen }: { design: DesignSystem; screen: ScreenId }) {
  let content: ReactNode;
  switch (screen) {
    case "points": content = <PointsScreen design={design} />; break;
    case "session": content = <SessionScreen design={design} />; break;
    case "player": content = <PlayerScreen design={design} />; break;
    case "admin": content = <AdminScreen design={design} />; break;
    case "floor": content = <FloorScreen design={design} />; break;
    case "login": content = <LoginScreen design={design} />; break;
    case "more": content = <MoreScreen design={design} />; break;
    default: content = <HomeScreen design={design} />;
  }
  return <PreviewChrome design={design} activeScreen={screen}>{content}</PreviewChrome>;
}

const STORAGE_KEY = "poker-banana-design-system-v2";

export default function DesignSelectorContent() {
  const [activeId, setActiveId] = useState(DESIGNS[0].id);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [activeScreen, setActiveScreen] = useState<ScreenId>("home");
  const [showAllScreens, setShowAllScreens] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && DESIGNS.some((design) => design.id === saved)) {
      setActiveId(saved);
      setSavedId(saved);
    }
  }, []);

  const activeDesign = useMemo(
    () => DESIGNS.find((design) => design.id === activeId) ?? DESIGNS[0],
    [activeId],
  );

  function saveDesign() {
    window.localStorage.setItem(STORAGE_KEY, activeDesign.id);
    setSavedId(activeDesign.id);
  }

  return (
    <div className="min-h-screen bg-[#080A0D] text-[#F4F5F7]">
      <header className="border-b border-white/10 bg-[#0B0E11] px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-10 w-10 items-center justify-center rounded-[4px] bg-[#E8192C] text-[11px] font-black text-white"
            >PB</Link>
            <div>
              <div className="text-[10px] font-black tracking-[0.18em] text-[#E8192C]">DESIGN LAB / 2026</div>
              <h1 className="text-[18px] font-black sm:text-[22px]">Poker Banana UIデザイン比較</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-white/10 px-3 py-1.5 text-[10px] font-bold text-[#9CA3AF]">
              ライトテーマ中心・15案
            </span>
            <Link href="/" className="rounded-full border border-white/10 px-3 py-1.5 text-[10px] font-bold text-white">
              ホームへ
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1680px] lg:grid-cols-[390px_minmax(0,1fr)]">
        <aside className="border-b border-white/10 bg-[#0E1116] p-4 lg:sticky lg:top-0 lg:h-[calc(100vh-73px)] lg:overflow-y-auto lg:border-b-0 lg:border-r sm:p-5">
          <div className="rounded-[5px] border border-white/10 bg-[#141820] p-4">
            <div className="text-[10px] font-black tracking-[0.16em] text-[#E8192C]">01 / DESIGN DIRECTION</div>
            <h2 className="mt-2 text-[17px] font-black">ライトモード中心の最新デザイン案</h2>
            <p className="mt-2 text-[11px] leading-5 text-[#9CA3AF]">
              清潔感溢れる純白・アイボリー・ミント・フィンテックライト・明るいグラデーションすりガラスまで、視認性と美しさを追求した全15テーマの最新コレクションです。
            </p>
          </div>

          <div className="mt-4 space-y-2">
            {DESIGNS.map((design) => {
              const selected = design.id === activeDesign.id;
              const saved = design.id === savedId;
              return (
                <button
                  key={design.id}
                  type="button"
                  data-allow-wrap="true"
                  onClick={() => setActiveId(design.id)}
                  className="w-full border p-3 text-left transition"
                  style={{
                    background: selected ? alpha(design.accent, 0.09) : "#11151B",
                    borderColor: selected ? design.accent : "rgba(255,255,255,.08)",
                    borderRadius: 5,
                    boxShadow: selected ? `inset 3px 0 0 ${design.accent}` : "none",
                  }}
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 text-[10px] font-black tabular-nums" style={{ color: selected ? design.accent : "#616A78" }}>
                      {design.number}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-[12px] font-black text-[#F4F5F7]">{design.name}</h3>
                        {saved && <span className="text-[8px] font-black text-[#42D392]">保存済み</span>}
                      </div>
                      <p className="mt-1 text-[9px] leading-4 text-[#8B93A1]">{design.description}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {design.tags.map((tag) => (
                          <span key={tag} className="rounded-full border border-white/10 px-2 py-0.5 text-[7px] font-bold text-[#ABB2BE]">
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-1 pt-0.5">
                      <span className="h-3 w-3 rounded-full" style={{ background: design.accent }} />
                      <span className="h-3 w-3 rounded-full" style={{ background: design.accent2 }} />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        <main className="min-w-0 p-4 sm:p-6 lg:p-8">
          <section className="mx-auto max-w-[1180px]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-[10px] font-black tracking-[0.16em]" style={{ color: activeDesign.accent }}>
                  {activeDesign.number} / SELECTED DIRECTION
                </div>
                <h2 className="mt-2 text-[clamp(26px,4vw,46px)] font-black leading-none">{activeDesign.name}</h2>
                <p className="mt-3 max-w-2xl text-[12px] leading-6 text-[#9CA3AF]">{activeDesign.description}</p>
                <p className="mt-1 text-[10px] font-bold text-[#D7DAE0]">最適用途：{activeDesign.bestFor}</p>
              </div>
              <button
                type="button"
                onClick={saveDesign}
                disabled={savedId === activeDesign.id}
                className="rounded-[3px] px-5 py-3 text-[11px] font-black text-white disabled:opacity-45"
                style={{ background: activeDesign.accent }}
              >
                {savedId === activeDesign.id ? "選定候補として保存済み" : "この案を選定候補に保存"}
              </button>
            </div>

            <div className="mt-6 rounded-[5px] border border-white/10 bg-[#0E1116] p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {SCREENS.map((screen) => (
                    <button
                      key={screen.id}
                      type="button"
                      onClick={() => {
                        setActiveScreen(screen.id);
                        setShowAllScreens(false);
                      }}
                      className="rounded-[3px] border px-3 py-2 text-[9px] font-black transition"
                      style={{
                        background: !showAllScreens && activeScreen === screen.id ? activeDesign.accent : "transparent",
                        borderColor: !showAllScreens && activeScreen === screen.id ? activeDesign.accent : "rgba(255,255,255,.1)",
                        color: !showAllScreens && activeScreen === screen.id ? "white" : "#A2A9B4",
                      }}
                    >{screen.label}</button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllScreens((current) => !current)}
                  className="rounded-[3px] border px-3 py-2 text-[9px] font-black"
                  style={{
                    borderColor: showAllScreens ? activeDesign.accent : "rgba(255,255,255,.1)",
                    color: showAllScreens ? activeDesign.accent : "#A2A9B4",
                  }}
                >
                  {showAllScreens ? "1画面で比較" : "8画面を一覧"}
                </button>
              </div>
            </div>

            {showAllScreens ? (
              <div className="mt-6 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                {SCREENS.map((screen) => (
                  <div key={screen.id}>
                    <div className="mb-2 flex items-center justify-between px-1">
                      <span className="text-[10px] font-black text-white">{screen.label}</span>
                      <span className="text-[8px] font-bold text-[#6B7280]">{screen.short}</span>
                    </div>
                    <div
                      className="mx-auto h-[650px] w-full max-w-[390px] overflow-y-auto border-[8px] border-[#20252E] bg-black shadow-2xl"
                      style={{ borderRadius: Math.max(12, activeDesign.radius + 10) }}
                    >
                      <ScreenPreview design={activeDesign} screen={screen.id} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-7 grid items-start gap-7 xl:grid-cols-[minmax(0,430px)_minmax(300px,1fr)]">
                <div
                  className="mx-auto h-[760px] w-full max-w-[410px] overflow-y-auto border-[10px] border-[#20252E] bg-black shadow-[0_32px_90px_rgba(0,0,0,.55)]"
                  style={{ borderRadius: Math.max(14, activeDesign.radius + 14) }}
                >
                  <ScreenPreview design={activeDesign} screen={activeScreen} />
                </div>

                <div className="space-y-4">
                  <section className="rounded-[5px] border border-white/10 bg-[#11151B] p-5">
                    <div className="text-[9px] font-black tracking-[0.16em] text-[#6B7280]">DIFFERENTIATION</div>
                    <h3 className="mt-2 text-[17px] font-black">この案の差別化ポイント</h3>
                    <div className="mt-4 grid gap-2 sm:grid-cols-3 xl:grid-cols-1">
                      {activeDesign.tags.map((tag, index) => (
                        <div key={tag} className="flex items-center gap-3 border-t border-white/10 py-3">
                          <span className="text-[10px] font-black" style={{ color: activeDesign.accent }}>0{index + 1}</span>
                          <span className="text-[11px] font-bold text-[#E5E7EB]">{tag}</span>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="rounded-[5px] border border-white/10 bg-[#11151B] p-5">
                    <div className="text-[9px] font-black tracking-[0.16em] text-[#6B7280]">SYSTEM TOKENS</div>
                    <div className="mt-4 grid grid-cols-2 gap-3 text-[10px]">
                      <div className="rounded-[3px] border border-white/10 p-3">
                        <span className="block text-[#6B7280]">情報密度</span>
                        <strong className="mt-1 block capitalize text-white">{activeDesign.density}</strong>
                      </div>
                      <div className="rounded-[3px] border border-white/10 p-3">
                        <span className="block text-[#6B7280]">レイアウト</span>
                        <strong className="mt-1 block capitalize text-white">{activeDesign.treatment}</strong>
                      </div>
                      <div className="rounded-[3px] border border-white/10 p-3">
                        <span className="block text-[#6B7280]">角丸</span>
                        <strong className="mt-1 block text-white">{activeDesign.radius}px</strong>
                      </div>
                      <div className="rounded-[3px] border border-white/10 p-3">
                        <span className="block text-[#6B7280]">ナビゲーション</span>
                        <strong className="mt-1 block capitalize text-white">{activeDesign.chrome}</strong>
                      </div>
                    </div>
                    <div className="mt-4 flex gap-2">
                      {[activeDesign.bg, activeDesign.surface, activeDesign.accent, activeDesign.accent2, activeDesign.text].map((color, index) => (
                        <div key={`${color}-${index}`} className="h-9 flex-1 rounded-[2px] border border-white/10" style={{ background: color }} title={color} />
                      ))}
                    </div>
                  </section>
                </div>
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
