/** 全画面共通のブランドカラー・タイポグラフィ定数 */

// 実際の色は src/app/globals.css のテーマトークン（:root / [data-theme]）で定義する。
// ここは「どの役割の色か」だけを表し、ダーク/ライトの値は CSS 側が切り替える。
export const INK = "var(--ink)";
export const TEXT_SECONDARY = "var(--ink-2)";
/** 明るいアクセント面の上に載せる文字色。両テーマとも黒に近い色で固定。 */
export const DARK = "#1A1A1A";
/** アクセント色（文字用）。ライトでは白地で読める濃いゴールドになる。 */
export const PINK = "var(--accent-ink)";
/** アクセント色（面／ボタン背景用）。両テーマともブランドの黄色。 */
export const ACCENT = "var(--accent)";
export const SURFACE_MUTED = "var(--surface-5)";
export const SURFACE_TRANSPARENT = "transparent";
export const SURFACE_SECONDARY = "var(--surface-4)";
export const SURFACE_DARK = "var(--canvas)";
export const BORDER = "transparent";

/** Admin-only operations-console tokens. Keep player/shop brand constants above unchanged. */
export const ADMIN_THEME = {
  canvas: "var(--admin-canvas)",
  raised: "var(--admin-raised)",
  inset: "var(--admin-inset)",
  border: "var(--admin-border)",
  borderStrong: "var(--admin-border-strong)",
  text: "var(--admin-text)",
  textMuted: "var(--admin-text-muted)",
  accent: "var(--accent)",
  accentText: "var(--accent-ink)",
  focus: "var(--accent)",
} as const;

export type SemanticTone = "neutral" | "info" | "success" | "warning" | "danger";

export const SEMANTIC_TONE_STYLES: Readonly<
  Record<SemanticTone, { backgroundColor: string; color: string; borderColor: string }>
> = {
  neutral: { backgroundColor: "var(--surface-4)", color: "var(--ink-2)", borderColor: "var(--line-strong)" },
  info: { backgroundColor: "var(--tone-info-bg)", color: "var(--tone-info-ink)", borderColor: "var(--tone-info-line)" },
  success: { backgroundColor: "var(--tone-success-bg)", color: "var(--tone-success-ink)", borderColor: "var(--tone-success-line)" },
  warning: { backgroundColor: "var(--tone-warning-bg)", color: "var(--tone-warning-ink)", borderColor: "var(--tone-warning-line)" },
  danger: { backgroundColor: "var(--tone-danger-bg)", color: "var(--tone-danger-ink)", borderColor: "var(--tone-danger-line)" },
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

// 入力欄は必ず面と枠を持たせる（BORDER は transparent なので枠色には使えない）。
// トークンは src/components/ui/input.tsx の inputBase と揃える。
export const inputCls =
  "w-full rounded-[8px] border border-[color:var(--surface-5)] bg-[color:var(--surface-4)] px-4 py-3 text-[14px] text-[color:var(--ink-1)] placeholder-[#8c8989] outline-none focus:border-[color:var(--accent)] focus:ring-2 focus:ring-[#FACC15]/40";

export const headingEn = {
  fontFamily: '"Noto Sans JP", sans-serif',
  fontStyle: "normal" as const,
  fontWeight: 600 as const,
  letterSpacing: "0.02em",
  lineHeight: 1.1,
} as const;
