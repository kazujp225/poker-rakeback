/** 全画面共通のブランドカラー・タイポグラフィ定数 */

export const INK = "#FFF8F6";
export const TEXT_SECONDARY = "#D1D5DB";
export const DARK = "#1A1A1A";
export const PINK = "#FACC15";
export const SURFACE_MUTED = "#374151";
export const SURFACE_TRANSPARENT = "transparent";
export const SURFACE_SECONDARY = "#22262E";
export const SURFACE_DARK = "#0B0E11";
export const BORDER = "transparent";

/** Admin-only operations-console tokens. Keep player/shop brand constants above unchanged. */
export const ADMIN_THEME = {
  canvas: "#0B0E11",
  raised: "#111418",
  inset: "#1A1D24",
  border: "#303641",
  borderStrong: "#454D5A",
  text: "#F4F6F8",
  textMuted: "#B6BEC9",
  accent: "#FACC15",
  accentText: "#FDE047",
  focus: "#FACC15",
} as const;

export type SemanticTone = "neutral" | "info" | "success" | "warning" | "danger";

export const SEMANTIC_TONE_STYLES: Readonly<
  Record<SemanticTone, { backgroundColor: string; color: string; borderColor: string }>
> = {
  neutral: { backgroundColor: "#22262E", color: "#D1D5DB", borderColor: "#4B5563" },
  info: { backgroundColor: "#142442", color: "#BFDBFE", borderColor: "#3B82F6" },
  success: { backgroundColor: "#132B20", color: "#86EFAC", borderColor: "#22C55E" },
  warning: { backgroundColor: "#302714", color: "#FDE68A", borderColor: "#F59E0B" },
  danger: { backgroundColor: "#35161B", color: "#FECACA", borderColor: "#EF4444" },
};

export const STATUS_SEMANTICS: Readonly<
  Record<string, { text: string; tone: SemanticTone }>
> = {
  applied: { text: "確定", tone: "success" },
  pending: { text: "承認待ち", tone: "warning" },
  approved: { text: "承認済", tone: "info" },
  rejected: { text: "却下", tone: "danger" },
  requested: { text: "申請中", tone: "info" },
  completed: { text: "完了", tone: "success" },
  cancelled: { text: "取消", tone: "neutral" },
};

export const inputCls = "w-full rounded-[8px] border px-4 py-3 text-[14px] outline-none focus:ring-2 focus:ring-[#FACC15]/40";

export const headingEn = {
  fontFamily: '"Noto Sans JP", sans-serif',
  fontStyle: "normal" as const,
  fontWeight: 600 as const,
  letterSpacing: "0.02em",
  lineHeight: 1.1,
} as const;
