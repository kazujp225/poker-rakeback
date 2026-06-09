"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";

// ─── 1. デザインテーマ案 15種類 ───────────────────────────────────────────────
const THEMES = [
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
  { id: "washi", name: "和紙 Washi", desc: "和紙の質感と墨文字を彷彿とさせる日本伝統 of 落ち着き" },
  { id: "brutalist", name: "Brutalist Raw", desc: "装飾を排した生々しいコンクリート調ブルータリズム" },
  { id: "aurora", name: "Aurora Borealis", desc: "オーロラのように揺らめく幻想的なグラデーション空間" },
  { id: "steampunk", name: "Steampunk Brass", desc: "真鍮と歯車のヴィンテージ機械仕掛けスタイル" },
  // ─── 追加 5種（白ベース・クリーンライトテーマ） ───
  { id: "light_modern", name: "Timee-inspired Modern", desc: "白基調、クリーンな角丸カードと鮮やかなアクセントの現代風" },
  { id: "neo_pop", name: "Neo Pop Clean", desc: "太い輪郭線と陽気なカラー、フラットでポップな親しみやすさ" },
  { id: "minimal_white", name: "Pristine Minimal", desc: "無駄を極限まで省いた純白の美と洗練された極細境界線" },
  { id: "pastel_dream", name: "Pastel Latte", desc: "ミルクティーのような優しいベージュと暖かみのある角丸デザイン" },
  { id: "tech_glass_light", name: "Tech Light Glass", desc: "明るい背景にすりガラスが浮き立つ先進的なライトグラススタイル" },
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
  light_modern: {
    bg: "#f5f6f8",
    cardBg: "#ffffff",
    border: "rgba(0, 0, 0, 0.05)",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#111111",
    textMuted: "#666666",
    fontFamily: 'system-ui, -apple-system, sans-serif',
    cardRadius: "16px",
    buttonRadius: "9999px",
    shadow: "0 4px 16px rgba(0, 0, 0, 0.04)",
    backdropBlur: "0px",
    glow: false,
  },
  neo_pop: {
    bg: "#fefbf3",
    cardBg: "#ffffff",
    border: "#1e293b",
    borderWidth: "2px",
    borderStyle: "solid",
    text: "#1e293b",
    textMuted: "#576574",
    fontFamily: '"Outfit", "Avenir Next", sans-serif',
    cardRadius: "20px",
    buttonRadius: "12px",
    shadow: "4px 4px 0px #1e293b",
    backdropBlur: "0px",
    glow: false,
  },
  minimal_white: {
    bg: "#ffffff",
    cardBg: "#fafafa",
    border: "#e5e7eb",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#111827",
    textMuted: "#9ca3af",
    fontFamily: '"Inter", sans-serif',
    cardRadius: "4px",
    buttonRadius: "4px",
    shadow: "none",
    backdropBlur: "0px",
    glow: false,
  },
  pastel_dream: {
    bg: "#fbf8f5",
    cardBg: "#ffffff",
    border: "rgba(215, 203, 190, 0.4)",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#4a3e3d",
    textMuted: "#8c7b75",
    fontFamily: '"Quicksand", sans-serif',
    cardRadius: "24px",
    buttonRadius: "24px",
    shadow: "0 8px 20px rgba(215, 203, 190, 0.15)",
    backdropBlur: "0px",
    glow: false,
  },
  tech_glass_light: {
    bg: "linear-gradient(135deg, #f3f4f6 0%, #e5e7eb 100%)",
    cardBg: "rgba(255, 255, 255, 0.6)",
    border: "rgba(255, 255, 255, 0.6)",
    borderWidth: "1px",
    borderStyle: "solid",
    text: "#1f2937",
    textMuted: "#4b5563",
    fontFamily: '"Montserrat", sans-serif',
    cardRadius: "20px",
    buttonRadius: "9999px",
    shadow: "0 10px 30px rgba(0, 0, 0, 0.03)",
    backdropBlur: "12px",
    glow: false,
  },
};

export default function DesignSelectorPage() {
  const [activeTheme, setActiveTheme] = useState("cyberpunk");
  const [activeColor, setActiveColor] = useState("red");
  const [activePage, setActivePage] = useState("player");
  const [errorLog, setErrorLog] = useState<string[]>([]);

  useEffect(() => {
    const handleError = (e: ErrorEvent) => {
      setErrorLog((prev) => [...prev, `${e.message} at ${e.filename}:${e.lineno}:${e.colno}`]);
    };
    const handleUnhandledRejection = (e: PromiseRejectionEvent) => {
      setErrorLog((prev) => [...prev, `Promise rejected: ${e.reason?.message || e.reason}`]);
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

        {/* コントロール: テーマ */}
        <div className="flex-1 flex flex-col">
          <label className="text-[11px] font-bold tracking-wider text-[#939db5] uppercase block mb-2">ベーステーマ（15種）</label>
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
              background: style.bg,
              fontFamily: style.fontFamily,
              color: style.text,
            }}
          >
            {/* ─────────────────────────────────────────────────────────────────
                ページA: プレイヤー画面
                ───────────────────────────────────────────────────────────────── */}
            {activePage === "player" && (
              <div className="space-y-6">
                {/* ヘッダー */}
                <div className="flex justify-between items-end">
                  <div>
                    <span
                      className="inline-block px-2.5 py-0.5 text-[9px] font-bold tracking-[0.14em]"
                      style={{
                        background: palette.primary,
                        color: activeTheme === "glass" ? "#fff" : style.bg,
                        borderRadius: style.buttonRadius || "9999px"
                      }}
                    >
                      POINTS
                    </span>
                    <h2 className="text-[28px] font-black tracking-tight mt-1" style={{ color: style.text }}>
                      Points.
                    </h2>
                  </div>
                  <button
                    className="px-4 py-2 text-[11px] font-black border transition-opacity hover:opacity-80"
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
                    EXCHANGE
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
                  <p className="text-[9px] font-bold tracking-widest mb-1" style={{ color: palette.primary }}>
                    TOTAL BALANCE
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
                    className="inline-block px-2 py-0.5 text-[8px] font-black tracking-wider mb-2"
                    style={{
                      background: palette.primaryBg || "rgba(255,255,255,0.1)",
                      color: palette.primary,
                      borderRadius: style.buttonRadius || "9999px"
                    }}
                  >
                    ACTIVE PROMO MISSION
                  </span>
                  <h3 className="text-[16px] font-black" style={{ color: style.text }}>PROMO-40H</h3>
                  <p className="text-[11px] mt-1.5 leading-relaxed" style={{ color: style.textMuted }}>
                    本プロモーション of 条件達成まで、通常のプレイポイントは一時的にお休みとなります。
                  </p>

                  <div className="grid grid-cols-2 gap-4 mt-4">
                    <div>
                      <span className="text-[9px] block opacity-40 mb-0.5">ミッション残高</span>
                      <span className="text-[18px] font-black" style={{ color: style.text }}>4,000 / 4,000 pt</span>
                    </div>
                    <div>
                      <span className="text-[9px] block opacity-40 mb-0.5">消化時間</span>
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
                  <span className="text-[10px] font-bold tracking-wider" style={{ color: palette.primary }}>HISTORY</span>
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
            )}

            {/* ─────────────────────────────────────────────────────────────────
                ページB: 管理者画面
                ───────────────────────────────────────────────────────────────── */}
            {activePage === "admin" && (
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
            )}

            {/* ─────────────────────────────────────────────────────────────────
                ページC: ポーカーテーブル画面 (画像ベースのレイアウト)
                ───────────────────────────────────────────────────────────────── */}
            {activePage === "table" && (
              <div className="space-y-4 flex-1 flex flex-col justify-between">
                <div>
                  {/* ヘッダー情報 */}
                  <div className="flex justify-between items-center mb-3">
                    <div>
                      <span className="text-[9px] font-bold" style={{ color: palette.primary }}>SHOP DASHBOARD</span>
                      <h2 className="text-[18px] font-black mt-0.5" style={{ color: style.text }}>フロア管理</h2>
                    </div>
                    <div className="flex gap-2 text-center">
                      <div>
                        <span className="text-[14px] font-black tabular-nums" style={{ color: palette.primary }}>{counts.active}</span>
                        <span className="text-[8px] block" style={{ color: style.textMuted }}>稼働中</span>
                      </div>
                      <div>
                        <span className="text-[14px] font-black tabular-nums" style={{ color: "#F59E0B" }}>{counts.break}</span>
                        <span className="text-[8px] block" style={{ color: style.textMuted }}>休憩</span>
                      </div>
                      <div>
                        <span className="text-[14px] font-black tabular-nums" style={{ color: style.textMuted }}>{counts.empty}</span>
                        <span className="text-[8px] block" style={{ color: style.textMuted }}>空席</span>
                      </div>
                    </div>
                  </div>

                  {/* テーブル選択タブ */}
                  <div className="flex gap-2 border-b pb-1 text-[11px]" style={{ borderColor: style.border }}>
                    <span
                      className="px-2 py-1 font-bold cursor-pointer border-b-2"
                      style={{
                        color: palette.primary,
                        borderColor: palette.primary,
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
                      background: activeTheme === "emerald" ? "#062b16" : "rgba(255, 255, 255, 0.02)",
                      borderColor: style.border,
                      boxShadow: style.glow ? `inset 0 0 20px ${palette.glow}, 0 0 12px rgba(0,0,0,0.5)` : "0 0 12px rgba(0,0,0,0.5)",
                    }}
                  >
                    <div className="text-center">
                      <p className="text-[12px] font-black text-white">Table 1</p>
                      <p className="text-[8px] mt-0.5" style={{ color: style.textMuted }}>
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
                    let seatColor = "rgba(255,255,255,0.04)";
                    let seatBorderColor = style.border;
                    let fontColor = style.text;
                    let glowStyle = "none";

                    if (status === "active") {
                      seatColor = palette.primaryBg || "rgba(255,255,255,0.1)";
                      seatBorderColor = palette.primary;
                      fontColor = "#fff";
                      glowStyle = `0 0 6px ${palette.glow}`;
                    } else if (status === "break") {
                      seatColor = "rgba(245, 158, 11, 0.1)";
                      seatBorderColor = "#F59E0B";
                      fontColor = "#F59E0B";
                      glowStyle = "0 0 6px rgba(245, 158, 11, 0.3)";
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
                          borderRadius: style.buttonRadius || "9999px",
                          borderWidth: style.borderWidth || "1px",
                          borderStyle: style.borderStyle || "solid",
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
                      background: palette.primary,
                      borderColor: style.border,
                      borderRadius: style.buttonRadius || "9999px",
                      color: "#fff",
                    }}
                    title="ディーラーボタン"
                  >
                    D
                  </div>
                </div>

                {/* 操作ガイド */}
                <p className="text-center text-[9px] leading-relaxed" style={{ color: style.textMuted }}>
                  ※席番号 (1〜9) をクリックすると、席の状態を **[空席] ⇄ [稼働中(青)] ⇄ [休憩中(黄)]** に切り替えられます。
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
