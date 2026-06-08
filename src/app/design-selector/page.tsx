"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";

// ─── 1. デザインテーマ案 ───────────────────────────────────────────────
const THEMES = [
  { id: "analytics-calendar", name: "Analytics Calendar", desc: "折れ線グラフ・円形ゲージ・稼働カレンダーで状況を一画面に集約" },
  { id: "analytics-kpi", name: "KPI Growth", desc: "棒グラフと面グラフで月次のポイント推移を強く見せる分析画面" },
  { id: "analytics-flow", name: "Insight Flow", desc: "大きな波形グラフとランキング形式で成果を見せるビジュアル重視案" },
  { id: "dashboard", name: "Dashboard Draft", desc: "ポイント・稼働状況・履歴を一覧しやすい実務ダッシュボード風" },
  { id: "cyberpunk", name: "Cyberpunk Neo", desc: "ネオンカラー、近未来サイバーパンク調のデジタルスタイル" },
  { id: "midnight", name: "Midnight Luxury", desc: "高級感ある深みのあるパープルとゴールドの輝き" },
  { id: "nordic", name: "Nordic Clean", desc: "洗練されたモノトーンとシンプルな北欧調ミニマリズム" },
  { id: "sunset", name: "Vibrant Sunset", desc: "夕暮れのようなグラデーションと暖色系アクティブスタイル" },
  { id: "emerald", name: "Emerald Casino", desc: "伝統的なカジノのエメラルドグリーンとクラシックゴールド" },
  { id: "carbon", name: "Carbon Tech", desc: "炭素繊維をイメージしたダークグレーとシャープなライム" },
  { id: "tokyo", name: "Tokyo Neon Night", desc: "東京の夜をイメージしたシアンとマゼンタのコントラスト" },
  { id: "slate", name: "Minimal Slate", desc: "ニュアンスグレーを基調としたフラットでモダンな外観" },
  { id: "royal", name: "Royal Velvet", desc: "気品あるロイヤルブルーとプラチナシルバーの上質な質感" },
  { id: "glass", name: "Aero Glass", desc: "すりガラス（グラスモルフィズム）と鮮やかな背景グラブ" },
  // ─── 追加 5種（異なる方向性） ───
  { id: "retro", name: "Retro Arcade", desc: "8bitピクセルアート風、ドット絵テイストのレトロゲーム感" },
  { id: "washi", name: "和紙 Washi", desc: "和紙の質感と墨文字を彷彿とさせる日本伝統の落ち着き" },
  { id: "brutalist", name: "Brutalist Raw", desc: "装飾を排した生々しいコンクリート調ブルータリズム" },
  { id: "aurora", name: "Aurora Borealis", desc: "オーロラのように揺らめく幻想的なグラデーション空間" },
  { id: "steampunk", name: "Steampunk Brass", desc: "真鍮と歯車のヴィンテージ機械仕掛けスタイル" },
];

// ─── 2. 個別色合い 5種類 ───────────────────────────────────────────────────
const COLORS = [
  { id: "red", name: "Passion Red", primary: "#EF4444", secondary: "#FEE2E2", primaryBg: "rgba(239, 68, 68, 0.1)", glow: "rgba(239, 68, 68, 0.4)" },
  { id: "blue", name: "Ocean Blue", primary: "#3B82F6", secondary: "#DBEAFE", primaryBg: "rgba(59, 130, 246, 0.1)", glow: "rgba(59, 130, 246, 0.4)" },
  { id: "green", name: "Forest Green", primary: "#10B981", secondary: "#D1FAE5", primaryBg: "rgba(16, 185, 129, 0.1)", glow: "rgba(16, 185, 129, 0.4)" },
  { id: "gold", name: "Golden Hour", primary: "#F59E0B", secondary: "#FEF3C7", primaryBg: "rgba(245, 158, 11, 0.1)", glow: "rgba(245, 158, 11, 0.4)" },
  { id: "purple", name: "Royal Purple", primary: "#8B5CF6", secondary: "#EDE9FE", primaryBg: "rgba(139, 92, 246, 0.1)", glow: "rgba(139, 92, 246, 0.4)" },
];

// ─── 3. 各テーマの固有スタイル（色だけでなく、フォント、角丸、枠線の太さ・種類、シャドウ、すりガラス、ボタン形状を明確に差別化） ─────────────────────────────────────────────────
const THEME_STYLES: Record<string, any> = {
  "analytics-calendar": {
    bg: "#ffffff",
    cardBg: "#ffffff",
    border: "#eef1f5",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#25272d",
    textMuted: "#a1a8b3",
    fontFamily: '"Avenir Next", "Helvetica Neue", Arial, sans-serif',
    cardRadius: "18px",
    buttonRadius: "9999px",
    shadow: "0 16px 34px rgba(28, 38, 54, 0.08)",
    backdropBlur: "0px",
    glow: false,
  },
  "analytics-kpi": {
    bg: "#ffffff",
    cardBg: "#ffffff",
    border: "#edf0f6",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#2b2d35",
    textMuted: "#a4a9b5",
    fontFamily: '"Avenir Next", "Helvetica Neue", Arial, sans-serif',
    cardRadius: "16px",
    buttonRadius: "9999px",
    shadow: "0 18px 38px rgba(50, 57, 74, 0.08)",
    backdropBlur: "0px",
    glow: false,
  },
  "analytics-flow": {
    bg: "#ffffff",
    cardBg: "#f6f6f8",
    border: "#eef0f4",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#292b31",
    textMuted: "#a4a8b2",
    fontFamily: '"Avenir Next", "Helvetica Neue", Arial, sans-serif',
    cardRadius: "18px",
    buttonRadius: "9999px",
    shadow: "0 18px 40px rgba(50, 57, 74, 0.09)",
    backdropBlur: "0px",
    glow: false,
  },
  dashboard: {
    bg: "#111315",
    cardBg: "#1a1e22",
    border: "#30363d",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#f4f0ea",
    textMuted: "#a7a099",
    fontFamily: '-apple-system, BlinkMacSystemFont, "Helvetica Neue", "Hiragino Sans", "Yu Gothic", sans-serif',
    cardRadius: "6px",
    buttonRadius: "6px",
    shadow: "0 1px 0 rgba(255,255,255,0.03), 0 10px 24px rgba(0,0,0,0.18)",
    backdropBlur: "0px",
    glow: false,
  },
  cyberpunk: {
    bg: "#000000",
    cardBg: "#0d0f12",
    border: "#EF4444",
    borderWidth: "2px",
    borderStyle: "solid",
    text: "#ffffff",
    textMuted: "#9ca3af",
    fontFamily: '"Courier New", Courier, monospace',
    cardRadius: "0px",
    buttonRadius: "0px",
    shadow: "0 0 12px rgba(239, 68, 68, 0.4)",
    backdropBlur: "0px",
    glow: true,
  },
  midnight: {
    bg: "#0a071b",
    cardBg: "rgba(25, 18, 52, 0.6)",
    border: "rgba(245, 158, 11, 0.2)",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#f5f3ff",
    textMuted: "#c0bcf2",
    fontFamily: "Georgia, serif",
    cardRadius: "14px",
    buttonRadius: "9999px",
    shadow: "0 20px 40px rgba(0,0,0,0.6)",
    backdropBlur: "10px",
    glow: false,
  },
  nordic: {
    bg: "#0f172a",
    cardBg: "#1e293b",
    border: "rgba(255,255,255,0.06)",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#f8fafc",
    textMuted: "#94a3b8",
    fontFamily: '"Helvetica Neue", Arial, sans-serif',
    cardRadius: "2px",
    buttonRadius: "2px",
    shadow: "none",
    backdropBlur: "0px",
    glow: false,
  },
  sunset: {
    bg: "linear-gradient(135deg, #1b0f1a 0%, #0f070b 100%)",
    cardBg: "rgba(27, 15, 26, 0.8)",
    border: "transparent",
    borderWidth: "0px",
    borderStyle: "none",
    text: "#fff5fa",
    textMuted: "#d9aed7",
    fontFamily: "system-ui, sans-serif",
    cardRadius: "20px",
    buttonRadius: "20px",
    shadow: "0 10px 25px rgba(232, 25, 44, 0.15)",
    backdropBlur: "8px",
    glow: false,
  },
  emerald: {
    bg: "#021209",
    cardBg: "#052613",
    border: "#D4AF37",
    borderWidth: "3px",
    borderStyle: "double",
    text: "#f0faf3",
    textMuted: "#9ec9af",
    fontFamily: '"Times New Roman", Times, serif',
    cardRadius: "8px",
    buttonRadius: "6px",
    shadow: "inset 0 0 20px rgba(0,0,0,0.6)",
    backdropBlur: "0px",
    glow: false,
  },
  carbon: {
    bg: "#121212",
    cardBg: "#1e1e1e",
    border: "rgba(255,255,255,0.1)",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#f5f5f5",
    textMuted: "#a0a0a0",
    fontFamily: '"Share Tech Mono", monospace',
    cardRadius: "4px",
    buttonRadius: "4px",
    shadow: "0 0 8px rgba(0,0,0,0.5)",
    backdropBlur: "0px",
    glow: true,
  },
  tokyo: {
    bg: "#03030d",
    cardBg: "#0c0d24",
    border: "#00FFFF",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#f0f2fa",
    textMuted: "#8e91c7",
    fontFamily: '"Zen Dots", sans-serif',
    cardRadius: "4px",
    buttonRadius: "0px",
    shadow: "0 0 15px rgba(0,255,255,0.4), 0 0 30px rgba(255,0,255,0.2)",
    backdropBlur: "0px",
    glow: true,
  },
  slate: {
    bg: "#1e293b",
    cardBg: "#334155",
    border: "rgba(255, 255, 255, 0.08)",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#f8fafc",
    textMuted: "#cbd5e1",
    fontFamily: "system-ui, sans-serif",
    cardRadius: "6px",
    buttonRadius: "6px",
    shadow: "0 2px 8px rgba(0,0,0,0.15)",
    backdropBlur: "0px",
    glow: false,
  },
  royal: {
    bg: "#040e21",
    cardBg: "#091c3d",
    border: "rgba(255, 255, 255, 0.15)",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#f3f7fc",
    textMuted: "#a2bcdb",
    fontFamily: '"Playfair Display", serif',
    cardRadius: "10px",
    buttonRadius: "9999px",
    shadow: "0 12px 24px rgba(0,0,0,0.4)",
    backdropBlur: "0px",
    glow: false,
  },
  glass: {
    bg: "#060913",
    cardBg: "rgba(255, 255, 255, 0.03)",
    border: "rgba(255, 255, 255, 0.12)",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#ffffff",
    textMuted: "rgba(255, 255, 255, 0.6)",
    fontFamily: '"Montserrat", sans-serif',
    cardRadius: "24px",
    buttonRadius: "9999px",
    shadow: "0 8px 32px 0 rgba(0, 0, 0, 0.37)",
    backdropBlur: "16px",
    glow: false,
  },
  // ─── 追加 5種 ─────────────────────────────────────────────────
  retro: {
    bg: "#1a1a2e",
    cardBg: "#16213e",
    border: "#e2e22e",
    borderWidth: "3px",
    borderStyle: "dashed",
    text: "#e2e22e",
    textMuted: "#a0a05a",
    fontFamily: '"Press Start 2P", "Courier New", monospace',
    cardRadius: "0px",
    buttonRadius: "0px",
    shadow: "4px 4px 0px #e2e22e",
    backdropBlur: "0px",
    glow: true,
  },
  washi: {
    bg: "#1c1a17",
    cardBg: "#2a2520",
    border: "rgba(210, 180, 140, 0.3)",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#e8dcc8",
    textMuted: "#9c8b75",
    fontFamily: '"Noto Serif JP", "Yu Mincho", serif',
    cardRadius: "3px",
    buttonRadius: "2px",
    shadow: "0 2px 12px rgba(0,0,0,0.3)",
    backdropBlur: "0px",
    glow: false,
  },
  brutalist: {
    bg: "#e8e4df",
    cardBg: "#d4cfc8",
    border: "#000000",
    borderWidth: "4px",
    borderStyle: "solid",
    text: "#111111",
    textMuted: "#555555",
    fontFamily: '"Impact", "Arial Black", sans-serif',
    cardRadius: "0px",
    buttonRadius: "0px",
    shadow: "6px 6px 0px #000000",
    backdropBlur: "0px",
    glow: false,
  },
  aurora: {
    bg: "linear-gradient(160deg, #0d0b21 0%, #0a1628 40%, #0b1d20 100%)",
    cardBg: "rgba(15, 20, 40, 0.7)",
    border: "rgba(100, 220, 200, 0.2)",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#e0f0f0",
    textMuted: "#7ab8b0",
    fontFamily: '"Quicksand", "Nunito", sans-serif',
    cardRadius: "16px",
    buttonRadius: "12px",
    shadow: "0 0 20px rgba(100, 220, 200, 0.1), 0 8px 30px rgba(0,0,0,0.3)",
    backdropBlur: "12px",
    glow: true,
  },
  steampunk: {
    bg: "#1a1008",
    cardBg: "#2a1f10",
    border: "#b8860b",
    borderWidth: "2px",
    borderStyle: "ridge",
    text: "#f0d9a0",
    textMuted: "#a08050",
    fontFamily: '"Copperplate", "Palatino", serif',
    cardRadius: "6px",
    buttonRadius: "4px",
    shadow: "inset 0 1px 0 rgba(255,215,0,0.15), 0 4px 12px rgba(0,0,0,0.6)",
    backdropBlur: "0px",
    glow: false,
  },
};

const ANALYTICS_THEME_IDS = ["analytics-calendar", "analytics-kpi", "analytics-flow"];
type AnalyticsBackground = "light" | "dark";
type AnalyticsColorVariant = {
  readonly id: string;
  readonly name: string;
  readonly desc: string;
  readonly primary: string;
  readonly secondary: string;
  readonly tertiary: string;
  readonly quaternary: string;
  readonly textAccent: string;
  readonly chartSoft: string;
};

const ANALYTICS_COLOR_VARIANTS: readonly AnalyticsColorVariant[] = [
  {
    id: "original",
    name: "Original Mix",
    desc: "現在の水色・紫・ピンク",
    primary: "#28d1df",
    secondary: "#8b4df4",
    tertiary: "#f35bed",
    quaternary: "#60a5fa",
    textAccent: "#555da4",
    chartSoft: "#e7e8ec",
  },
  {
    id: "citrus",
    name: "Citrus Heat",
    desc: "コーラル・ゴールド・ライム",
    primary: "#ff6b57",
    secondary: "#f59e0b",
    tertiary: "#84cc16",
    quaternary: "#14b8a6",
    textAccent: "#8c4a22",
    chartSoft: "#f3ece4",
  },
  {
    id: "lagoon",
    name: "Lagoon Gold",
    desc: "青・ターコイズ・ゴールド",
    primary: "#0ea5e9",
    secondary: "#2563eb",
    tertiary: "#f8b84e",
    quaternary: "#22c55e",
    textAccent: "#31508f",
    chartSoft: "#e7edf6",
  },
];

const ORIGINAL_ANALYTICS_COLORS = ANALYTICS_COLOR_VARIANTS[0];

function formatRejectionReason(reason: unknown): string {
  if (reason instanceof Error) return reason.message;
  if (typeof reason === "string") return reason;
  try {
    return JSON.stringify(reason) ?? String(reason);
  } catch {
    return String(reason);
  }
}

const ANALYTICS_TABLE_STYLE = {
  bg: "#ffffff",
  cardBg: "#f7f8fb",
  border: "#edf0f4",
  borderWidth: "1px",
  borderStyle: "solid",
  text: "#555da4",
  textMuted: "#aeb4c1",
  fontFamily: '"Avenir Next", "Helvetica Neue", Arial, sans-serif',
  cardRadius: "18px",
  buttonRadius: "9999px",
  shadow: "0 18px 38px rgba(50, 57, 74, 0.08)",
  backdropBlur: "0px",
  glow: false,
};

const ANALYTICS_TABLE_PALETTE = {
  primary: "#8b4df4",
  secondary: "#28d1df",
  warning: "#f35bed",
  primaryBg: "linear-gradient(135deg, #28d1df, #8b4df4)",
  glow: "rgba(139, 77, 244, 0.32)",
};

type LineTrendProps = {
  readonly color: string;
  readonly fill: string;
  readonly values: readonly number[];
  readonly bubble?: string;
  readonly height?: number;
};

function makeChartPoints(values: readonly number[], width: number, height: number) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(max - min, 1);
  return values.map((v, i) => {
    const x = (i / Math.max(values.length - 1, 1)) * width;
    const y = height - 20 - ((v - min) / range) * (height - 52);
    return { x, y, v };
  });
}

function LineTrend({ color, fill, values, bubble, height = 128 }: LineTrendProps) {
  const width = 300;
  const points = makeChartPoints(values, width, height);
  const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const areaPath = `M ${points[0].x.toFixed(1)} ${height - 18} ${points
    .map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ")} L ${points[points.length - 1].x.toFixed(1)} ${height - 18} Z`;
  const peak = points.reduce((best, p) => (p.v > best.v ? p : best), points[0]);

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[128px] w-full overflow-visible">
        <defs>
          <linearGradient id={`line-fill-${color.replace("#", "")}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={fill} stopOpacity="0.42" />
            <stop offset="100%" stopColor={fill} stopOpacity="0" />
          </linearGradient>
          <filter id={`dot-shadow-${color.replace("#", "")}`} x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor={color} floodOpacity="0.35" />
          </filter>
        </defs>
        <path d={areaPath} fill={`url(#line-fill-${color.replace("#", "")})`} />
        <path d={linePath} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        {points.slice(1, -1).map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r="6" fill="#fff" stroke={color} strokeWidth="4" filter={`url(#dot-shadow-${color.replace("#", "")})`} />
        ))}
      </svg>
      {bubble && (
        <div
          className="absolute rounded-[6px] bg-[#dfe2e6] px-2 py-0.5 text-[12px] font-bold text-[#33363b]"
          style={{ left: `${Math.max(12, Math.min(peak.x - 18, 250))}px`, top: `${Math.max(8, peak.y - 36)}px` }}
        >
          {bubble}
        </div>
      )}
      <div className="mt-1 grid grid-cols-10 text-center text-[10px] font-bold text-[#a8adb5]">
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i}>{String(i + 1).padStart(2, "0")}</span>
        ))}
      </div>
    </div>
  );
}

function SectionTitle({ children, dark = false }: { readonly children: React.ReactNode; readonly dark?: boolean }) {
  return (
    <h3 className={`text-[18px] font-bold tracking-[0.12em] ${dark ? "text-[#eef2f7]" : "text-[#2a2d33]"}`}>
      {children}
    </h3>
  );
}

function ChartLabel({ children, dark = false }: { readonly children: React.ReactNode; readonly dark?: boolean }) {
  return (
    <div className={`mb-2 mt-4 text-[13px] font-bold tracking-[0.06em] ${dark ? "text-[#aeb7c6]" : "text-[#747b89]"}`}>
      {children}
    </div>
  );
}

function RingMetric({
  value,
  percent,
  accent,
  label,
  yAxis,
  xAxis,
  yTicks,
  xTicks,
  dark = false,
}: {
  readonly value: string;
  readonly percent: number;
  readonly accent: string;
  readonly label: string;
  readonly yAxis: string;
  readonly xAxis: string;
  readonly yTicks: readonly string[];
  readonly xTicks: readonly string[];
  readonly dark?: boolean;
}) {
  return (
    <div className="flex flex-col items-center">
      <div className={`mb-3 max-w-[128px] text-center text-[12px] font-semibold leading-tight ${dark ? "text-[#9aa3b3]" : "text-[#8d94a3]"}`}>{label}</div>
      <div
        className="grid h-[104px] w-[104px] place-items-center rounded-full"
        style={{ background: `conic-gradient(${accent} ${percent * 3.6}deg, #e7e8ec 0deg)` }}
      >
        <div className={`grid h-[78px] w-[78px] place-items-center rounded-full text-center ${dark ? "bg-[#151821]" : "bg-white"}`}>
          <div className="text-[22px] font-bold text-[#4f5aa3]">{value}</div>
        </div>
      </div>
      <MiniSparkline accent="#29cfe0" dark={dark} yAxis={yAxis} xAxis={xAxis} yTicks={yTicks} xTicks={xTicks} />
      <div className="mt-2 text-[30px] font-bold text-[#5860a7]">{percent}%</div>
    </div>
  );
}

function MiniSparkline({
  accent,
  dark = false,
  yAxis,
  xAxis,
  yTicks,
  xTicks,
}: {
  readonly accent: string;
  readonly dark?: boolean;
  readonly yAxis: string;
  readonly xAxis: string;
  readonly yTicks: readonly string[];
  readonly xTicks: readonly string[];
}) {
  const rawPoints = [
    [0, 30],
    [7, 28],
    [14, 18],
    [20, 24],
    [27, 8],
    [33, 21],
    [39, 11],
    [47, 18],
    [56, 25],
    [64, 21],
    [70, 28],
  ] as const;
  const left = 28;
  const top = 6;
  const width = 82;
  const height = 36;
  const scaleX = (x: number) => left + (x / 70) * width;
  const scaleY = (y: number) => top + (y / 34) * height;
  const linePath = rawPoints.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${scaleX(x).toFixed(1)} ${scaleY(y).toFixed(1)}`).join(" ");
  const areaPath = `M ${scaleX(0).toFixed(1)} ${scaleY(34).toFixed(1)} ${rawPoints.map(([x, y]) => `L ${scaleX(x).toFixed(1)} ${scaleY(y).toFixed(1)}`).join(" ")} L ${scaleX(70).toFixed(1)} ${scaleY(34).toFixed(1)} Z`;
  const axisColor = dark ? "#596273" : "#c7ccd6";
  const tickColor = dark ? "#858d9c" : "#9aa1ae";

  return (
    <div className="mt-3 flex flex-col items-center">
      <svg viewBox="0 0 118 64" className="h-[70px] w-[128px] overflow-visible">
        {[0, 1, 2].map((i) => {
          const y = top + i * (height / 2);
          return <line key={i} x1={left} x2={left + width} y1={y} y2={y} stroke={axisColor} strokeWidth="0.7" opacity={i === 2 ? 0.9 : 0.45} />;
        })}
        <line x1={left} x2={left} y1={top} y2={top + height} stroke={axisColor} strokeWidth="0.8" />
        <line x1={left} x2={left + width} y1={top + height} y2={top + height} stroke={axisColor} strokeWidth="0.8" />
        <path d={areaPath} fill={accent} opacity="0.2" />
        <path d={linePath} fill="none" stroke={accent} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        {rawPoints.filter((_, i) => i === 2 || i === 4 || i === 6).map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={scaleX(x)} cy={scaleY(y)} r="2.5" fill={dark ? "#151821" : "#fff"} stroke={accent} strokeWidth="1.8" />
        ))}
        {yTicks.map((tick, i) => (
          <text key={tick} x="0" y={top + i * (height / 2) + 3} fill={tickColor} fontSize="7" fontWeight="700">
            {tick}
          </text>
        ))}
        {xTicks.map((tick, i) => (
          <text key={tick} x={left + i * (width / 2)} y="55" fill={tickColor} fontSize="7" fontWeight="700" textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}>
            {tick}
          </text>
        ))}
      </svg>
      <div className={`mt-1.5 text-center text-[8px] font-semibold leading-tight ${dark ? "text-[#858d9c]" : "text-[#a5abb6]"}`}>
        <div>縦軸: {yAxis}</div>
        <div>横軸: {xAxis}</div>
      </div>
    </div>
  );
}

function MiniCalendar({ colors = ORIGINAL_ANALYTICS_COLORS }: { readonly colors?: AnalyticsColorVariant }) {
  const days = Array.from({ length: 30 }, (_, i) => i + 1);
  const active = new Set([2, 6, 21]);
  return (
    <div>
      <div className="mt-5 flex items-center justify-center gap-5 text-[10px] font-semibold">
        <span className="text-[#e1e4ea]">SEPTEMBER</span>
        <span
          className="rounded-full px-5 py-2 text-white"
          style={{ background: `linear-gradient(90deg, ${colors.primary}, ${colors.secondary})` }}
        >
          OCTOBER
        </span>
        <span className="text-[#e1e4ea]">NOVEMBER</span>
      </div>
      <div className="mt-4 grid grid-cols-7 text-center text-[14px] font-semibold">
        {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d, i) => (
          <span key={d} style={{ color: i === 0 || i === 6 ? colors.tertiary : colors.textAccent }}>{d}</span>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-7 gap-y-2.5 text-center text-[16px] font-medium" style={{ color: colors.textAccent }}>
        <span />
        <span />
        <span />
        <span />
        {days.map((d) => (
          <span
            key={d}
            className={active.has(d) ? "mx-auto grid h-7 w-7 place-items-center rounded-full text-white" : ""}
            style={{ background: active.has(d) ? colors.primary : undefined, color: !active.has(d) && (d % 7 === 0 || d % 7 === 1) ? colors.tertiary : undefined }}
          >
            {d}
          </span>
        ))}
      </div>
    </div>
  );
}

function BarChart({ dark = false, colors = ORIGINAL_ANALYTICS_COLORS }: { readonly dark?: boolean; readonly colors?: AnalyticsColorVariant }) {
  const bars = [30, 20, 40, 27, 35, 21, 30, 35, 29, 41];
  return (
    <div>
      <div className={`relative mt-3 h-[148px] border-b ${dark ? "border-[#2a303b]" : "border-[#eef0f4]"}`}>
        {[0, 1, 2, 3].map((i) => <div key={i} className={`absolute left-0 right-0 border-t ${dark ? "border-[#252a34]" : "border-[#edf0f4]"}`} style={{ top: `${i * 25}%` }} />)}
        <div className="absolute inset-x-2 bottom-0 flex h-[130px] items-end justify-between">
          {bars.map((h, i) => (
            <div key={i} className="relative flex w-[20px] items-end justify-center">
              {[234, 176, 547, 223, 512, 198, 243, 498, 231, 538][i] && (
                <span className="absolute -top-6 rounded-[5px] bg-[#475d72] px-1.5 py-1 text-[8px] font-semibold text-white">
                  {[234, 176, 547, 223, 512, 198, 243, 498, 231, 538][i]}
                </span>
              )}
              <div
                className="w-full rounded-t-full"
                style={{ height: `${h * 2.6}px`, background: `linear-gradient(0deg, ${colors.secondary}, ${colors.primary})` }}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 grid grid-cols-10 text-center text-[9px] font-medium text-[#9fa5b0]">
        {["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT"].map((m) => <span key={m}>{m}</span>)}
      </div>
    </div>
  );
}

function KpiTriplet({ colors = ORIGINAL_ANALYTICS_COLORS }: { readonly colors?: AnalyticsColorVariant }) {
  const items = [
    ["8.375", colors.secondary, "今月獲得ポイント"],
    ["9.945", colors.tertiary, "プロモ達成見込み"],
    ["4.468", colors.primary, "交換可能ポイント"],
  ];
  return (
    <div className="mt-6 grid grid-cols-3 gap-4">
      {items.map(([value, color, label]) => (
        <div key={value}>
          <div className="text-[26px] font-bold leading-none" style={{ color: colors.textAccent }}>{value}</div>
          <div className="mt-2 h-1.5 w-14 rounded-full" style={{ background: color }} />
          <p className="mt-3 text-[8px] font-bold leading-snug text-[#bec3cd]">{label}</p>
        </div>
      ))}
    </div>
  );
}

function AreaWave({
  compact = false,
  colors = ORIGINAL_ANALYTICS_COLORS,
}: {
  readonly compact?: boolean;
  readonly colors?: AnalyticsColorVariant;
}) {
  const suffix = colors.id;
  return (
    <svg viewBox="0 0 300 140" className={compact ? "h-[140px] w-full" : "h-[104px] w-full"}>
      <defs>
        <linearGradient id={`waveA-${suffix}`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0%" stopColor={colors.primary} />
          <stop offset="100%" stopColor={colors.secondary} />
        </linearGradient>
        <linearGradient id={`waveB-${suffix}`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0%" stopColor={colors.quaternary} />
          <stop offset="100%" stopColor={colors.tertiary} />
        </linearGradient>
      </defs>
      <path d="M0 94 C25 72, 38 114, 58 78 C80 34, 94 96, 118 70 C148 38, 154 118, 184 91 C220 58, 245 88, 300 50 L300 140 L0 140 Z" fill={`url(#waveB-${suffix})`} opacity="0.78" />
      <path d="M0 108 C30 54, 45 120, 70 82 C95 42, 114 110, 138 82 C174 44, 204 118, 230 92 C258 65, 274 84, 300 68 L300 140 L0 140 Z" fill={`url(#waveA-${suffix})`} opacity="0.68" />
    </svg>
  );
}

function PointHistoryLineChart({
  dark = false,
  colors = ORIGINAL_ANALYTICS_COLORS,
}: {
  readonly dark?: boolean;
  readonly colors?: AnalyticsColorVariant;
}) {
  const width = 300;
  const height = 156;
  const left = 42;
  const top = 18;
  const chartWidth = 242;
  const chartHeight = 92;
  const months = ["JAN", "MAR", "MAY", "JUL", "SEP", "OCT"];
  const cumulative = [2800, 3600, 5200, 6100, 7600, 9000];
  const exchangeable = [1200, 1800, 2700, 3300, 4100, 5200];
  const max = 10000;
  const axisColor = dark ? "#3a4251" : "#dfe3eb";
  const tickColor = dark ? "#8f98a8" : "#9fa5b0";

  const makePath = (values: readonly number[]) =>
    values
      .map((value, index) => {
        const x = left + (index / (values.length - 1)) * chartWidth;
        const y = top + chartHeight - (value / max) * chartHeight;
        return `${index === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");

  return (
    <div className={`mt-2 rounded-[16px] p-3 ${dark ? "bg-[#151821]" : "bg-white"}`}>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[9px] font-bold">
        <span className={dark ? "text-[#aeb7c6]" : "text-[#747b89]"}>
          縦軸: ポイント数
        </span>
        <span className={dark ? "text-[#aeb7c6]" : "text-[#747b89]"}>
          横軸: 月
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[156px] w-full overflow-visible">
        <defs>
          <linearGradient id={`point-history-total-${colors.id}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor={colors.primary} />
            <stop offset="100%" stopColor={colors.secondary} />
          </linearGradient>
          <linearGradient id={`point-history-exchange-${colors.id}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor={colors.tertiary} />
            <stop offset="100%" stopColor={colors.quaternary} />
          </linearGradient>
        </defs>
        {[10000, 5000, 0].map((tick) => {
          const y = top + chartHeight - (tick / max) * chartHeight;
          return (
            <g key={tick}>
              <line x1={left} x2={left + chartWidth} y1={y} y2={y} stroke={axisColor} strokeWidth="1" />
              <text x="0" y={y + 3} fill={tickColor} fontSize="9" fontWeight="700">
                {tick.toLocaleString()}
              </text>
            </g>
          );
        })}
        <line x1={left} x2={left} y1={top} y2={top + chartHeight} stroke={axisColor} strokeWidth="1.2" />
        <line x1={left} x2={left + chartWidth} y1={top + chartHeight} y2={top + chartHeight} stroke={axisColor} strokeWidth="1.2" />
        <path d={makePath(cumulative)} fill="none" stroke={`url(#point-history-total-${colors.id})`} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <path d={makePath(exchangeable)} fill="none" stroke={`url(#point-history-exchange-${colors.id})`} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        {cumulative.map((value, index) => {
          const x = left + (index / (cumulative.length - 1)) * chartWidth;
          const y = top + chartHeight - (value / max) * chartHeight;
          return <circle key={`total-${value}`} cx={x} cy={y} r="4" fill={dark ? "#151821" : "#fff"} stroke={colors.primary} strokeWidth="2" />;
        })}
        {months.map((month, index) => (
          <text key={month} x={left + (index / (months.length - 1)) * chartWidth} y={top + chartHeight + 22} fill={tickColor} fontSize="9" fontWeight="700" textAnchor="middle">
            {month}
          </text>
        ))}
        <g transform={`translate(${left}, ${height - 14})`}>
          <circle cx="0" cy="0" r="4" fill={colors.primary} />
          <text x="9" y="3" fill={tickColor} fontSize="9" fontWeight="700">累計ポイント</text>
          <circle cx="104" cy="0" r="4" fill={colors.tertiary} />
          <text x="113" y="3" fill={tickColor} fontSize="9" fontWeight="700">交換可能ポイント</text>
        </g>
      </svg>
    </div>
  );
}

function PillBars({ colors = ORIGINAL_ANALYTICS_COLORS }: { readonly colors?: AnalyticsColorVariant }) {
  const vals = [88, 76, 92, 66, 83, 54, 96, 74, 86, 68, 90];
  return (
    <div className="mt-6 flex items-end justify-between">
      {vals.map((v, i) => (
        <div key={i} className="flex flex-col items-center gap-2">
          <div className="flex h-[72px] w-[16px] items-end overflow-hidden rounded-full border-[3px] bg-white" style={{ borderColor: colors.secondary }}>
            <div
              className="w-full rounded-full"
              style={{ height: `${v}%`, background: `linear-gradient(0deg, ${colors.secondary}, ${colors.primary})` }}
            />
          </div>
          <span className="text-[9px] font-semibold" style={{ color: colors.textAccent }}>{String(i + 1).padStart(2, "0")}</span>
        </div>
      ))}
    </div>
  );
}

function RecentPointRows({
  compact = false,
  dark = false,
  colors = ORIGINAL_ANALYTICS_COLORS,
}: {
  readonly compact?: boolean;
  readonly dark?: boolean;
  readonly colors?: AnalyticsColorVariant;
}) {
  const rows = [
    { label: "稼働ポイント付与", date: "2026/06/06 23:00", value: "+56" },
    { label: "プロモ進捗反映", date: "2026/06/06 17:22", value: "+461" },
    { label: "交換可能ポイント更新", date: "2026/06/05 21:10", value: "+128" },
  ];

  return (
    <div className={compact ? "mt-3 space-y-2.5" : "mt-4 space-y-3"}>
      {rows.map((row, i) => (
        <div key={row.date} className="grid grid-cols-[1fr_auto] items-center gap-3">
          <div className="flex items-center gap-3">
            <span
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[10px] font-semibold text-white"
              style={{ background: i === 1 ? `linear-gradient(135deg,${colors.secondary},${colors.primary})` : `linear-gradient(135deg,${colors.primary},${colors.quaternary})` }}
            >
              {i + 1}
            </span>
            <div>
              <div className="text-[12px] font-semibold leading-tight" style={{ color: dark ? "#dfe7ff" : colors.textAccent }}>{row.label}</div>
              <div className={`mt-1 text-[8px] font-medium ${dark ? "text-[#7f8794]" : "text-[#b7bcc7]"}`}>{row.date}</div>
            </div>
          </div>
          <div className="text-[20px] font-bold" style={{ color: colors.textAccent }}>{row.value}</div>
        </div>
      ))}
    </div>
  );
}

function BalancePanel({
  label,
  delta,
  tone = "cyan",
  dark = false,
  colors = ORIGINAL_ANALYTICS_COLORS,
}: {
  readonly label: string;
  readonly delta: string;
  readonly tone?: "cyan" | "purple" | "pink";
  readonly dark?: boolean;
  readonly colors?: AnalyticsColorVariant;
}) {
  const gradient = {
    cyan: `linear-gradient(135deg,${colors.primary},${colors.quaternary})`,
    purple: `linear-gradient(135deg,${colors.secondary},${colors.primary})`,
    pink: `linear-gradient(135deg,${colors.tertiary},${colors.secondary})`,
  }[tone];

  return (
    <div className={`mt-3 rounded-[22px] p-4 shadow-[0_18px_38px_rgba(50,57,74,0.08)] ${dark ? "bg-[#151821]" : "bg-white"}`}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className={`text-[12px] font-semibold tracking-[0.08em] ${dark ? "text-[#8f98a8]" : "text-[#b5bac4]"}`}>{label}</div>
          <div className="mt-2 text-[50px] font-bold leading-none" style={{ color: colors.textAccent }}>4,517</div>
          <div className={`mt-1 text-[13px] font-medium ${dark ? "text-[#9aa3b3]" : "text-[#a1a8b3]"}`}>現在の保有ポイント</div>
        </div>
        <div className="rounded-[16px] px-3 py-2 text-right text-white" style={{ background: gradient }}>
          <div className="text-[8px] font-bold leading-none opacity-90">本日増加</div>
          <div className="mt-1 text-[14px] font-bold leading-none">{delta} pt</div>
        </div>
      </div>
      <div className={`mt-4 h-3 overflow-hidden rounded-full ${dark ? "bg-[#252a34]" : "bg-[#eef1f5]"}`}>
        <div className="h-full w-[72%] rounded-full" style={{ background: gradient }} />
      </div>
      <div className={`mt-2 flex justify-between text-[9px] font-medium ${dark ? "text-[#818a99]" : "text-[#b5bac4]"}`}>
        <span>交換可能</span>
        <span>目標 6,000pt</span>
      </div>
    </div>
  );
}

function AnalyticsPlayerPreview({
  variant,
  background,
  colors,
}: {
  readonly variant: string;
  readonly background: AnalyticsBackground;
  readonly colors: AnalyticsColorVariant;
}) {
  const dark = background === "dark";

  if (variant === "analytics-kpi") {
    return (
      <div className={`space-y-6 px-1 pb-3 ${dark ? "text-[#eef2f7]" : "text-[#2b2d35]"}`}>
        <section>
          <SectionTitle dark={dark}>ポイント残高</SectionTitle>
          <BalancePanel label="AVAILABLE POINTS" delta="+12.4%" tone="purple" dark={dark} colors={colors} />
        </section>
        <section>
          <SectionTitle dark={dark}>進行中のプロモ</SectionTitle>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <div>
              <div className="text-[26px] font-bold leading-none" style={{ color: colors.textAccent }}>40h</div>
              <div className="mt-2 h-1.5 w-12 rounded-full" style={{ background: colors.secondary }} />
              <p className={`mt-2 text-[8px] font-medium leading-snug ${dark ? "text-[#7f8794]" : "text-[#bec3cd]"}`}>必要稼働時間</p>
            </div>
            <div>
              <div className="text-[26px] font-bold leading-none" style={{ color: colors.textAccent }}>12h</div>
              <div className="mt-2 h-1.5 w-12 rounded-full" style={{ background: colors.tertiary }} />
              <p className={`mt-2 text-[8px] font-medium leading-snug ${dark ? "text-[#7f8794]" : "text-[#bec3cd]"}`}>消化済み</p>
            </div>
            <div>
              <div className="text-[26px] font-bold leading-none" style={{ color: colors.textAccent }}>30%</div>
              <div className="mt-2 h-1.5 w-12 rounded-full" style={{ background: colors.primary }} />
              <p className={`mt-2 text-[8px] font-medium leading-snug ${dark ? "text-[#7f8794]" : "text-[#bec3cd]"}`}>達成率</p>
            </div>
          </div>
          <ChartLabel dark={dark}>月別プロモ消化時間グラフ</ChartLabel>
          <BarChart dark={dark} colors={colors} />
        </section>
        <section>
          <SectionTitle dark={dark}>ポイント履歴</SectionTitle>
          <ChartLabel dark={dark}>累計ポイント・交換可能ポイント推移グラフ</ChartLabel>
          <PointHistoryLineChart dark={dark} colors={colors} />
          <RecentPointRows compact dark={dark} colors={colors} />
        </section>
      </div>
    );
  }

  if (variant === "analytics-flow") {
    return (
      <div className={`space-y-6 px-1 pb-3 ${dark ? "text-[#eef2f7]" : "text-[#292b31]"}`}>
        <section>
          <SectionTitle dark={dark}>ポイント残高</SectionTitle>
          <BalancePanel label="CURRENT POINTS" delta="+678" tone="pink" dark={dark} colors={colors} />
        </section>
        <section>
          <SectionTitle dark={dark}>進行中のプロモ</SectionTitle>
          <ChartLabel dark={dark}>プロモ進捗の波形グラフ</ChartLabel>
          <div className={`relative mt-4 overflow-hidden rounded-[16px] px-2 pt-4 ${dark ? "bg-[#151821]" : "bg-[#f1f1f4]"}`}>
            <div className="absolute left-[68px] top-3 rounded-full bg-white/80 px-2 py-0.5 text-[14px] font-bold text-[#b9bdc6]">40h</div>
            <div className="absolute right-[58px] top-[70px] rounded-full bg-white/80 px-2 py-0.5 text-[14px] font-bold text-[#b9bdc6]">30%</div>
            <AreaWave compact colors={colors} />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className={`rounded-[14px] p-3 ${dark ? "bg-[#151821]" : "bg-[#f6f6f8]"}`}>
              <div className="text-[22px] font-bold" style={{ color: colors.textAccent }}>12 / 40</div>
              <div className={`text-[9px] font-medium ${dark ? "text-[#7f8794]" : "text-[#a4a8b2]"}`}>消化時間</div>
            </div>
            <div className={`rounded-[14px] p-3 ${dark ? "bg-[#151821]" : "bg-[#f6f6f8]"}`}>
              <div className="text-[22px] font-bold" style={{ color: colors.textAccent }}>4,000pt</div>
              <div className={`text-[9px] font-medium ${dark ? "text-[#7f8794]" : "text-[#a4a8b2]"}`}>ミッション残高</div>
            </div>
          </div>
        </section>
        <section>
          <SectionTitle dark={dark}>ポイント履歴</SectionTitle>
          <RecentPointRows compact dark={dark} colors={colors} />
          <ChartLabel dark={dark}>日別ポイント獲得量グラフ</ChartLabel>
          <PillBars colors={colors} />
        </section>
      </div>
    );
  }

  return (
    <div className={`space-y-6 px-1 pb-3 ${dark ? "text-[#eef2f7]" : "text-[#25272d]"}`}>
      <section>
        <SectionTitle dark={dark}>ポイント残高</SectionTitle>
        <BalancePanel label="CURRENT BALANCE" delta="+448" dark={dark} colors={colors} />
      </section>
      <section>
        <SectionTitle dark={dark}>進行中のプロモ</SectionTitle>
        <ChartLabel dark={dark}>プロモ達成率ゲージ</ChartLabel>
        <div className="mt-4 grid grid-cols-2 gap-10 px-3">
          <RingMetric value="4000" percent={100} accent={colors.primary} label="ポイント条件達成" yAxis="獲得pt" xAxis="日付" yTicks={["4000", "2000", "0"]} xTicks={["6/1", "6/4", "6/7"]} dark={dark} />
          <RingMetric value="12h" percent={30} accent={colors.secondary} label="稼働時間進捗" yAxis="稼働h" xAxis="日付" yTicks={["40h", "20h", "0"]} xTicks={["6/1", "6/4", "6/7"]} dark={dark} />
        </div>
      </section>
      <section>
        <SectionTitle dark={dark}>ポイント履歴</SectionTitle>
        <RecentPointRows dark={dark} colors={colors} />
        <ChartLabel dark={dark}>ポイント付与日カレンダー</ChartLabel>
        <MiniCalendar colors={colors} />
      </section>
    </div>
  );
}

function AdminMetricCard({
  label,
  value,
  sub,
  tone = "cyan",
  dark = false,
  colors = ORIGINAL_ANALYTICS_COLORS,
}: {
  readonly label: string;
  readonly value: string;
  readonly sub: string;
  readonly tone?: "cyan" | "purple" | "pink";
  readonly dark?: boolean;
  readonly colors?: AnalyticsColorVariant;
}) {
  const toneColor = {
    cyan: colors.primary,
    purple: colors.secondary,
    pink: colors.tertiary,
  }[tone];

  return (
    <div className={`rounded-[18px] p-4 shadow-[0_16px_34px_rgba(28,38,54,0.08)] ${dark ? "bg-[#151821]" : "bg-white"}`}>
      <div className={`text-[10px] font-bold tracking-[0.08em] ${dark ? "text-[#8f98a8]" : "text-[#a5abb6]"}`}>{label}</div>
      <div className="mt-2 text-[28px] font-bold leading-none" style={{ color: toneColor }}>{value}</div>
      <div className={`mt-2 text-[9px] font-semibold ${dark ? "text-[#788292]" : "text-[#a7adba]"}`}>{sub}</div>
    </div>
  );
}

function AdminReviewRows({
  dark = false,
  colors = ORIGINAL_ANALYTICS_COLORS,
}: {
  readonly dark?: boolean;
  readonly colors?: AnalyticsColorVariant;
}) {
  const rows = [
    ["taro_poker", "本人確認待ち", "2026/06/08"],
    ["mika_77", "プロモ確認", "2026/06/08"],
    ["ken_table", "付与承認待ち", "2026/06/07"],
  ];

  return (
    <div className={`mt-3 overflow-hidden rounded-[18px] ${dark ? "bg-[#151821]" : "bg-white"}`}>
      {rows.map(([name, status, date], i) => (
        <div key={name} className={`grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 ${i > 0 ? dark ? "border-t border-[#252a34]" : "border-t border-[#edf0f4]" : ""}`}>
          <div>
            <div className={`text-[13px] font-semibold ${dark ? "text-[#e7ebf3]" : ""}`} style={{ color: dark ? undefined : colors.textAccent }}>{name}</div>
            <div className={`mt-1 text-[9px] font-medium ${dark ? "text-[#7f8794]" : "text-[#aeb4c1]"}`}>{date}</div>
          </div>
          <span className="rounded-full px-3 py-1 text-[9px] font-bold text-white" style={{ background: `linear-gradient(90deg, ${colors.primary}, ${colors.secondary})` }}>
            {status}
          </span>
        </div>
      ))}
    </div>
  );
}

function AnalyticsAdminPreview({
  variant,
  background,
  colors,
}: {
  readonly variant: string;
  readonly background: AnalyticsBackground;
  readonly colors: AnalyticsColorVariant;
}) {
  const dark = background === "dark";
  const isFlow = variant === "analytics-flow";
  const isKpi = variant === "analytics-kpi";

  return (
    <div className={`space-y-6 px-1 pb-3 ${dark ? "text-[#eef2f7]" : "text-[#2b2d35]"}`}>
      <section>
        <div className="flex items-end justify-between gap-3">
          <div>
            <SectionTitle dark={dark}>管理者ダッシュボード</SectionTitle>
            <div className={`mt-1 text-[11px] font-medium ${dark ? "text-[#8f98a8]" : "text-[#a5abb6]"}`}>承認・付与・プロモ進捗を集計</div>
          </div>
          <span className="rounded-full px-3 py-1 text-[10px] font-bold text-white" style={{ background: `linear-gradient(90deg, ${colors.primary}, ${colors.secondary})` }}>LIVE</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <AdminMetricCard label="承認待ち" value="12" sub="本日 +3件" tone={isFlow ? "pink" : "cyan"} dark={dark} colors={colors} />
          <AdminMetricCard label="付与ポイント" value="18.4k" sub="今月合計" tone={isKpi ? "purple" : "pink"} dark={dark} colors={colors} />
        </div>
      </section>

      <section>
        <SectionTitle dark={dark}>ポイント付与状況</SectionTitle>
        <ChartLabel dark={dark}>{isKpi ? "月別ポイント付与グラフ" : "日別承認・付与推移グラフ"}</ChartLabel>
        {isFlow ? (
          <div className={`overflow-hidden rounded-[18px] px-2 pt-3 ${dark ? "bg-[#151821]" : "bg-[#f1f1f4]"}`}>
            <AreaWave compact colors={colors} />
          </div>
        ) : (
          <BarChart dark={dark} colors={colors} />
        )}
      </section>

      <section>
        <SectionTitle dark={dark}>確認タスク</SectionTitle>
        <AdminReviewRows dark={dark} colors={colors} />
      </section>

      <section>
        <SectionTitle dark={dark}>プロモ管理</SectionTitle>
        <div className={`mt-3 rounded-[18px] p-4 ${dark ? "bg-[#151821]" : "bg-white"}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className={`text-[15px] font-bold ${dark ? "text-[#eef2f7]" : ""}`} style={{ color: dark ? undefined : colors.textAccent }}>40時間プロモ</div>
              <div className={`mt-1 text-[9px] font-semibold leading-relaxed ${dark ? "text-[#7f8794]" : "text-[#aeb4c1]"}`}>
                プレイヤーが必要稼働時間をどこまで消化したかを管理
              </div>
            </div>
            <span className="shrink-0 rounded-full px-3 py-1 text-[10px] font-bold text-white" style={{ background: `linear-gradient(90deg, ${colors.primary}, ${colors.secondary})` }}>進行中</span>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3">
            <div>
              <div className="text-[24px] font-bold leading-none" style={{ color: colors.secondary }}>40h</div>
              <div className={`mt-2 text-[9px] font-bold ${dark ? "text-[#a6afbf]" : "text-[#7d8494]"}`}>必要稼働時間</div>
              <div className={`mt-1 text-[8px] font-medium ${dark ? "text-[#747d8d]" : "text-[#b0b6c2]"}`}>達成条件</div>
            </div>
            <div>
              <div className="text-[24px] font-bold leading-none" style={{ color: colors.primary }}>12h</div>
              <div className={`mt-2 text-[9px] font-bold ${dark ? "text-[#a6afbf]" : "text-[#7d8494]"}`}>消化済み時間</div>
              <div className={`mt-1 text-[8px] font-medium ${dark ? "text-[#747d8d]" : "text-[#b0b6c2]"}`}>現在の実績</div>
            </div>
            <div>
              <div className="text-[24px] font-bold leading-none" style={{ color: colors.tertiary }}>28h</div>
              <div className={`mt-2 text-[9px] font-bold ${dark ? "text-[#a6afbf]" : "text-[#7d8494]"}`}>残り必要時間</div>
              <div className={`mt-1 text-[8px] font-medium ${dark ? "text-[#747d8d]" : "text-[#b0b6c2]"}`}>40h - 12h</div>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {[
              ["必要稼働時間", "40h / 40h", "100%", colors.secondary],
              ["消化済み時間", "12h / 40h", "30%", colors.primary],
              ["残り必要時間", "28h / 40h", "70%", colors.tertiary],
            ].map(([label, value, width, color]) => (
              <div key={label}>
                <div className={`mb-1.5 flex justify-between text-[9px] font-bold ${dark ? "text-[#a6afbf]" : "text-[#7d8494]"}`}>
                  <span>{label}</span>
                  <span>{value}</span>
                </div>
                <div className={`h-2.5 overflow-hidden rounded-full ${dark ? "bg-[#252a34]" : "bg-[#eef1f5]"}`}>
                  <div className="h-full rounded-full" style={{ width, background: color }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

export default function DesignSelectorPage() {
  const [activeTheme, setActiveTheme] = useState("analytics-calendar");
  const [activeColor, setActiveColor] = useState("red");
  const [activeAnalyticsColor, setActiveAnalyticsColor] = useState("original");
  const [activePage, setActivePage] = useState("player");
  const [analyticsBackground, setAnalyticsBackground] = useState<AnalyticsBackground>("light");
  const [errorLog, setErrorLog] = useState<string[]>([]);

  useEffect(() => {
    const handleError = (e: ErrorEvent) => {
      setErrorLog((prev) => [...prev, `${e.message} at ${e.filename}:${e.lineno}:${e.colno}`]);
    };
    const handleUnhandledRejection = (e: PromiseRejectionEvent) => {
      if (e.reason instanceof Event) return;
      setErrorLog((prev) => [...prev, `Promise rejected: ${formatRejectionReason(e.reason)}`]);
    };
    window.addEventListener("error", handleError);
    window.addEventListener("unhandledrejection", handleUnhandledRejection);
    return () => {
      window.removeEventListener("error", handleError);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    };
  }, []);

  // ポーカーテーブルのシート状態（インタラクティブデモ用）
  const [seats, setSeats] = useState<Record<number, "active" | "break" | "empty">>({
    1: "empty",
    2: "active",
    3: "active",
    4: "empty",
    5: "break",
    6: "empty",
    7: "empty",
    8: "active",
    9: "empty",
  });

  const handleSeatClick = (seatNo: number) => {
    setSeats((prev) => {
      const current = prev[seatNo];
      const next = current === "empty" ? "active" : current === "active" ? "break" : "empty";
      return { ...prev, [seatNo]: next };
    });
  };

  const style = useMemo(() => THEME_STYLES[activeTheme], [activeTheme]);
  const palette = useMemo(() => COLORS.find((c) => c.id === activeColor) || COLORS[0], [activeColor]);
  const analyticsColors = useMemo(
    () => ANALYTICS_COLOR_VARIANTS.find((c) => c.id === activeAnalyticsColor) || ORIGINAL_ANALYTICS_COLORS,
    [activeAnalyticsColor]
  );
  const isDashboardDraft = activeTheme === "dashboard";
  const isAnalyticsPreview = ANALYTICS_THEME_IDS.includes(activeTheme);
  const isAnalyticsTable = activePage === "table" && isAnalyticsPreview;
  const isDarkAnalyticsTable = isAnalyticsTable && analyticsBackground === "dark";
  const analyticsTableStyle = isAnalyticsTable
    ? {
        ...ANALYTICS_TABLE_STYLE,
        bg: isDarkAnalyticsTable ? "#0f1117" : "#ffffff",
        cardBg: isDarkAnalyticsTable ? "#151821" : "#f7f8fb",
        border: isDarkAnalyticsTable ? "#252a34" : "#edf0f4",
        text: isDarkAnalyticsTable ? "#eef2f7" : "#555da4",
        textMuted: isDarkAnalyticsTable ? "#8f98a8" : "#aeb4c1",
        shadow: isDarkAnalyticsTable ? "none" : ANALYTICS_TABLE_STYLE.shadow,
      }
    : null;
  const tableStyle = analyticsTableStyle ?? style;
  const tablePalette = isAnalyticsTable ? ANALYTICS_TABLE_PALETTE : palette;
  const tableWarningColor = isAnalyticsTable ? ANALYTICS_TABLE_PALETTE.warning : "#F59E0B";
  const previewBackground = isAnalyticsPreview
    ? isAnalyticsTable ? tableStyle.bg : analyticsBackground === "dark" ? "#0f1117" : "#ffffff"
    : style.bg;
  const previewKey = `${activePage}-${activeTheme}-${activeColor}-${activeAnalyticsColor}-${analyticsBackground}`;

  // 集計値の計算
  const counts = useMemo(() => {
    const arr = Object.values(seats);
    return {
      active: arr.filter((x) => x === "active").length,
      break: arr.filter((x) => x === "break").length,
      empty: arr.filter((x) => x === "empty").length,
    };
  }, [seats]);

  return (
    <div className="min-h-screen bg-[#07090e] text-[#b3b9c9] flex flex-col lg:flex-row">
      {errorLog.length > 0 && (
        <div className="fixed top-0 left-0 right-0 z-[9999] bg-[#dc1e32] text-white p-4 text-[12px] font-mono overflow-y-auto max-h-[150px] border-b border-black">
          <h4 className="font-bold mb-1">【デバッグログ】ブラウザでエラーが発生しています:</h4>
          {errorLog.map((log, i) => (
            <div key={i} className="border-t border-white/20 py-1">{log}</div>
          ))}
        </div>
      )}
      {/* ─── 左側: コントロールパネル ─────────────────────────────────────────────── */}
      <div className="w-full lg:w-[420px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#1a2130] bg-[#0c101b] p-6 flex flex-col gap-6 overflow-y-auto max-h-screen">
        <div>
          <span className="text-[10px] font-bold text-[#E8192C] tracking-widest bg-[#E8192C]/10 px-2 py-1 rounded">DESIGN CONSOLE</span>
          <h1 className="text-[24px] font-bold text-white mt-3 leading-tight">テーマ・カラー セレクター</h1>
          <p className="text-[13px] text-[#6b758e] mt-1.5 leading-relaxed">
            全体のテーマ、カラーパレット、表示する画面を切り替えて、どのようなイメージに変化するかシミュレートできます。
          </p>
        </div>

        <hr className="border-[#1a2130]" />

        {/* コントロール: プレビュー画面 */}
        <div>
          <label className="text-[11px] font-bold tracking-wider text-[#939db5] uppercase block mb-2">表示する画面</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: "player", name: "プレイヤー" },
              { id: "admin", name: "管理者" },
              { id: "table", name: "テーブル" },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => setActivePage(p.id)}
                className={`py-2 px-3 text-[12px] font-bold rounded transition-colors ${
                  activePage === p.id ? "bg-[#E8192C] text-white" : "bg-[#141b2b] text-[#8e99b0] hover:bg-[#1a2336]"
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        {/* コントロール: 色合い */}
        {isAnalyticsPreview ? (
          <div>
            <label className="text-[11px] font-bold tracking-wider text-[#939db5] uppercase block mb-2">カラーバージョン（3種）</label>
            <div className="grid gap-2">
              {ANALYTICS_COLOR_VARIANTS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveAnalyticsColor(c.id)}
                  className={`rounded border p-2 text-left transition-all ${
                    activeAnalyticsColor === c.id
                      ? "border-[#E8192C] bg-[#1d273a] text-white"
                      : "border-[#1d2639] bg-[#141b2b] text-[#b3b9c9] hover:bg-[#192236]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="h-8 w-16 shrink-0 rounded-full border border-white/10"
                      style={{ background: `linear-gradient(90deg, ${c.primary}, ${c.secondary}, ${c.tertiary})` }}
                    />
                    <div className="min-w-0">
                      <div className="text-[12px] font-bold">{c.name}</div>
                      <div className="mt-0.5 text-[10px] text-[#6b758e]">{c.desc}</div>
                    </div>
                    {activeAnalyticsColor === c.id && (
                      <span className="ml-auto text-[11px] font-black text-white">✓</span>
                    )}
                  </div>
                </button>
              ))}
            </div>
            <span className="text-[11px] text-[#6b758e] mt-1.5 block">選択中: {analyticsColors.name}</span>
          </div>
        ) : (
          <div>
            <label className="text-[11px] font-bold tracking-wider text-[#939db5] uppercase block mb-2">アクセントカラー（5種）</label>
            <div className="flex gap-3">
              {COLORS.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setActiveColor(c.id)}
                  className={`w-9 h-9 rounded-full relative transition-transform hover:scale-110 ${
                    activeColor === c.id ? "ring-2 ring-white scale-105" : ""
                  }`}
                  style={{ background: c.primary }}
                  title={c.name}
                >
                  {activeColor === c.id && (
                    <span className="absolute inset-0 flex items-center justify-center text-[10px] text-white font-bold">✓</span>
                  )}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-[#6b758e] mt-1.5 block">選択カラー: {palette.name}</span>
          </div>
        )}

        {/* コントロール: 背景 */}
        {isAnalyticsPreview && (
          <div>
            <label className="text-[11px] font-bold tracking-wider text-[#939db5] uppercase block mb-2">背景</label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: "light", name: "白背景" },
                { id: "dark", name: "黒背景" },
              ].map((bg) => (
                <button
                  key={bg.id}
                  type="button"
                  onClick={() => setAnalyticsBackground(bg.id as AnalyticsBackground)}
                  className={`rounded border px-3 py-2 text-[12px] font-bold transition-colors ${
                    analyticsBackground === bg.id
                      ? "border-[#E8192C] bg-[#1d273a] text-white"
                      : "border-[#1d2639] bg-[#141b2b] text-[#b3b9c9] hover:bg-[#192236]"
                  }`}
                >
                  {bg.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* コントロール: テーマ */}
        <div className="flex-1 flex flex-col">
          <label className="text-[11px] font-bold tracking-wider text-[#939db5] uppercase block mb-2">ベーステーマ（{THEMES.length}種）</label>
          <div className="flex flex-col gap-2 overflow-y-auto max-h-[300px] lg:max-h-none pr-1">
            {THEMES.map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTheme(t.id)}
                className={`p-3 text-left rounded border transition-all ${
                  activeTheme === t.id
                    ? "bg-[#1d273a] border-[#E8192C] text-white"
                    : "bg-[#141b2b] border-[#1d2639] hover:bg-[#192236] text-[#b3b9c9]"
                }`}
              >
                <div className="text-[13px] font-bold">{t.name}</div>
                <div className="text-[11px] text-[#6b758e] mt-0.5">{t.desc}</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ─── 右側: プレビューエリア ──────────────────────────────────────────────── */}
      <div
        className="flex-1 p-4 md:p-8 flex flex-col justify-center items-center bg-[#07090e] transition-colors duration-300 relative overflow-hidden min-h-[850px]"
      >
        {/* Aero Glass テーマ用 動的背景グラブ */}
        {activeTheme === "glass" && (
          <>
            <div
              className="absolute w-[300px] h-[300px] rounded-full blur-[100px] opacity-35 transition-colors duration-500 pointer-events-none"
              style={{
                top: "20%",
                left: "30%",
                background: palette.primary,
              }}
            />
            <div
              className="absolute w-[250px] h-[250px] rounded-full blur-[80px] opacity-25 transition-colors duration-500 pointer-events-none"
              style={{
                bottom: "20%",
                right: "30%",
                background: "#E8192C",
              }}
            />
          </>
        )}

        {/* スマートフォンモックアップフレーム (iPhone風) */}
        <div
          key={previewKey}
          className="relative w-[375px] h-[780px] rounded-[52px] border-[12px] border-[#1e293b] bg-black shadow-2xl flex flex-col overflow-hidden transition-all z-10"
          style={{
            borderColor: activeTheme === "cyberpunk" ? palette.primary : "#1e293b",
            boxShadow: style.glow
              ? `0 25px 50px -12px rgba(0,0,0,0.8), 0 0 25px ${palette.glow}`
              : "0 25px 50px -12px rgba(0,0,0,0.8)",
          }}
        >
          {/* 上部ノッチ/ステータスバー */}
          <div className="absolute top-0 inset-x-0 h-8 bg-black z-30 flex justify-between items-center px-6 text-[10px] text-white/80 font-mono pointer-events-none">
            <span>15:00</span>
            {/* ダイナミックアイランド風ノッチ */}
            <div className="w-[110px] h-[18px] bg-black rounded-full absolute left-1/2 -translate-x-1/2 top-1.5" />
            <div className="flex items-center gap-1.5">
              <span>📶</span>
              <span>🔋</span>
            </div>
          </div>

          {/* スマホ画面内のスクロール領域 */}
          <div
            className="flex-1 overflow-y-auto pt-10 pb-6 px-4 scrollbar-none flex flex-col"
            style={{
              background: previewBackground,
              fontFamily: isAnalyticsTable ? tableStyle.fontFamily : style.fontFamily,
              color: isAnalyticsTable ? tableStyle.text : style.text,
            }}
          >
            {/* ─────────────────────────────────────────────────────────────────
                ページA: プレイヤー画面
                ───────────────────────────────────────────────────────────────── */}
            {activePage === "player" && (isAnalyticsPreview ? (
              <AnalyticsPlayerPreview variant={activeTheme} background={analyticsBackground} colors={analyticsColors} />
            ) : (
              <div className="space-y-6">
                {/* ヘッダー */}
                <div className="flex justify-between items-end">
                  <div>
                    <span
                      className={`inline-block px-2.5 py-0.5 font-bold ${isDashboardDraft ? "text-[12px]" : "text-[9px] tracking-[0.14em]"}`}
                      style={{
                        background: palette.primary,
                        color: activeTheme === "glass" ? "#fff" : style.bg,
                        borderRadius: style.buttonRadius || "9999px"
                      }}
                    >
                      {isDashboardDraft ? "ポイント概要" : "POINTS"}
                    </span>
                    <h2 className={`${isDashboardDraft ? "text-[30px]" : "text-[28px]"} font-black tracking-tight mt-1`} style={{ color: style.text }}>
                      {isDashboardDraft ? "マイページ" : "Points."}
                    </h2>
                  </div>
                  <button
                    className={`px-4 py-2 font-black border transition-opacity hover:opacity-80 ${isDashboardDraft ? "text-[12px]" : "text-[11px]"}`}
                    style={{
                      background: palette.primary,
                      borderColor: style.border,
                      borderWidth: style.borderWidth || "1px",
                      borderStyle: style.borderStyle || "solid",
                      borderRadius: style.buttonRadius || "9999px",
                      color: "#fff",
                      boxShadow: style.shadow || "none"
                    }}
                  >
                    {isDashboardDraft ? "交換する" : "EXCHANGE"}
                  </button>
                </div>

                {/* 残高カード */}
                <div
                  className="p-5 border"
                  style={{
                    background: style.cardBg,
                    borderColor: style.border,
                    borderWidth: style.borderWidth || "1px",
                    borderStyle: style.borderStyle || "solid",
                    borderRadius: style.cardRadius,
                    boxShadow: style.shadow || "none",
                    backdropFilter: style.backdropBlur ? `blur(${style.backdropBlur})` : "none",
                  }}
                >
                  <p className={`${isDashboardDraft ? "text-[13px]" : "text-[9px] tracking-widest"} font-bold mb-1`} style={{ color: palette.primary }}>
                    {isDashboardDraft ? "ポイント残高" : "TOTAL BALANCE"}
                  </p>
                  <p className="text-[42px] font-black leading-none tracking-tight" style={{ color: style.text }}>
                    4,517 <span className="text-[14px] font-medium opacity-50 ml-1">pt</span>
                  </p>
                </div>

                {/* 進行中ミッション（事前配布プロモ） */}
                <div
                  className="p-5 border"
                  style={{
                    background: style.cardBg,
                    borderColor: style.border,
                    borderWidth: style.borderWidth || "1px",
                    borderStyle: style.borderStyle || "solid",
                    borderRadius: style.cardRadius,
                    boxShadow: style.shadow || "none",
                    backdropFilter: style.backdropBlur ? `blur(${style.backdropBlur})` : "none",
                  }}
                >
                  <span
                    className={`inline-block px-2 py-0.5 font-black mb-2 ${isDashboardDraft ? "text-[12px]" : "text-[8px] tracking-wider"}`}
                    style={{
                      background: palette.primaryBg || "rgba(255,255,255,0.1)",
                      color: palette.primary,
                      borderRadius: style.buttonRadius || "9999px"
                    }}
                  >
                    {isDashboardDraft ? "進行中のプロモ" : "ACTIVE PROMO MISSION"}
                  </span>
                  <h3 className={`${isDashboardDraft ? "text-[19px]" : "text-[16px]"} font-black`} style={{ color: style.text }}>
                    40時間プロモ
                  </h3>
                  <p className={`${isDashboardDraft ? "text-[13px]" : "text-[11px]"} mt-1.5 leading-relaxed`} style={{ color: style.textMuted }}>
                    条件達成まで、通常のプレイポイントは一時的にお休みとなります。
                  </p>

                  <div className="grid grid-cols-2 gap-4 mt-4">
                    <div>
                      <span className={`${isDashboardDraft ? "text-[11px]" : "text-[9px]"} block opacity-50 mb-0.5`}>ミッション残高</span>
                      <span className="text-[18px] font-black" style={{ color: style.text }}>4,000 / 4,000 pt</span>
                    </div>
                    <div>
                      <span className={`${isDashboardDraft ? "text-[11px]" : "text-[9px]"} block opacity-50 mb-0.5`}>消化時間</span>
                      <span className="text-[18px] font-black" style={{ color: style.text }}>0 / 40 時間</span>
                    </div>
                  </div>

                  <div className="w-full bg-black/30 h-2 overflow-hidden border mt-4" style={{ borderColor: style.border, borderRadius: style.cardRadius }}>
                    <div className="h-full transition-all" style={{ background: palette.primary, width: "30%" }} />
                  </div>
                  <div className="text-right text-[10px] mt-1.5 font-mono" style={{ color: style.textMuted }}>30% 達成</div>
                </div>

                {/* 履歴 */}
                <div className="space-y-3">
                  <span className={`${isDashboardDraft ? "text-[14px]" : "text-[10px] tracking-wider"} font-bold`} style={{ color: palette.primary }}>
                    {isDashboardDraft ? "ポイント履歴" : "HISTORY"}
                  </span>
                  <div
                    className="border divide-y overflow-hidden"
                    style={{
                      background: style.cardBg,
                      borderColor: style.border,
                      borderWidth: style.borderWidth || "1px",
                      borderStyle: style.borderStyle || "solid",
                      borderRadius: style.cardRadius,
                      color: style.text,
                      boxShadow: style.shadow || "none",
                    }}
                  >
                    {[
                      { type: "稼動ポイント付与", pts: "+56", time: "2026/06/06 23:00" },
                      { type: "稼動ポイント付与", pts: "+461", time: "2026/06/06 17:22" },
                    ].map((h, i) => (
                      <div key={i} className="p-4 flex justify-between items-center" style={{ borderColor: style.border, borderWidth: style.borderWidth || "1px", borderStyle: style.borderStyle || "solid" }}>
                        <div>
                          <div className="text-[13px] font-bold">{h.type}</div>
                          <div className="text-[10px] mt-0.5" style={{ color: style.textMuted }}>{h.time}</div>
                        </div>
                        <span className="text-[15px] font-black" style={{ color: palette.primary }}>
                          {h.pts}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}

            {/* ─────────────────────────────────────────────────────────────────
                ページB: 管理者画面
                ───────────────────────────────────────────────────────────────── */}
            {activePage === "admin" && (isAnalyticsPreview ? (
              <AnalyticsAdminPreview variant={activeTheme} background={analyticsBackground} colors={analyticsColors} />
            ) : (
              <div className="space-y-6">
                {/* ヘッダー */}
                <div className="flex justify-between items-center border-b pb-4" style={{ borderColor: style.border }}>
                  <div>
                    <h2 className="text-[20px] font-black" style={{ color: style.text }}>
                      taro_poker
                    </h2>
                    <p className="text-[10px]" style={{ color: style.textMuted }}>
                      taro@example.com / YAMADA TARO
                    </p>
                  </div>
                  <span
                    className="px-2 py-0.5 text-[9px] font-bold shrink-0"
                    style={{
                      background: palette.primaryBg || "rgba(255,255,255,0.1)",
                      color: palette.primary,
                      borderRadius: style.buttonRadius || "4px"
                    }}
                  >
                    本人確認済
                  </span>
                </div>

                {/* サマリーカード */}
                <div className="grid grid-cols-2 gap-3">
                  <div
                    className="p-3 border"
                    style={{
                      background: style.cardBg,
                      borderColor: style.border,
                      borderWidth: style.borderWidth || "1px",
                      borderStyle: style.borderStyle || "solid",
                      borderRadius: style.cardRadius,
                      boxShadow: style.shadow || "none",
                    }}
                  >
                    <span className="text-[9px] block mb-0.5" style={{ color: style.textMuted }}>ポイント残高</span>
                    <span className="text-[18px] font-black" style={{ color: style.text }}>4,517 <span className="text-[10px] font-normal opacity-50">pt</span></span>
                  </div>
                  <div
                    className="p-3 border"
                    style={{
                      background: style.cardBg,
                      borderColor: style.border,
                      borderWidth: style.borderWidth || "1px",
                      borderStyle: style.borderStyle || "solid",
                      borderRadius: style.cardRadius,
                      boxShadow: style.shadow || "none",
                    }}
                  >
                    <span className="text-[9px] block mb-0.5" style={{ color: style.textMuted }}>累計稼働セッション</span>
                    <span className="text-[18px] font-black" style={{ color: style.text }}>14 <span className="text-[10px] font-normal opacity-50">回</span></span>
                  </div>
                </div>

                {/* 本人確認（KYC）管理テーブル */}
                <div
                  className="border p-4"
                  style={{
                    background: style.cardBg,
                    borderColor: style.border,
                    borderWidth: style.borderWidth || "1px",
                    borderStyle: style.borderStyle || "solid",
                    borderRadius: style.cardRadius,
                    boxShadow: style.shadow || "none",
                  }}
                >
                  <h3 className="text-[13px] font-bold mb-3" style={{ color: style.text }}>本人確認（KYC）</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead>
                        <tr className="border-b" style={{ borderColor: style.border, color: style.textMuted }}>
                          <th className="pb-1.5 font-bold">提出日</th>
                          <th className="pb-1.5 font-bold">状態</th>
                          <th className="pb-1.5 font-bold text-right">操作</th>
                        </tr>
                      </thead>
                      <tbody style={{ color: style.text }}>
                        <tr className="border-b" style={{ borderColor: style.border }}>
                          <td className="py-2">2026/06/06</td>
                          <td className="py-2">
                            <span
                              className="inline-block px-1.5 py-0.5 text-[8px] font-bold"
                              style={{
                                background: palette.primaryBg || "rgba(255,255,255,0.1)",
                                color: palette.primary,
                                borderRadius: style.buttonRadius || "4px"
                              }}
                            >
                              審査待ち
                            </span>
                          </td>
                          <td className="py-2 text-right">
                            <button
                              className="px-2.5 py-0.5 text-[9px] font-bold hover:opacity-80 border"
                              style={{
                                background: palette.primary,
                                borderColor: style.border,
                                borderRadius: style.buttonRadius || "4px",
                                color: "#fff"
                              }}
                            >
                              承認
                            </button>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 新規ポイント付与フォーム */}
                <div
                  className="border p-4"
                  style={{
                    background: style.cardBg,
                    borderColor: style.border,
                    borderWidth: style.borderWidth || "1px",
                    borderStyle: style.borderStyle || "solid",
                    borderRadius: style.cardRadius,
                    boxShadow: style.shadow || "none",
                  }}
                >
                  <h3 className="text-[13px] font-bold mb-3" style={{ color: style.text }}>新規ポイント付与 (事前配布)</h3>
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[9px] block mb-1" style={{ color: style.textMuted }}>付与ポイント</label>
                        <input
                          type="text"
                          defaultValue="4000"
                          className="w-full h-8 px-2.5 text-[11px] bg-black/40 border rounded focus:outline-none"
                          style={{
                            borderColor: style.border,
                            color: style.text,
                            borderRadius: style.buttonRadius || "4px"
                          }}
                        />
                      </div>
                      <div>
                        <label className="text-[9px] block mb-1" style={{ color: style.textMuted }}>必要時間 (時間)</label>
                        <input
                          type="text"
                          defaultValue="40"
                          className="w-full h-8 px-2.5 text-[11px] bg-black/40 border rounded focus:outline-none"
                          style={{
                            borderColor: style.border,
                            color: style.text,
                            borderRadius: style.buttonRadius || "4px"
                          }}
                        />
                      </div>
                    </div>
                    <button
                      className="w-full h-8 text-[11px] font-bold transition-opacity hover:opacity-80 border"
                      style={{
                        background: palette.primary,
                        borderColor: style.border,
                        borderRadius: style.buttonRadius || "4px",
                        color: "#fff"
                      }}
                    >
                      ポイントを付与する
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {/* ─────────────────────────────────────────────────────────────────
                ページC: ポーカーテーブル画面 (画像ベースのレイアウト)
                ───────────────────────────────────────────────────────────────── */}
            {activePage === "table" && (
              <div className="space-y-4 flex-1 flex flex-col justify-between">
                <div>
                  {/* ヘッダー情報 */}
                  <div className="mb-3">
                    <div>
                      <span className="text-[9px] font-bold" style={{ color: tablePalette.primary }}>SHOP DASHBOARD</span>
                      <h2 className="text-[18px] font-black mt-0.5" style={{ color: tableStyle.text }}>フロア管理</h2>
                    </div>
                    <div className="mt-4 grid grid-cols-3 gap-3">
                      <div>
                        <span className="text-[10px] font-bold block" style={{ color: tableStyle.textMuted }}>稼働中</span>
                        <span className="mt-1 block text-[22px] font-black tabular-nums leading-none" style={{ color: tablePalette.primary }}>{counts.active}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold block" style={{ color: tableStyle.textMuted }}>休憩</span>
                        <span className="mt-1 block text-[22px] font-black tabular-nums leading-none" style={{ color: tableWarningColor }}>{counts.break}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold block" style={{ color: tableStyle.textMuted }}>空席</span>
                        <span className="mt-1 block text-[22px] font-black tabular-nums leading-none" style={{ color: tableStyle.textMuted }}>{counts.empty}</span>
                      </div>
                    </div>
                  </div>

                  {/* テーブル選択タブ */}
                  <div className="flex gap-2 border-b pb-1 text-[11px]" style={{ borderColor: tableStyle.border }}>
                    <span
                      className="px-2 py-1 font-bold cursor-pointer border-b-2"
                      style={{
                        color: tablePalette.primary,
                        borderColor: tablePalette.primary,
                      }}
                    >
                      Table 1 <span className="opacity-50 text-[9px] ml-1">{counts.active + counts.break}/9</span>
                    </span>
                    <span className="px-2 py-1 font-bold opacity-40">Table 2</span>
                    <span className="px-2 py-1 font-bold opacity-40">Table 3</span>
                  </div>
                </div>

                {/* ポーカーテーブルのビジュアル */}
                <div className="flex justify-center items-center py-8 relative min-h-[240px] my-auto">
                  {/* 楕円のポーカーテーブル本体 */}
                  <div
                    className="w-[200px] h-[110px] rounded-full border-4 relative flex items-center justify-center transition-colors"
                    style={{
                      background: isAnalyticsTable ? tableStyle.cardBg : activeTheme === "emerald" ? "#062b16" : "rgba(255, 255, 255, 0.02)",
                      borderColor: isAnalyticsTable ? isDarkAnalyticsTable ? "#252a34" : "#ffffff" : tableStyle.border,
                      boxShadow: tableStyle.glow ? `inset 0 0 20px ${tablePalette.glow}, 0 0 12px rgba(0,0,0,0.5)` : tableStyle.shadow,
                    }}
                  >
                    <div className="text-center">
                      <p className="text-[12px] font-black" style={{ color: tableStyle.text }}>Table 1</p>
                      <p className="text-[8px] mt-0.5" style={{ color: tableStyle.textMuted }}>
                        {counts.active + counts.break}/9 着席
                      </p>
                    </div>
                  </div>

                  {/* 周囲の席 (9人席) 絶対配置 */}
                  {[
                    { seatNo: 1, angle: -50 },
                    { seatNo: 2, angle: 0 },
                    { seatNo: 3, angle: 50 },
                    { seatNo: 4, angle: 120 },
                    { seatNo: 5, angle: 180 },
                    { seatNo: 6, angle: 240 },
                    { seatNo: 7, angle: -120 },
                    { seatNo: 8, angle: -180 },
                    { seatNo: 9, angle: -240 },
                  ].map((s) => {
                    const rad = (s.angle * Math.PI) / 180;
                    // 楕円周上での配置計算 (スマホ用に縮小)
                    const radiusX = 120; // X軸半径
                    const radiusY = 70; // Y軸半径
                    const x = Math.round(Math.cos(rad) * radiusX);
                    const y = Math.round(Math.sin(rad) * radiusY);

                    const status = seats[s.seatNo];
                    let seatColor = isAnalyticsTable ? isDarkAnalyticsTable ? "#151821" : "#ffffff" : "rgba(255,255,255,0.04)";
                    let seatBorderColor = isAnalyticsTable ? isDarkAnalyticsTable ? "#343a46" : "#dfe3ec" : tableStyle.border;
                    let fontColor = isAnalyticsTable ? tableStyle.textMuted : tableStyle.text;
                    let glowStyle = "none";

                    if (status === "active") {
                      seatColor = tablePalette.primaryBg || "rgba(255,255,255,0.1)";
                      seatBorderColor = tablePalette.primary;
                      fontColor = "#fff";
                      glowStyle = `0 0 6px ${tablePalette.glow}`;
                    } else if (status === "break") {
                      seatColor = isAnalyticsTable ? "rgba(243, 91, 237, 0.12)" : "rgba(245, 158, 11, 0.1)";
                      seatBorderColor = tableWarningColor;
                      fontColor = tableWarningColor;
                      glowStyle = isAnalyticsTable ? "0 0 6px rgba(243, 91, 237, 0.28)" : "0 0 6px rgba(245, 158, 11, 0.3)";
                    }

                    return (
                      <button
                        key={s.seatNo}
                        onClick={() => handleSeatClick(s.seatNo)}
                        className="absolute w-8 h-8 border flex items-center justify-center text-[10px] font-black transition-all hover:scale-110 active:scale-95"
                        style={{
                          transform: `translate(${x}px, ${y}px)`,
                          background: seatColor,
                          borderColor: seatBorderColor,
                          color: fontColor,
                          boxShadow: glowStyle,
                          borderRadius: tableStyle.buttonRadius || "9999px",
                          borderWidth: tableStyle.borderWidth || "1px",
                          borderStyle: tableStyle.borderStyle || "solid",
                        }}
                        title={`席 #${s.seatNo} - クリックで切替`}
                      >
                        {s.seatNo}
                      </button>
                    );
                  })}

                  {/* ディーラーボタン (D) フローティング */}
                  <div
                    className="absolute w-5 h-5 border font-black text-[9px] flex items-center justify-center shadow"
                    style={{
                      transform: "translate(0px, -42px)",
                      background: tablePalette.primary,
                      borderColor: tableStyle.border,
                      borderRadius: tableStyle.buttonRadius || "9999px",
                      color: "#fff",
                    }}
                    title="ディーラーボタン"
                  >
                    D
                  </div>
                </div>

                {/* 操作ガイド */}
                <p className="text-center text-[9px] leading-relaxed" style={{ color: tableStyle.textMuted }}>
                  ※席番号 (1〜9) をクリックすると、席の状態を [空席] ⇄ [稼働中] ⇄ [休憩中] に切り替えられます。
                </p>
              </div>
            )}
          </div>

          {/* 下部ホームインジケータ */}
          <div className="absolute bottom-1.5 inset-x-0 h-4 bg-transparent z-30 flex justify-center items-center pointer-events-none">
            <div className="w-[110px] h-[4px] bg-white/30 rounded-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
