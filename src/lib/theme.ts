/** 全画面共通のブランドカラー・タイポグラフィ定数 */

export const INK = "var(--theme-text, #FFF8F6)";
export const DARK = "var(--theme-bg, #1A1A1A)";
export const PINK = "var(--theme-primary, #E8192C)";
export const SURFACE_MUTED = "var(--theme-card-bg, #374151)";
export const SURFACE_TRANSPARENT = "transparent";
export const SURFACE_SECONDARY = "var(--theme-card-bg, #22262E)";
export const SURFACE_DARK = "var(--theme-bg, #0B0E11)";
export const BORDER = "var(--theme-border, transparent)";

export const inputCls = "w-full rounded-[3px] border px-4 py-3 text-[14px] outline-none focus:ring-2 focus:ring-[var(--theme-primary,rgba(232,25,44,0.3))]";

export const headingEn = {
  fontFamily: '"Noto Sans JP", sans-serif',
  fontStyle: "normal" as const,
  fontWeight: 600 as const,
  letterSpacing: "0.02em",
  lineHeight: 1.1,
} as const;

// ─── テーマ一覧 ───────────────────────────────────────────────
export const THEMES = [
  { id: "cyberpunk", name: "Cyberpunk Neo", desc: "ネオンカラー、近未来サイバーパンク調 of デジタルスタイル" },
  { id: "midnight", name: "Midnight Luxury", desc: "高級感ある深みのあるパープルとゴールドの輝き" },
  { id: "nordic", name: "Nordic Clean", desc: "洗練されたモノトーンとシンプルな北欧調ミニマリズム" },
  { id: "sunset", name: "Vibrant Sunset", desc: "夕暮れのようなグラデーションと暖色系アクティブスタイル" },
  { id: "emerald", name: "Emerald Casino", desc: "伝統的なカジノのエメラルドグリーンとクラシックゴールド" },
  { id: "carbon", name: "Carbon Tech", desc: "炭素繊維をイメージしたダークグレーとシャープなライム" },
  { id: "tokyo", name: "Tokyo Neon Night", desc: "東京の夜をイメージしたシアンとマゼンタのコントラスト" },
  { id: "slate", name: "Minimal Slate", desc: "ニュアンスグレーを基調としたフラットでモダンな外観" },
  { id: "royal", name: "Royal Velvet", desc: "気品あるロイヤルブルーとプラチナシルバーの上質な質感" },
  { id: "glass", name: "Aero Glass", desc: "すりガラス（グラスモルフィズム）と鮮やかな背景グラブ" },
];

// ─── 個別色合い ───────────────────────────────────────────────────
export const COLORS = [
  { id: "red", name: "Passion Red", primary: "#EF4444", secondary: "#FEE2E2", primaryBg: "rgba(239, 68, 68, 0.1)", glow: "rgba(239, 68, 68, 0.4)" },
  { id: "blue", name: "Ocean Blue", primary: "#3B82F6", secondary: "#DBEAFE", primaryBg: "rgba(59, 130, 246, 0.1)", glow: "rgba(59, 130, 246, 0.4)" },
  { id: "green", name: "Forest Green", primary: "#10B981", secondary: "#D1FAE5", primaryBg: "rgba(16, 185, 129, 0.1)", glow: "rgba(16, 185, 129, 0.4)" },
  { id: "gold", name: "Golden Hour", primary: "#F59E0B", secondary: "#FEF3C7", primaryBg: "rgba(245, 158, 11, 0.1)", glow: "rgba(245, 158, 11, 0.4)" },
  { id: "purple", name: "Royal Purple", primary: "#8B5CF6", secondary: "#EDE9FE", primaryBg: "rgba(139, 92, 246, 0.1)", glow: "rgba(139, 92, 246, 0.4)" },
];

// ─── 各テーマの固有スタイル ─────────────────────────────────────────────────
export const THEME_STYLES: Record<string, any> = {
  cyberpunk: {
    bg: "#000000",
    cardBg: "#0d0f12",
    border: "#1f2937",
    text: "#ffffff",
    textMuted: "#9ca3af",
    fontFamily: "var(--font-mono, monospace)",
    cardRadius: "0px",
    glow: true,
  },
  midnight: {
    bg: "#0a071b",
    cardBg: "rgba(25, 18, 52, 0.6)",
    border: "#3c2a74",
    text: "#f5f3ff",
    textMuted: "#c0bcf2",
    fontFamily: "system-ui, sans-serif",
    cardRadius: "12px",
    glow: false,
  },
  nordic: {
    bg: "#0f172a",
    cardBg: "#1e293b",
    border: "#334155",
    text: "#f8fafc",
    textMuted: "#94a3b8",
    fontFamily: "system-ui, sans-serif",
    cardRadius: "4px",
    glow: false,
  },
  sunset: {
    bg: "#0f070b",
    cardBg: "#1b0f1a",
    border: "#371d36",
    text: "#fff5fa",
    textMuted: "#d9aed7",
    fontFamily: "system-ui, sans-serif",
    cardRadius: "16px",
    glow: false,
  },
  emerald: {
    bg: "#021209",
    cardBg: "#052613",
    border: "#0e4b27",
    text: "#f0faf3",
    textMuted: "#9ec9af",
    fontFamily: "system-ui, Georgia, serif",
    cardRadius: "8px",
    glow: false,
  },
  carbon: {
    bg: "#121212",
    cardBg: "#1e1e1e",
    border: "#2d2d2d",
    text: "#f5f5f5",
    textMuted: "#a0a0a0",
    fontFamily: "system-ui, sans-serif",
    cardRadius: "2px",
    glow: true,
  },
  tokyo: {
    bg: "#03030d",
    cardBg: "#0c0d24",
    border: "#20214a",
    text: "#f0f2fa",
    textMuted: "#8e91c7",
    fontFamily: "system-ui, sans-serif",
    cardRadius: "8px",
    glow: true,
  },
  slate: {
    bg: "#1e293b",
    cardBg: "#334155",
    border: "#475569",
    text: "#f8fafc",
    textMuted: "#cbd5e1",
    fontFamily: "system-ui, sans-serif",
    cardRadius: "6px",
    glow: false,
  },
  royal: {
    bg: "#040e21",
    cardBg: "#091c3d",
    border: "#183b75",
    text: "#f3f7fc",
    textMuted: "#a2bcdb",
    fontFamily: "system-ui, sans-serif",
    cardRadius: "10px",
    glow: false,
  },
  glass: {
    bg: "#060913",
    cardBg: "rgba(255, 255, 255, 0.04)",
    border: "rgba(255, 255, 255, 0.08)",
    text: "#ffffff",
    textMuted: "rgba(255, 255, 255, 0.6)",
    fontFamily: "system-ui, sans-serif",
    cardRadius: "20px",
    backdropBlur: "backdrop-blur-md",
    glow: false,
  },
};
