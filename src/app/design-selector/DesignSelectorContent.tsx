"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";

// ─── 1. デザインテーマ案 15種類（すべてライトベース） ───────────────────────────────
const THEMES = [
  { id: "light_modern", name: "Timee Modern", desc: "白基調、クリーンな角丸カードと鮮やかなアクセント of 現代風" },
  { id: "minimal_white", name: "Pristine Minimal", desc: "無駄を極限まで省いた純白の美と洗練された極細境界線" },
  { id: "neo_pop", name: "Neo Pop Clean", desc: "太い輪郭線とポップなカラー、フラットで親しみやすい" },
  { id: "pastel_dream", name: "Pastel Latte", desc: "優しいベージュとミルクティーのような暖かみのある角丸" },
  { id: "tech_glass_light", name: "Tech Light Glass", desc: "明るい背景にすりガラスが浮き立つ先進的なライトグラス" },
  { id: "cyberpunk_light", name: "Cyber Light", desc: "明るい白背景にネオンピンクとイエローが映える近未来スタイル" },
  { id: "midnight_luxury_light", name: "Luxury Pearl", desc: "真珠のような上品な輝きとゴールド・プラチナの高級感" },
  { id: "nordic_light", name: "Nordic Soft", desc: "洗練された明るい木目調とソフトグレー of 北欧ミニマリズム" },
  { id: "sunset_light", name: "Morning Sun", desc: "朝焼けのような柔らかなグラデーションと暖色系アクティブ" },
  { id: "emerald_light", name: "Casino Mint", desc: "明るいミントグリーンとゴールド枠の上品なクラシックカジノ" },
  { id: "carbon_light", name: "Aluminium Tech", desc: "アルミニウムの質感を模したヘアライン調とシャープなライム" },
  { id: "tokyo_light", name: "Shibuya Daybreak", desc: "朝の渋谷をイメージしたクリーンシアンとマゼンタ of ライト" },
  { id: "slate_light", name: "Clear Slate", desc: "ニュアンスライトグレーを基調としたフラットでモダンな外観" },
  { id: "royal_light", name: "Royal Porcelain", desc: "白磁のような美しい白にロイヤルブルーの気品ある装飾" },
  { id: "steampunk_light", name: "Ivory Brass", desc: "象牙色と真鍮のヴィンテージライト機械仕掛けスタイル" },
];

// ─── 2. 個別色合い 5種類 ───────────────────────────────────────────────────
const COLORS = [
  { id: "red", name: "Passion Red", primary: "#EF4444", secondary: "#FEE2E2", primaryBg: "rgba(239, 68, 68, 0.08)", glow: "rgba(239, 68, 68, 0.2)" },
  { id: "blue", name: "Ocean Blue", primary: "#3B82F6", secondary: "#DBEAFE", primaryBg: "rgba(59, 130, 246, 0.08)", glow: "rgba(59, 130, 246, 0.2)" },
  { id: "green", name: "Forest Green", primary: "#10B981", secondary: "#D1FAE5", primaryBg: "rgba(16, 185, 129, 0.08)", glow: "rgba(16, 185, 129, 0.2)" },
  { id: "gold", name: "Golden Hour", primary: "#F59E0B", secondary: "#FEF3C7", primaryBg: "rgba(245, 158, 11, 0.08)", glow: "rgba(245, 158, 11, 0.2)" },
  { id: "purple", name: "Royal Purple", primary: "#8B5CF6", secondary: "#EDE9FE", primaryBg: "rgba(139, 92, 246, 0.08)", glow: "rgba(139, 92, 246, 0.2)" },
];

// ─── 3. 各テーマの固有スタイル ─────────────────────────────────────────────────
const THEME_STYLES: Record<string, any> = {
  light_modern: { bg: "#f8fafc", cardBg: "#ffffff", border: "rgba(0,0,0,0.05)", borderWidth: "1px", borderStyle: "solid", text: "#0f172a", textMuted: "#64748b", fontFamily: "system-ui, sans-serif", cardRadius: "16px", buttonRadius: "9999px", shadow: "0 4px 16px rgba(0,0,0,0.03)", glow: false },
  minimal_white: { bg: "#ffffff", cardBg: "#fafafa", border: "#e2e8f0", borderWidth: "1px", borderStyle: "solid", text: "#1e293b", textMuted: "#94a3b8", fontFamily: '"Inter", sans-serif', cardRadius: "4px", buttonRadius: "4px", shadow: "none", glow: false },
  neo_pop: { bg: "#fefbf3", cardBg: "#ffffff", border: "#1e293b", borderWidth: "2px", borderStyle: "solid", text: "#1e293b", textMuted: "#64748b", fontFamily: '"Outfit", sans-serif', cardRadius: "20px", buttonRadius: "12px", shadow: "4px 4px 0px #1e293b", glow: false },
  pastel_dream: { bg: "#fdfbf7", cardBg: "#ffffff", border: "rgba(224, 212, 198, 0.6)", borderWidth: "1px", borderStyle: "solid", text: "#4a3e3d", textMuted: "#8c7b75", fontFamily: '"Quicksand", sans-serif', cardRadius: "24px", buttonRadius: "24px", shadow: "0 8px 20px rgba(224,212,198,0.15)", glow: false },
  tech_glass_light: { bg: "linear-gradient(135deg, #f1f5f9 0%, #e2e8f0 100%)", cardBg: "rgba(255, 255, 255, 0.5)", border: "rgba(255, 255, 255, 0.7)", borderWidth: "1px", borderStyle: "solid", text: "#1e293b", textMuted: "#475569", fontFamily: '"Montserrat", sans-serif', cardRadius: "20px", buttonRadius: "9999px", shadow: "0 10px 30px rgba(0,0,0,0.02)", backdropBlur: "12px", glow: false },
  cyberpunk_light: { bg: "#fafafa", cardBg: "#ffffff", border: "#EF4444", borderWidth: "2px", borderStyle: "solid", text: "#000000", textMuted: "#555555", fontFamily: '"Courier New", monospace', cardRadius: "0px", buttonRadius: "0px", shadow: "4px 4px 0px rgba(239,68,68,0.15)", glow: true },
  midnight_luxury_light: { bg: "#f5f3ff", cardBg: "#ffffff", border: "rgba(139,92,246,0.15)", borderWidth: "1px", borderStyle: "solid", text: "#2e1065", textMuted: "#7c3aed", fontFamily: "Georgia, serif", cardRadius: "16px", buttonRadius: "9999px", shadow: "0 12px 24px rgba(124,58,237,0.04)", glow: false },
  nordic_light: { bg: "#f3f4f6", cardBg: "#ffffff", border: "#e5e7eb", borderWidth: "1px", borderStyle: "solid", text: "#1f2937", textMuted: "#4b5563", fontFamily: '"Helvetica Neue", sans-serif', cardRadius: "2px", buttonRadius: "2px", shadow: "none", glow: false },
  sunset_light: { bg: "linear-gradient(135deg, #fffaf5 0%, #fff1e6 100%)", cardBg: "#ffffff", border: "#fed7aa", borderWidth: "1px", borderStyle: "solid", text: "#431407", textMuted: "#ea580c", fontFamily: "system-ui, sans-serif", cardRadius: "20px", buttonRadius: "20px", shadow: "0 8px 20px rgba(234,88,12,0.04)", glow: false },
  emerald_light: { bg: "#f0fdf4", cardBg: "#ffffff", border: "#bbf7d0", borderWidth: "2px", borderStyle: "double", text: "#064e3b", textMuted: "#059669", fontFamily: '"Times New Roman", serif', cardRadius: "8px", buttonRadius: "6px", shadow: "inset 0 0 10px rgba(5,150,105,0.05)", glow: false },
  carbon_light: { bg: "#f1f5f9", cardBg: "#ffffff", border: "#cbd5e1", borderWidth: "1px", borderStyle: "solid", text: "#334155", textMuted: "#64748b", fontFamily: '"Share Tech Mono", monospace', cardRadius: "6px", buttonRadius: "6px", shadow: "0 2px 4px rgba(0,0,0,0.05)", glow: true },
  tokyo_light: { bg: "#f0f9ff", cardBg: "#ffffff", border: "#38bdf8", borderWidth: "1px", borderStyle: "solid", text: "#0c4a6e", textMuted: "#0284c7", fontFamily: '"Zen Dots", sans-serif', cardRadius: "4px", buttonRadius: "0px", shadow: "0 0 10px rgba(56,189,248,0.2)", glow: true },
  slate_light: { bg: "#f8fafc", cardBg: "#ffffff", border: "#cbd5e1", borderWidth: "1px", borderStyle: "solid", text: "#334155", textMuted: "#475569", fontFamily: "system-ui, sans-serif", cardRadius: "6px", buttonRadius: "6px", shadow: "0 1px 3px rgba(0,0,0,0.05)", glow: false },
  royal_light: { bg: "#f0f4f8", cardBg: "#ffffff", border: "#b9cbd9", borderWidth: "1px", borderStyle: "solid", text: "#1e3a5f", textMuted: "#2c5282", fontFamily: '"Playfair Display", serif', cardRadius: "10px", buttonRadius: "9999px", shadow: "0 6px 12px rgba(30,58,95,0.03)", glow: false },
  steampunk_light: { bg: "#fcf8f2", cardBg: "#ffffff", border: "#d97706", borderWidth: "2px", borderStyle: "ridge", text: "#78350f", textMuted: "#b45309", fontFamily: '"Copperplate", serif', cardRadius: "6px", buttonRadius: "4px", shadow: "0 4px 8px rgba(180,83,9,0.05)", glow: false },
};

// ─── 4. アプリ風デザインシステムの定義 ───────────────────────────────────────────────
const DESIGN_SYSTEMS = [
  { id: "standard", name: "🍌 標準 (ポーカーバナナ)", desc: "伝統的な【楕円形】ポーカーテーブル" },
  { id: "line", name: "💬 LINE風", desc: "親しみやすい【正円形】ポーカーテーブル" },
  { id: "chargespot", name: "🔋 ChargeSPOT風", desc: "四角いスタンドに合わせた【角丸長方形】テーブル" },
  { id: "x", name: "🐦 X (Twitter) 風", desc: "Xロゴにインスパイアされた【六角形】テーブル" },
  { id: "instagram", name: "📸 Instagram風", desc: "正方形写真に合わせた【正方形】テーブル" },
  { id: "tiktok", name: "⚡ TikTok風", desc: "縦型動画アスペクト比に調和する【縦長楕円】テーブル" },
  { id: "discord", name: "👾 Discord風", desc: "ゲームコンソール感のある【八角形】テーブル" },
  { id: "youtube", name: "▶️ YouTube風", desc: "ワイドな配信シアターに合わせた【台形】テーブル" },
  { id: "ubereats", name: "🍔 Uber Eats風", desc: "デリバリー配送に調和する【馬蹄形・U字】テーブル" },
  { id: "mercari", name: "🛍️ メルカリ風", desc: "梱包用の箱をイメージした【ひし形・ダイヤ】テーブル" },
  { id: "smartnews", name: "📰 SmartNews風", desc: "記事グリッドに合わせた【三角形】テーブル" },
  { id: "healthcare", name: "🍎 ヘルスケア風", desc: "心臓や生命を表す【ハート型】ポーカーテーブル" },
  { id: "tinder", name: "🔥 Tinder風", desc: "ロマンチックな出会いの輝き【星型】テーブル" },
  { id: "transit", name: "🚌 乗換案内風", desc: "プラットフォーム線路を模した【平行四辺形】テーブル" },
  { id: "notion", name: "📝 Notion風", desc: "ツインミーティング机風の【半円形（D-Shape）】テーブル" },
];

// ─── 5. 管理者ダッシュボード用のモックデータ ────────────────────────────────────────
const DASHBOARD_STATS: any[] = [
  { key: "total", label: "登録プレイヤー", value: "16", color: "#3B82F6" },
  { key: "active", label: "稼動中プレイヤー", value: "1", color: "#10B981" },
  { key: "scheduled", label: "本日付与予定", value: "0", color: "#F59E0B" },
  { key: "kyc", label: "KYC承認待ち", value: "0", color: "#8B5CF6" },
];

const RECENT_PLAYERS = [
  { screenName: "Kenya", realName: "KENYA NAKAMURA", status: "①仮登録", statusType: "temp", date: "2026/06/14 21:15" },
  { screenName: "KOKI", realName: "KOKI ITO", status: "①仮登録", statusType: "temp", date: "2026/06/11 18:24" },
  { screenName: "shxhvjsjsjsixiuw", realName: "RYUNOSUKE ITO", status: "②承認済", statusType: "approved", date: "2026/06/10 19:49" },
  { screenName: "tthsjsjj__ajaj", realName: "RYUNOSUKE ITO", status: "①仮登録", statusType: "temp", date: "2026/06/10 17:21" },
  { screenName: "gansuke_william", realName: "RYUNOSUKE ITO", status: "②承認済", statusType: "approved", date: "2026/06/08 13:18" },
];

export default function DesignSelectorContent() {
  const [activeTheme, setActiveTheme] = useState("light_modern");
  const [savedTheme, setSavedTheme] = useState("light_modern");
  const [activeColor, setActiveColor] = useState("blue");
  const [isProfileImageEditorOpen, setIsProfileImageEditorOpen] = useState(false);
  const [profileImageStatus, setProfileImageStatus] = useState<"saved" | "editing">("saved");
  
  // システム (全15種) × 表示画面 (8種)
  const [activeSystem, setActiveSystem] = useState<string>("standard");
  const [activePage, setActivePage] = useState<"player" | "admin" | "table" | "home" | "points" | "session" | "login" | "more">("home");
  const [isDark, setIsDark] = useState(false);
  
  const [errorLog, setErrorLog] = useState<string[]>([]);

  useEffect(() => {
    const saved = window.localStorage.getItem("poker-banana-theme");
    if (saved && THEME_STYLES[saved]) {
      setActiveTheme(saved);
      setSavedTheme(saved);
    }
  }, []);

  const saveTheme = () => {
    window.localStorage.setItem("poker-banana-theme", activeTheme);
    setSavedTheme(activeTheme);
  };

  const openProfileImageEditor = () => {
    setProfileImageStatus("saved");
    setIsProfileImageEditorOpen(true);
  };

  const markProfileImageEditing = () => {
    setProfileImageStatus("editing");
  };

  const saveProfileImage = () => {
    setProfileImageStatus("saved");
    setIsProfileImageEditorOpen(false);
  };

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

  // ポーカーテーブル of シート状態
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

  const styleBase = useMemo(() => THEME_STYLES[activeTheme] || THEME_STYLES.light_modern, [activeTheme]);
  const style = useMemo(() => {
    if (!isDark) return styleBase;
    return {
      ...styleBase,
      bg: '#0f0f0f',
      cardBg: '#1a1a2e',
      border: '#2a2a3e',
      text: '#e2e8f0',
      textMuted: '#94a3b8',
      shadow: '0 4px 16px rgba(0,0,0,0.3)',
    };
  }, [styleBase, isDark]);
  const palette = useMemo(() => COLORS.find((c) => c.id === activeColor) || COLORS[1], [activeColor]);

  // 集計値の計算
  const counts = useMemo(() => {
    const arr = Object.values(seats);
    return {
      active: arr.filter((x) => x === "active").length,
      break: arr.filter((x) => x === "break").length,
      empty: arr.filter((x) => x === "empty").length,
    };
  }, [seats]);

  // ブランドごとのヘッダー定義
  const brandHeader = useMemo(() => {
    switch (activeSystem) {
      case "line": return { name: "💬 LINE POKER", bg: "#06C755", text: "#ffffff" };
      case "chargespot": return { name: "🔋 ChargeSPOT", bg: "#00d0c6", text: "#ffffff" };
      case "x": return { name: "🐦 X (Twitter)", bg: "#ffffff", text: "#000000", border: "#e2e8f0" };
      case "instagram": return { name: "📸 Instagram", bg: "#ffffff", text: "#000000", border: "#e2e8f0" };
      case "tiktok": return { name: "⚡ TikTok", bg: "#ffffff", text: "#000000", border: "#e2e8f0" };
      case "discord": return { name: "👾 Discord", bg: "#5865F2", text: "#ffffff" };
      case "youtube": return { name: "▶️ YouTube", bg: "#ffffff", text: "#FF0000", border: "#e2e8f0" };
      case "ubereats": return { name: "🍔 Uber Eats", bg: "#ffffff", text: "#000000", border: "#e2e8f0" };
      case "mercari": return { name: "🛍️ mercari", bg: "linear-gradient(135deg, #f5e6ff, #ffe0ef, #ffecd2)", text: "#333333", border: "none" };
      case "smartnews": return { name: "📰 SmartNews", bg: "#009beb", text: "#ffffff" };
      case "healthcare": return { name: "🍎 ヘルスケア", bg: "#ffffff", text: "#ef4444", border: "#e2e8f0" };
      case "tinder": return { name: "🔥 Tinder", bg: "#ffffff", text: "#ef4444", border: "#e2e8f0" };
      case "transit": return { name: "🚌 乗換案内", bg: "#10B981", text: "#ffffff" };
      case "notion": return { name: "📝 Notion Workspace", bg: "#ffffff", text: "#000000", border: "#e2e8f0" };
      default: return { name: "POKER BANANA", bg: palette.primaryBg, text: palette.primary };
    }
  }, [activeSystem, palette]);

  // ─── 15種類のデザインシステムに応じたテーブルパラメータの定義（トップレベル useMemo） ───
  const tableConfig = useMemo(() => {
    // どのデザインであっても画像と同じ「美しい楕円形のポーカーテーブル」に統一する
    const w = 190;
    const h = 100;
    const clip = "";
    const rounded = "rounded-[50px]";
    const borderStyle = "solid";
    const borderWidth = "7px";
    const font = "font-sans";

    // テーマごとの席スタイル
    type SeatStyle = {
      borderRadius: string;
      emptyBg: string;
      emptyBorder: string;
      emptyShadow: string;
      emptyTextColor: string;
      fontSize: string;
      fontWeight: string;
      width: number;
      height: number;
      activeDot: string;
      breakDot: string;
      borderWidth: string;
    };
    let seatStyle: SeatStyle = {
      borderRadius: "9999px",
      emptyBg: "#ffffff",
      emptyBorder: "#cbd5e1",
      emptyShadow: "0 2px 6px rgba(0,0,0,0.1)",
      emptyTextColor: "#334155",
      fontSize: "10px",
      fontWeight: "800",
      width: 32,
      height: 32,
      activeDot: "🟢",
      breakDot: "🟡",
      borderWidth: "2px",
    };

    let name = "Table 1";
    let tableBg = "#f1f5f9";
    let tableBorderColor = palette.primary;

    // 席の座標マップ (x, y) - 楕円形テーブルを美しく囲む9つの座標に統一
    const coords = [
      { x: -35, y: -72 }, // 席1 (上部左)
      { x: 35, y: -72 },  // 席2 (上部右)
      { x: 100, y: -45 }, // 席3 (右上)
      { x: 120, y: 5 },   // 席4 (右)
      { x: 85, y: 58 },   // 席5 (右下)
      { x: 0, y: 75 },    // 席6 (下部中央)
      { x: -85, y: 58 },  // 席7 (左下)
      { x: -120, y: 5 },  // 席8 (左)
      { x: -100, y: -45 },// 席9 (左上)
    ];

    switch (activeSystem) {
      case "line":
        name = "LINE Table";
        tableBg = "#ecfdf5";
        tableBorderColor = "#06c755";
        seatStyle = { ...seatStyle, borderRadius: "16px", emptyBg: "#ffffff", emptyBorder: "#06c755", emptyShadow: "0 2px 8px rgba(6,199,85,0.15)", emptyTextColor: "#06c755", fontSize: "11px", borderWidth: "2.5px", activeDot: "●", breakDot: "◐" };
        break;

      case "chargespot":
        name = "ChargeSPOT Table";
        tableBg = "#f0fdfa";
        tableBorderColor = "#00D0C6";
        seatStyle = { ...seatStyle, borderRadius: "8px", emptyBg: "linear-gradient(135deg, #f0fdfa, #ccfbf1)", emptyBorder: "#00D0C6", emptyShadow: "0 2px 8px rgba(0,208,198,0.2)", emptyTextColor: "#0d9488", fontSize: "10px", borderWidth: "2px", activeDot: "⚡", breakDot: "⏸" };
        break;

      case "x":
        name = "X Table";
        tableBg = "#f0f9ff";
        tableBorderColor = "#1DA1F2";
        seatStyle = { ...seatStyle, borderRadius: "9999px", emptyBg: "#0f1419", emptyBorder: "#2f3336", emptyShadow: "0 2px 10px rgba(0,0,0,0.4)", emptyTextColor: "#e7e9ea", fontSize: "10px", fontWeight: "900", borderWidth: "1px", width: 30, height: 30, activeDot: "✓", breakDot: "…" };
        break;

      case "instagram":
        name = "Instagram Table";
        tableBg = "#fff5f7";
        tableBorderColor = "#db2777";
        seatStyle = { ...seatStyle, borderRadius: "9999px", emptyBg: "linear-gradient(135deg, #f9ce34, #ee2a7b, #6228d7)", emptyBorder: "transparent", emptyShadow: "0 2px 10px rgba(219,39,119,0.3)", emptyTextColor: "#ffffff", fontSize: "10px", fontWeight: "900", borderWidth: "0px", width: 34, height: 34, activeDot: "♥", breakDot: "◌" };
        break;

      case "tiktok":
        name = "TikTok Table";
        tableBg = "#fafafa";
        tableBorderColor = "#fe2c55";
        seatStyle = { ...seatStyle, borderRadius: "10px", emptyBg: "#010101", emptyBorder: "transparent", emptyShadow: "3px 3px 0 #25f4ee, -2px -2px 0 #fe2c55, 0 4px 12px rgba(0,0,0,0.4)", emptyTextColor: "#ffffff", fontSize: "11px", fontWeight: "900", borderWidth: "0px", width: 30, height: 30, activeDot: "🔥", breakDot: "⏸" };
        break;

      case "discord":
        name = "Discord Table";
        tableBg = "#f2f3f5";
        tableBorderColor = "#5865F2";
        seatStyle = { ...seatStyle, borderRadius: "8px", emptyBg: "#36393f", emptyBorder: "#5865F2", emptyShadow: "0 2px 8px rgba(88,101,242,0.3), inset 0 1px 0 rgba(255,255,255,0.06)", emptyTextColor: "#dcddde", fontSize: "10px", borderWidth: "2px", width: 34, height: 30, activeDot: "🟢", breakDot: "🌙" };
        break;

      case "youtube":
        name = "YouTube Table";
        tableBg = "#fff5f5";
        tableBorderColor = "#FF0000";
        seatStyle = { ...seatStyle, borderRadius: "4px", emptyBg: "#ffffff", emptyBorder: "#cc0000", emptyShadow: "0 1px 4px rgba(255,0,0,0.15)", emptyTextColor: "#cc0000", fontSize: "10px", fontWeight: "900", borderWidth: "2px", width: 36, height: 24, activeDot: "▶", breakDot: "⏸" };
        break;

      case "ubereats":
        name = "Uber Eats Table";
        tableBg = "#fcfcfc";
        tableBorderColor = "#06C167";
        seatStyle = { ...seatStyle, borderRadius: "9999px", emptyBg: "#142328", emptyBorder: "transparent", emptyShadow: "0 2px 6px rgba(0,0,0,0.25)", emptyTextColor: "#ffffff", fontSize: "10px", fontWeight: "900", borderWidth: "0px", width: 30, height: 30, activeDot: "✓", breakDot: "…" };
        break;

      case "mercari":
        name = "メルカリ Table";
        tableBg = "#fff8f9";
        tableBorderColor = "#ff0211";
        seatStyle = { ...seatStyle, borderRadius: "9999px", emptyBg: "linear-gradient(145deg, #ffffff, #fff0f3)", emptyBorder: "#fecdd3", emptyShadow: "0 2px 12px rgba(255,2,17,0.1), 0 1px 3px rgba(0,0,0,0.06)", emptyTextColor: "#ff0211", fontSize: "11px", fontWeight: "700", borderWidth: "1.5px", width: 36, height: 36, activeDot: "♡", breakDot: "…" };
        break;

      case "smartnews":
        name = "SmartNews Table";
        tableBg = "#f0f9ff";
        tableBorderColor = "#009beb";
        seatStyle = { ...seatStyle, borderRadius: "9999px", emptyBg: "#f8fafc", emptyBorder: "#009beb", emptyShadow: "0 1px 4px rgba(0,155,235,0.12)", emptyTextColor: "#0369a1", fontSize: "9px", borderWidth: "1.5px", activeDot: "📰", breakDot: "…" };
        break;

      case "healthcare":
        name = "Healthcare Table";
        tableBg = "#fff5f5";
        tableBorderColor = "#ef4444";
        seatStyle = { ...seatStyle, borderRadius: "9999px", emptyBg: "linear-gradient(135deg, #fff1f2, #ffe4e6)", emptyBorder: "#fda4af", emptyShadow: "0 2px 8px rgba(239,68,68,0.12)", emptyTextColor: "#e11d48", fontSize: "10px", borderWidth: "2px", width: 34, height: 34, activeDot: "❤️", breakDot: "💤" };
        break;

      case "tinder":
        name = "Tinder Table";
        tableBg = "#fff5f5";
        tableBorderColor = "#ef4444";
        seatStyle = { ...seatStyle, borderRadius: "9999px", emptyBg: "linear-gradient(150deg, #fd267a, #ff6036)", emptyBorder: "transparent", emptyShadow: "0 4px 14px rgba(253,38,122,0.35)", emptyTextColor: "#ffffff", fontSize: "10px", fontWeight: "900", borderWidth: "0px", width: 36, height: 36, activeDot: "🔥", breakDot: "💤" };
        break;

      case "transit":
        name = "Transit Table";
        tableBg = "#f0fdf4";
        tableBorderColor = "#10B981";
        seatStyle = { ...seatStyle, borderRadius: "2px", emptyBg: "#ffffff", emptyBorder: "#059669", emptyShadow: "0 1px 3px rgba(16,185,129,0.15)", emptyTextColor: "#059669", fontSize: "8px", fontWeight: "900", borderWidth: "2px", width: 26, height: 26, activeDot: "●", breakDot: "○" };
        break;

      case "notion":
        name = "Notion Table";
        tableBg = "#ffffff";
        tableBorderColor = "#000000";
        seatStyle = { ...seatStyle, borderRadius: "3px", emptyBg: "#ffffff", emptyBorder: "#e3e2de", emptyShadow: "none", emptyTextColor: "#37352f", fontSize: "10px", fontWeight: "400", borderWidth: "1px", width: 28, height: 28, activeDot: "✓", breakDot: "—" };
        break;

      default:
        name = "Standard Table";
        tableBg = palette.primaryBg;
        tableBorderColor = palette.primary;
        break;
    }

    return { w, h, clip, rounded, name, borderStyle, borderWidth, tableBg, tableBorderColor, font, coords, seatStyle };
  }, [activeSystem, palette]);

  // ─── 5. 【プレイヤー画面 (15種類のSNS特化レイアウト)】 ─────────────────────────
  const renderPlayerView = () => {
    switch (activeSystem) {
      case "line":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="flex gap-2 items-start">
              <div className="w-7 h-7 rounded-full bg-[#06c755] flex items-center justify-center text-white text-[11px] font-bold">🍌</div>
              <div>
                <span className="text-[9px] text-slate-400 font-bold block mb-0.5">公式バナナ</span>
                <div className="bg-[#ffffff] p-2.5 rounded-lg rounded-tl-none border border-slate-200 text-[10px] leading-relaxed shadow-xs text-slate-700">
                  伊藤様、お疲れ様です！本日 Metro Card Club での稼働が承認され、<strong className="text-[#06c755]">+461 pt</strong> が付与されました！
                </div>
              </div>
            </div>
            <div className="p-4 bg-white border border-slate-200 rounded-lg shadow-xs">
              <div className="flex justify-between items-center mb-1">
                <span className="text-[10px] font-bold text-slate-500">LINE Pay 残高</span>
                <span className="text-[8px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-full font-bold">公式連携済</span>
              </div>
              <div className="text-[28px] font-black text-slate-800">4,517 <span className="text-[11px] font-normal text-slate-400">円相当</span></div>
              <button className="w-full mt-3 py-2 bg-[#06C755] text-white text-[11px] font-bold rounded-md shadow-xs">LINEウォレットで受け取る</button>
            </div>
          </div>
        );
      case "chargespot":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="p-4 bg-white border border-[#00D0C6] rounded-lg shadow-xs">
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[8px] bg-[#00D0C6]/10 text-[#00D0C6] px-1.5 py-0.5 rounded font-bold">RENTAL STATUS</span>
                  <h4 className="text-[13px] font-black mt-1 text-slate-800">バッテリーレンタル中</h4>
                </div>
                <span className="text-[20px]">🔋</span>
              </div>
              <div className="mt-3 flex justify-between items-center text-[10px] border-t border-slate-100 pt-2.5">
                <span className="text-slate-500">店舗: Metro Card Club</span>
                <span className="font-bold text-[#00D0C6]">3時間20分経過</span>
              </div>
            </div>
            <div className="p-4 bg-white border border-slate-200 rounded-lg shadow-xs flex justify-between items-center">
              <div>
                <span className="text-[9px] text-slate-400 block font-bold">保有無料クーポン</span>
                <span className="text-[20px] font-black text-slate-800">4,517 <span className="text-[10px] font-bold text-slate-400">分</span></span>
              </div>
              <button className="px-3.5 py-1.5 bg-[#00D0C6] text-white text-[10px] font-bold rounded-full shadow-xs">返却スロットを探す</button>
            </div>
          </div>
        );
      case "x":
        return (
          <div className="space-y-3 font-sans text-slate-800">
            <div className="p-3.5 bg-white border border-slate-200 rounded-lg shadow-xs space-y-2.5">
              <div className="flex gap-2.5">
                <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center font-bold text-[14px]">🍌</div>
                <div className="flex-1 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-900">ポーカーバナナ公式</span>
                    <span className="text-slate-400">@poker_banana</span>
                    <span className="text-slate-400">· 1時間</span>
                  </div>
                  <p className="text-slate-700 mt-1 leading-relaxed">
                    【ポイント反映】<br />
                    本日もお疲れ様でした！Metroでの稼動データに基づき、アカウントに <strong className="text-[#1DA1F2]">+461 pt</strong> が付与されました。
                  </p>
                  <div className="flex gap-6 mt-3 text-slate-400 text-[10px] font-bold">
                    <span>💬 2</span>
                    <span className="text-green-500">🔁 5</span>
                    <span className="text-red-500">❤️ 12</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="p-4 bg-white border border-slate-200 rounded-lg shadow-xs flex justify-between items-center">
              <div>
                <span className="text-[9px] text-slate-400 block font-bold">現在のポイント残高</span>
                <span className="text-[22px] font-black text-slate-800">4,517 <span className="text-[10px] text-slate-400 font-bold">pt</span></span>
              </div>
              <button className="px-4 py-1.5 bg-black text-white text-[10px] font-bold rounded-full">ポストする</button>
            </div>
          </div>
        );
      case "instagram":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-full border-2 border-pink-500 p-0.5">
                  <div className="w-full h-full rounded-full bg-slate-100 flex items-center justify-center text-[18px]">👤</div>
                </div>
                <div className="flex-1">
                  <h4 className="text-[13px] font-bold text-slate-900">ryunosuke_poker</h4>
                  <div className="flex gap-4 text-[10px] text-slate-500 mt-1 font-bold">
                    <span><strong>3</strong> 投稿</span>
                    <span><strong>4.5k</strong> ポイント</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs">
              <div className="p-2.5 flex items-center gap-2 border-b border-slate-100">
                <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-[10px]">🍌</div>
                <span className="text-[10px] font-bold">poker_banana</span>
              </div>
              <div className="aspect-video bg-gradient-to-r from-purple-100 to-pink-100 flex items-center justify-center text-slate-800 font-black text-[18px]">
                +461 pt 付与完了！ 🎉
              </div>
              <div className="p-3 text-[10px]">
                <p><strong className="font-bold">poker_banana</strong> 伊藤様の本日分のポイント付与が完了しました。現在の総ポイントは4,517ptです！</p>
              </div>
            </div>
          </div>
        );
      case "tiktok":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="relative aspect-[3/4] bg-slate-900 rounded-lg overflow-hidden shadow-md">
              <div className="absolute inset-0 bg-gradient-to-b from-transparent via-black/30 to-black/80 flex flex-col justify-end p-4 text-white">
                <h4 className="text-[12px] font-black">@poker_banana</h4>
                <p className="text-[10px] text-slate-200 leading-relaxed mt-1">
                  Metroで稼度してポイントをGET！本日も +461pt 付与完了！ #ポーカー #ポーカーバナナ
                </p>
                <div className="bg-white/10 p-2 rounded-md flex items-center justify-between mt-2">
                  <span className="text-[9px] font-bold">🍌 獲得ポイント</span>
                  <span className="text-[14px] font-black text-yellow-400">4,517 pt</span>
                </div>
              </div>
              <div className="absolute right-3 bottom-16 flex flex-col items-center gap-3 text-white text-[10px]">
                <div className="flex flex-col items-center">
                  <div className="w-8 h-8 rounded-full bg-red-500 flex items-center justify-center text-[14px] shadow-md">❤️</div>
                  <span className="text-[8px] mt-0.5">1.2k</span>
                </div>
                <div className="flex flex-col items-center">
                  <div className="w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center text-[14px] shadow-md">💬</div>
                  <span className="text-[8px] mt-0.5">48</span>
                </div>
              </div>
            </div>
          </div>
        );
      case "discord":
        return (
          <div className="space-y-3 font-sans text-slate-700 bg-[#f2f3f5] p-3 rounded-lg border border-slate-200">
            <div className="bg-white p-3 rounded-md border border-slate-200 space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-green-500"></span>
                <span className="text-[11px] font-bold">online_member_03</span>
              </div>
              <p className="text-[10px] text-slate-500">「Table 1 で稼働中。時給ポイント加算中！」</p>
            </div>
            <div className="bg-white p-3 rounded-md border border-slate-200 space-y-2">
              <span className="text-[8px] text-slate-400 block font-bold">SYSTEM LOG</span>
              <div className="text-[10px] font-mono leading-relaxed space-y-1 text-slate-600">
                <div>[14:00] user_ryunosuke joined Table 1</div>
                <div>[15:00] +461 pt accrued (Hourly Rakeback)</div>
                <div className="text-indigo-650 font-bold">[Balance] 4,517 pt available</div>
              </div>
            </div>
          </div>
        );
      case "youtube":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-sm">
              <div className="aspect-video bg-slate-900 flex flex-col items-center justify-center text-white relative">
                <span className="text-[32px] text-red-600">▶️</span>
                <span className="text-[9px] absolute bottom-2 left-2 bg-black/60 px-1 rounded">03:45</span>
              </div>
              <div className="p-3">
                <h4 className="text-[12px] font-black">【ポーカーバナナ】本日のMetro稼動ポイント付与完了のお知らせ</h4>
                <div className="flex justify-between items-center text-[9px] text-slate-400 mt-1.5 font-bold">
                  <span>視聴回数 4,517回</span>
                  <span className="text-red-600 font-bold">チャンネル登録 16人</span>
                </div>
              </div>
            </div>
          </div>
        );
      case "ubereats":
        return (
          <div className="space-y-4 font-sans text-slate-900">
            <div className="p-4 bg-white border-2 border-black rounded-lg shadow-xs space-y-3">
              <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                <div>
                  <span className="text-[9px] text-slate-400 block font-bold">ESTIMATED ARRIVAL</span>
                  <span className="text-[16px] font-black">ポイントお届け完了</span>
                </div>
                <span className="text-[24px]">🛵</span>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="text-[#06C167]">●</span>
                  <span>稼動確認：Metro Card Club (承認済)</span>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="text-[#06C167]">●</span>
                  <span>付与ポイント：<strong>+461 pt</strong></span>
                </div>
              </div>
            </div>
            <div className="p-4 bg-white border border-slate-200 rounded-lg shadow-xs flex justify-between items-center">
              <div>
                <span className="text-[8px] text-slate-400 block font-bold">UBER BALANCE</span>
                <span className="text-[20px] font-black">4,517 <span className="text-[10px] text-slate-400 font-bold">pt</span></span>
              </div>
              <button className="px-4 py-1.5 bg-[#06C167] text-white text-[10px] font-bold rounded-lg shadow-sm">カートを表示 (交換)</button>
            </div>
          </div>
        );
      case "mercari":
        return (
          <div className="space-y-3 font-sans text-slate-800">
            {/* ポイント残高 */}
            <div className="p-4 bg-white rounded-lg shadow-sm border border-slate-100">
              <span className="text-[9px] text-slate-400 block font-bold mb-1">ポイント残高</span>
              <div className="flex justify-between items-baseline">
                <span className="text-[30px] font-black text-[#ff0211]">
                  4,517 <span className="text-[11px] font-normal text-slate-400">pt</span>
                </span>
                <button className="px-4 py-1.5 bg-[#ff0211] text-white text-[10px] font-bold rounded-full shadow-sm">交換する</button>
              </div>
            </div>
            {/* プロモ進捗 */}
            <div className="bg-white rounded-lg shadow-sm border border-slate-100 p-4">
              <div className="flex justify-between items-center mb-2">
                <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-red-50 text-[#ff0211]">PROMO-40H</span>
                <span className="text-[9px] text-slate-400 font-bold">残高: 4,000 pt</span>
              </div>
              <p className="text-[10px] text-slate-500 leading-normal">条件達成まで時給ポイント加算が優先的に行われます。</p>
              <div className="space-y-1.5 mt-3">
                <div className="flex justify-between text-[9px] font-bold text-slate-400">
                  <span>時間消化進捗</span>
                  <span>30% (12 / 40h)</span>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                  <div className="h-full rounded-full bg-[#ff0211]" style={{ width: "30%" }} />
                </div>
              </div>
            </div>
            {/* 直近の稼働 */}
            <div className="bg-white rounded-lg shadow-sm border border-slate-100 divide-y divide-slate-50">
              <div className="px-4 py-3 flex items-center justify-between">
                <span className="text-[9px] font-bold text-slate-400">最新の稼働</span>
              </div>
              <div className="px-4 py-3 flex items-center">
                <div className="flex-1">
                  <span className="text-[11px] font-bold text-slate-700">Metro Card Club</span>
                  <span className="text-[8px] text-slate-400 block mt-0.5">通常稼働 · +461 pt</span>
                </div>
                <span className="text-[10px] text-slate-400">＞</span>
              </div>
            </div>
          </div>
        );
      case "smartnews":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="flex border-b border-slate-200 text-[10px] font-bold -mx-3.5 bg-white">
              <span className="flex-1 py-1.5 text-center text-red-500 border-b-2 border-red-500">クーポン</span>
              <span className="flex-1 py-1.5 text-center text-slate-400">ポーカー</span>
              <span className="flex-1 py-1.5 text-center text-slate-400">履歴</span>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-xs space-y-2">
              <span className="text-[8px] text-red-500 font-bold">バナナ速報</span>
              <div className="flex gap-2">
                <div className="flex-1 text-[11px] leading-snug">
                  <h4 className="font-bold">【Metro】本日の稼働に対するポイント還元 +461 pt が即時付与されました！</h4>
                  <span className="text-[8px] text-slate-400 block mt-1">ポーカーバナナ · 1時間前</span>
                </div>
                <div className="w-12 h-12 bg-slate-100 rounded flex items-center justify-center text-[14px] shrink-0">🍌</div>
              </div>
            </div>
          </div>
        );
      case "healthcare":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="p-4 bg-white border border-slate-200 rounded-lg shadow-xs space-y-3">
              <span className="text-[9px] font-bold text-red-500 tracking-wider block">HEALTHCARE METRICS</span>
              <div className="flex items-center gap-4">
                <div className="relative w-14 h-14 flex items-center justify-center">
                  <span className="text-[24px]">🔴</span>
                  <span className="absolute text-[8px] font-black text-slate-700">30%</span>
                </div>
                <div className="flex-1 text-[10px] space-y-1">
                  <div className="flex justify-between font-bold"><span className="text-red-500">● 稼働時間</span> <span>12 / 40 時間</span></div>
                  <div className="flex justify-between font-bold"><span className="text-green-500">● 獲得ポイント</span> <span>+461 pt</span></div>
                  <div className="flex justify-between font-bold"><span className="text-cyan-500">● 総ポイント</span> <span>4,517 pt</span></div>
                </div>
              </div>
            </div>
          </div>
        );
      case "tinder":
        return (
          <div className="space-y-4 font-sans text-slate-800 flex-1 flex flex-col justify-between h-full">
            <div className="relative flex-1 bg-gradient-to-b from-pink-500 to-red-500 border border-slate-200 rounded-3xl overflow-hidden shadow-md flex flex-col justify-end min-h-[300px]">
              <div className="p-4 text-white z-10">
                <div className="flex items-center gap-2">
                  <span className="text-[16px] font-black">Metro 40H プロモ</span>
                  <span className="text-[11px] bg-red-600 px-1.5 py-0.5 rounded font-bold">NEW</span>
                </div>
                <p className="text-[10px] text-slate-200 mt-1">時給加算ポイントが大幅アップ中！現在12時間達成。マッチしてさらに稼ごう。</p>
              </div>
            </div>
            <div className="flex justify-center gap-4 py-2">
              <button className="w-10 h-10 rounded-full border-2 border-red-500 bg-white text-red-500 text-[14px] font-black shadow-xs flex items-center justify-center">❌</button>
              <button className="w-10 h-10 rounded-full border-2 border-green-500 bg-white text-green-500 text-[14px] font-black shadow-xs flex items-center justify-center">💚</button>
            </div>
          </div>
        );
      case "transit":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="p-4 bg-white border border-slate-200 rounded-lg shadow-xs space-y-3">
              <span className="text-[8px] bg-emerald-500 text-white px-2 py-0.5 rounded font-bold">乗換案内ルート</span>
              <div className="space-y-2 text-[11px] pl-2 border-l-2 border-emerald-500 relative">
                <div className="relative">
                  <span className="absolute -left-3.5 top-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                  <strong>仮登録 (出発)</strong> <span className="text-[8px] text-slate-400">10:20発</span>
                </div>
                <div className="relative mt-2">
                  <span className="absolute -left-3.5 top-0.5 w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                  <strong>KYC承認 (乗換)</strong> <span className="text-[8px] text-slate-400">10:30発</span>
                </div>
                <div className="relative mt-2">
                  <span className="absolute -left-3.5 top-0.5 w-2.5 h-2.5 rounded-full bg-red-500"></span>
                  <strong>プロモ達成 (到着)</strong> <span className="text-[8px] text-slate-400">現在 4,517 pt</span>
                </div>
              </div>
            </div>
          </div>
        );
      case "notion":
        return (
          <div className="space-y-4 font-mono text-[10px] leading-relaxed text-slate-800">
            <div className="border-b pb-2">
              <span className="text-slate-400">📁 Poker Workspace / 👤 My Account</span>
              <h3 className="text-[12px] font-bold mt-1 text-slate-900">ryunosuke_ito.md</h3>
            </div>
            <div className="space-y-2">
              <details open className="cursor-pointer">
                <summary className="font-bold hover:bg-slate-100 p-1 rounded">▶ ポイント残高 (Points Balance)</summary>
                <div className="pl-4 mt-1 border-l border-slate-200 py-1 space-y-1">
                  <p>・保有ポイント: <strong className="text-slate-900 font-bold">4,517 pt</strong></p>
                  <p>・最終付与: <span className="text-slate-500">2026/06/06 (+461 pt)</span></p>
                </div>
              </details>
            </div>
          </div>
        );
      default:
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="p-4 border shadow-sm" style={{ background: style.cardBg, borderColor: style.border, borderRadius: style.cardRadius }}>
              <span className="text-[9px] font-bold block opacity-60 uppercase tracking-widest mb-1">POINTS BALANCE</span>
              <div className="flex justify-between items-baseline">
                <span className="text-[34px] font-black tracking-tight" style={{ color: palette.primary }}>
                  4,517 <span className="text-[12px] font-bold opacity-60">pt</span>
                </span>
                <button className="px-3.5 py-1.5 text-[10px] font-bold text-white shadow hover:opacity-90" style={{ background: palette.primary, borderRadius: style.buttonRadius || "9999px" }}>
                  交換する
                </button>
              </div>
            </div>
            <div className="p-4 border" style={{ background: style.cardBg, borderColor: style.border, borderRadius: style.cardRadius }}>
              <div className="flex justify-between items-center mb-2">
                <span className="text-[9px] font-bold px-2 py-0.5 rounded" style={{ background: palette.primaryBg, color: palette.primary }}>PROMO-40H</span>
                <span className="text-[9px] opacity-60 font-bold">残高: 4,000 pt</span>
              </div>
              <p className="text-[10px] leading-normal" style={{ color: style.textMuted }}>条件達成まで時給ポイント加算が優先的に行われます。</p>
              <div className="space-y-1.5 mt-3">
                <div className="flex justify-between text-[9px] font-bold opacity-60">
                  <span>時間消化進捗</span>
                  <span>30% (12 / 40h)</span>
                </div>
                <div className="w-full bg-slate-100 h-2 overflow-hidden border" style={{ borderColor: style.border, borderRadius: style.cardRadius }}>
                  <div className="h-full" style={{ background: palette.primary, width: "30%" }} />
                </div>
              </div>
            </div>
          </div>
        );
    }
  };

  // ─── 6. 【管理者画面 (15種類のSNS特化レイアウト)】 ─────────────────────────
  const renderAdminView = () => {
    switch (activeSystem) {
      case "line":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="bg-emerald-50 border border-emerald-100 p-3 rounded-lg flex justify-between items-center">
              <div>
                <span className="text-[8px] font-black text-emerald-600 block">LINE OFFICIAL ACCOUNT</span>
                <h4 className="text-[13px] font-bold">PB 配信アナリティクス</h4>
              </div>
              <span className="text-[20px]">📊</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 text-center">
              {DASHBOARD_STATS.slice(0, 4).map(s => (
                <div key={s.key} className="bg-white border border-slate-200 p-2 rounded-md">
                  <span className="text-[7px] text-slate-400 block font-bold leading-tight truncate">{s.label}</span>
                  <span className="text-[16px] font-black text-[#10B981] block mt-1">{s.value}</span>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <span className="text-[9px] font-black text-slate-400 block">💬 トーク認証待ちプレイヤー (KYC/仮登録)</span>
              <div className="space-y-1.5">
                {RECENT_PLAYERS.map((p, i) => (
                  <div key={i} className="bg-white border p-3 rounded-lg flex justify-between items-center shadow-xs">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center font-bold text-[12px] text-slate-500">👤</div>
                      <div>
                        <span className="text-[12px] font-bold block">{p.screenName}</span>
                        <span className="text-[8px] text-slate-400 block mt-0.5">{p.status} · {p.date}</span>
                      </div>
                    </div>
                    <button onClick={() => alert("Approved")} className="px-3 py-1 bg-[#10B981] text-white text-[10px] font-bold rounded-full shadow-xs">承認</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      case "chargespot":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="bg-[#00D0C6]/10 border border-[#00D0C6]/20 p-3 rounded-lg flex justify-between items-center">
              <div>
                <span className="text-[8px] font-black text-[#00D0C6] block">ChargeSPOT MANAGER</span>
                <h4 className="text-[13px] font-bold">スタンドスロット稼働状況</h4>
              </div>
              <span className="text-[20px]">🔋</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 text-center">
              {DASHBOARD_STATS.slice(0, 4).map(s => (
                <div key={s.key} className="bg-white border border-slate-200 p-2 rounded-md">
                  <span className="text-[7px] text-slate-400 block font-bold leading-tight truncate">{s.label}</span>
                  <span className="text-[16px] font-black text-[#00D0C6] block mt-1">{s.value}</span>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <span className="text-[9px] font-black text-slate-400 block">🔋 レンタル中スロット (KYC承認待ち)</span>
              <div className="space-y-1.5">
                {RECENT_PLAYERS.filter(p => p.statusType === "temp").map((p, i) => (
                  <div key={i} className="bg-white border p-3 rounded-lg flex justify-between items-center shadow-xs">
                    <div>
                      <span className="text-[12px] font-bold block">{p.screenName}</span>
                      <span className="text-[8px] text-slate-400 block mt-0.5">{p.realName}</span>
                    </div>
                    <button onClick={() => alert("Approved")} className="px-3 py-1 bg-[#00D0C6] text-white text-[10px] font-bold rounded-full">認証</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      case "x":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="p-3 border rounded-md bg-slate-50">
              <span className="text-[9px] text-slate-400 block font-bold">📊 アナリティクス通知</span>
              <div className="grid grid-cols-3 gap-2 mt-2 text-center">
                <div>
                  <span className="text-[8px] text-slate-400 block leading-tight">登録数</span>
                  <span className="text-[16px] font-black text-[#3B82F6]">16</span>
                </div>
                <div>
                  <span className="text-[8px] text-slate-400 block leading-tight">稼働中</span>
                  <span className="text-[16px] font-black text-[#10B981]">1</span>
                </div>
                <div>
                  <span className="text-[8px] text-slate-400 block leading-tight">KYC承認</span>
                  <span className="text-[16px] font-black text-[#8B5CF6]">0</span>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <span className="text-[10px] font-bold text-slate-400 block">🔔 通知タイムライン</span>
              <div className="divide-y border border-slate-200 rounded-md overflow-hidden bg-white">
                {RECENT_PLAYERS.map((p, i) => (
                  <div key={i} className="p-3 flex gap-2.5 items-start hover:bg-slate-50 transition-colors">
                    <span className="text-[14px]">👤</span>
                    <div className="flex-1 text-[11px]">
                      <div className="flex justify-between">
                        <span className="font-bold text-slate-955">{p.screenName} <span className="text-[#3B82F6] font-normal">@{p.screenName.toLowerCase()}</span></span>
                        <span className="text-[8px] text-slate-400">{p.date.split(" ")[0]}</span>
                      </div>
                      <p className="text-slate-650 mt-0.5 leading-relaxed">ポーカーバナナに{p.statusType === "approved" ? "承認されました！ 🛡️" : "仮登録として申請しました ⏳"}</p>
                      {p.statusType === "temp" && (
                        <button onClick={() => alert("Approved")} className="mt-1.5 px-3 py-0.5 bg-[#3B82F6] text-white text-[9px] font-bold rounded-full">KYCを承認</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      case "instagram":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="p-3 border rounded-md bg-white text-slate-700">
              <span className="text-[9px] font-bold block">プロフェッショナルダッシュボード</span>
              <span className="text-[10px] text-slate-400 mt-0.5 block">過去30日間のインサイト · 登録 16人</span>
            </div>
            <div className="space-y-2">
              <span className="text-[10px] font-bold text-slate-400 block">👤 フォローリクエスト (KYC承認待ち)</span>
              <div className="space-y-2">
                {RECENT_PLAYERS.filter(p => p.statusType === "temp").map((p, i) => (
                  <div key={i} className="flex justify-between items-center py-1">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-slate-200 border flex items-center justify-center text-[12px] font-bold">👤</div>
                      <div>
                        <span className="text-[11px] font-bold block">{p.screenName}</span>
                        <span className="text-[9px] text-slate-400 block">{p.realName}</span>
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button onClick={() => alert("Approved")} className="px-3 py-1 bg-blue-500 text-white text-[10px] font-bold rounded-lg">確認 (承認)</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      case "tiktok":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="p-3 border rounded-md bg-slate-900 text-white">
              <span className="text-[9px] text-slate-400 block font-bold">TikTok Creator Studio</span>
              <span className="text-[11px] font-bold mt-1 block">アクティブなライブ配信枠: 1枠</span>
            </div>
            <div className="space-y-2">
              <span className="text-[10px] font-bold text-slate-400 block">⚡ コラボ配信リクエスト (承認待ち)</span>
              <div className="space-y-1.5">
                {RECENT_PLAYERS.map((p, i) => (
                  <div key={i} className="bg-white border p-3 rounded-lg flex justify-between items-center shadow-xs">
                    <div>
                      <span className="text-[11px] font-bold block">{p.screenName}</span>
                      <span className="text-[8px] text-slate-400 block mt-0.5">{p.status}</span>
                    </div>
                    <button onClick={() => alert("Approved")} className="px-3 py-1 bg-red-500 text-white text-[10px] font-bold rounded-md">配信承認</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      case "discord":
        return (
          <div className="flex-1 flex flex-col font-sans text-slate-700 -mx-3.5 -mb-6 h-[540px] border-t bg-white">
            <div className="flex flex-1">
              <div className="w-24 bg-[#f2f3f5] border-r p-2 space-y-1.5 text-[9px] font-bold shrink-0">
                <div className="bg-[#e3e5e8] p-1 rounded">メンバー管理</div>
                <div className="p-1 opacity-60">安全設定</div>
              </div>
              <div className="flex-1 p-3 space-y-3 overflow-y-auto">
                <span className="text-[9px] font-bold text-slate-400 block">メンバーリスト (ロール管理)</span>
                <div className="space-y-1.5">
                  {RECENT_PLAYERS.map((p, i) => (
                    <div key={i} className="p-2 bg-white border rounded flex justify-between items-center text-[10px]">
                      <div>
                        <strong className="block text-slate-800">@{p.screenName.toLowerCase()}</strong>
                        <span className="text-[8px] text-slate-400 block mt-0.5">{p.status}</span>
                      </div>
                      {p.statusType === "temp" && (
                        <button onClick={() => alert("Approved")} className="px-2 py-0.5 bg-[#5865F2] text-white text-[9px] font-bold rounded">認証</button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      case "youtube":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="p-3 border rounded-md bg-red-50 border-red-100 flex justify-between items-center">
              <div>
                <span className="text-[8px] font-black text-red-655 block">YouTube Studio</span>
                <h4 className="text-[13px] font-bold text-slate-900">チャンネルの分析情報</h4>
              </div>
              <span className="text-[20px]">▶️</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div>
                <span className="text-[8px] text-slate-400 block leading-tight">登録者数</span>
                <span className="text-[15px] font-black text-slate-800">16人</span>
              </div>
              <div>
                <span className="text-[8px] text-slate-400 block leading-tight">総再生時間 (稼動)</span>
                <span className="text-[15px] font-black text-slate-800">12h</span>
              </div>
              <div>
                <span className="text-[8px] text-slate-400 block leading-tight">承認待ちコメント</span>
                <span className="text-[15px] font-black text-red-655">3件</span>
              </div>
            </div>
            <div className="space-y-2">
              <span className="text-[9px] font-bold text-slate-400 block">💬 公開承認待ちプレイヤー</span>
              <div className="space-y-1.5">
                {RECENT_PLAYERS.filter(p => p.statusType === "temp").map((p, i) => (
                  <div key={i} className="bg-white border p-3 rounded-lg flex justify-between items-center shadow-xs">
                    <div>
                      <span className="text-[11px] font-bold block">{p.screenName}</span>
                      <span className="text-[8px] text-slate-400 block mt-0.5">申請: {p.date}</span>
                    </div>
                    <button onClick={() => alert("Approved")} className="px-3 py-1 bg-red-600 text-white text-[10px] font-bold rounded-lg">公開承認</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      case "ubereats":
        return (
          <div className="space-y-4 font-sans text-black">
            <div className="border-b border-black pb-2">
              <span className="text-[9px] font-black bg-black text-white px-2 py-0.5">UBER EATS MANAGER</span>
              <h4 className="text-[18px] font-black mt-1.5">新規登録・KYC承認待ち伝票</h4>
            </div>
            <div className="flex flex-wrap gap-2 border-b border-slate-100 pb-3">
              {DASHBOARD_STATS.map(s => (
                <div key={s.key} className="border border-black p-2 shrink-0 min-w-[80px]">
                  <span className="text-[7px] font-black block tracking-tighter uppercase">{s.label}</span>
                  <span className="text-[20px] font-black block mt-1">{s.value}</span>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              {RECENT_PLAYERS.map((p, i) => (
                <div key={i} className="border-2 border-black p-3 bg-white space-y-2">
                  <div className="flex justify-between items-center border-b border-slate-100 pb-1.5">
                    <span className="text-[12px] font-black">{p.screenName}</span>
                    <span className="text-[9px] font-bold bg-slate-100 px-2 py-0.5">{p.status}</span>
                  </div>
                  <div className="flex justify-between items-center text-[10px]">
                    <span className="opacity-60">{p.realName}</span>
                    <button onClick={() => alert("Approved")} className="px-3.5 py-1 bg-[#06C167] text-white text-[9px] font-black hover:opacity-90">注文を承認する (KYC)</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      case "mercari":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="p-3 border rounded-md bg-red-50 border-red-100">
              <span className="text-[9px] text-[#ff0211] block font-bold">🛍️ メルカリ取引管理</span>
              <div className="grid grid-cols-3 gap-1.5 text-center mt-2">
                <div>
                  <span className="text-[8px] text-slate-400 block leading-tight">出品中</span>
                  <span className="text-[16px] font-black text-slate-800">16</span>
                </div>
                <div>
                  <span className="text-[8px] text-slate-400 block leading-tight">取引中</span>
                  <span className="text-[16px] font-black text-slate-800">1</span>
                </div>
                <div>
                  <span className="text-[8px] text-slate-400 block leading-tight">発送待ち</span>
                  <span className="text-[16px] font-black text-[#ff0211]">3</span>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <span className="text-[9px] font-bold text-slate-400 block">📦 発送待ち・承認手続き</span>
              <div className="space-y-2">
                {RECENT_PLAYERS.map((p, i) => (
                  <div key={i} className="bg-white border p-3 rounded-lg flex justify-between items-center shadow-xs">
                    <div>
                      <span className="text-[12px] font-bold block">{p.screenName}</span>
                      <span className="text-[8px] text-slate-400 block mt-0.5">{p.status} · {p.date}</span>
                    </div>
                    {p.statusType === "temp" && (
                      <button onClick={() => alert("Approved")} className="px-3.5 py-1 bg-[#ff0211] text-white text-[9px] font-bold rounded-lg shadow-xs">承認する</button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      case "smartnews":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="p-3 border rounded-md bg-[#009beb]/10 border-[#009beb]/20">
              <span className="text-[9px] text-[#009beb] block font-bold">📰 SmartNews 配信コンソール</span>
              <div className="flex justify-between items-center mt-2 text-[11px] font-bold">
                <span>登録プレイヤー: 16人</span>
                <span>公開記事数: 3本</span>
              </div>
            </div>
            <div className="space-y-2">
              <span className="text-[9px] font-bold text-slate-400 block">📝 下書き記事 (KYC承認待ち)</span>
              <div className="space-y-2">
                {RECENT_PLAYERS.filter(p => p.statusType === "temp").map((p, i) => (
                  <div key={i} className="bg-white border p-3 rounded-lg flex justify-between items-center shadow-xs">
                    <div>
                      <span className="text-[12px] font-bold block">{p.screenName}</span>
                      <span className="text-[8px] text-slate-400 block mt-0.5">作成: {p.date}</span>
                    </div>
                    <button onClick={() => alert("Approved")} className="px-3.5 py-1 bg-[#009beb] text-white text-[9px] font-bold rounded-lg">記事公開 (承認)</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      case "healthcare":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="p-3 border rounded-md bg-red-50 border-red-100 flex justify-between items-center">
              <div>
                <span className="text-[9px] text-red-500 font-bold block">🏥 Clinic Ledger (カルテ)</span>
                <span className="text-[13px] font-black text-slate-900 mt-1 block">新規問診票: 3件</span>
              </div>
              <span className="text-[20px]">🩺</span>
            </div>
            <div className="space-y-2">
              <span className="text-[9px] font-bold text-slate-400 block">👤 未確認カルテ (KYC承認待ち)</span>
              <div className="space-y-2">
                {RECENT_PLAYERS.filter(p => p.statusType === "temp").map((p, i) => (
                  <div key={i} className="bg-white border p-3 rounded-lg flex justify-between items-center shadow-xs">
                    <div>
                      <span className="text-[12px] font-bold block">{p.screenName}</span>
                      <span className="text-[8px] text-slate-400 block mt-0.5">カルテ: {p.realName}</span>
                    </div>
                    <button onClick={() => alert("Approved")} className="px-3.5 py-1 bg-red-500 text-white text-[9px] font-bold rounded-lg shadow-xs">カルテ承認</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      case "tinder":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="p-3 border rounded-md bg-gradient-to-r from-pink-500/10 to-red-500/10 border-pink-200">
              <span className="text-[9px] text-pink-600 font-bold block">🔥 Tinder Match Discovery</span>
              <span className="text-[11px] font-bold text-slate-700 mt-1 block">あなたにLikeを送った人: 3名</span>
            </div>
            <div className="space-y-2">
              <span className="text-[9px] font-bold text-slate-400 block">💚 マッチ待ちリスト (KYC承認申請)</span>
              <div className="space-y-2">
                {RECENT_PLAYERS.filter(p => p.statusType === "temp").map((p, i) => (
                  <div key={i} className="bg-white border p-3 rounded-lg flex justify-between items-center shadow-sm">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center font-bold text-[12px]">👤</div>
                      <div>
                        <span className="text-[12px] font-bold block">{p.screenName}</span>
                        <span className="text-[8px] text-slate-400 block mt-0.5">{p.date}</span>
                      </div>
                    </div>
                    <button onClick={() => alert("Approved")} className="px-3 py-1 bg-gradient-to-r from-pink-500 to-red-500 text-white text-[10px] font-bold rounded-full">マッチ (承認)</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      case "transit":
        return (
          <div className="space-y-4 font-sans text-slate-800">
            <div className="p-3 border rounded-md bg-emerald-50 border-emerald-100">
              <span className="text-[9px] text-emerald-600 font-bold block">🚌 運行管理指示室</span>
              <div className="flex justify-between items-center mt-2 text-[11px] font-bold text-slate-700">
                <span>登録路線: 16路線</span>
                <span>臨時ダイヤ申請: 3件</span>
              </div>
            </div>
            <div className="space-y-2">
              <span className="text-[9px] font-bold text-slate-400 block">⚠️ 運行前点検 (KYC承認待ちダイヤ)</span>
              <div className="space-y-2">
                {RECENT_PLAYERS.filter(p => p.statusType === "temp").map((p, i) => (
                  <div key={i} className="bg-white border p-3 rounded-lg flex justify-between items-center shadow-sm">
                    <div>
                      <span className="text-[12px] font-bold block">{p.screenName} 行</span>
                      <span className="text-[8px] text-slate-400 block mt-0.5">申請列車: {p.realName}</span>
                    </div>
                    <button onClick={() => alert("Approved")} className="px-3.5 py-1 bg-emerald-500 text-white text-[9px] font-bold rounded-lg shadow-xs">発車承認</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      case "notion":
        return (
          <div className="space-y-4 font-mono text-[11px] leading-relaxed text-slate-800">
            <h3 className="font-bold border-b pb-1">📋 KYC Verification Database</h3>
            <div className="max-w-full overflow-hidden">
              <table className="min-w-full text-left border-collapse text-[10px]">
                <thead>
                  <tr className="border-b text-slate-400">
                    <th className="pb-1 font-normal">Aa Name</th>
                    <th className="pb-1 font-normal">📍 Status</th>
                    <th className="pb-1 font-normal text-right">⚙️ Action</th>
                  </tr>
                </thead>
                <tbody>
                  {RECENT_PLAYERS.map((p, i) => (
                    <tr key={i} className="border-b hover:bg-slate-50">
                      <td className="py-2 font-bold">{p.screenName}</td>
                      <td className="py-2">
                        <span className={`px-1.5 py-0.5 rounded text-[9px] ${p.statusType === "approved" ? "bg-emerald-100 text-emerald-800" : "bg-yellow-100 text-yellow-800"}`}>
                          {p.status}
                        </span>
                      </td>
                      <td className="py-2 text-right">
                        {p.statusType === "temp" ? (
                          <button onClick={() => alert("Approved")} className="px-2 py-0.5 bg-black text-white rounded text-[9px]">Approve</button>
                        ) : (
                          <span className="opacity-40">✓</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      default:
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-4 gap-1.5 text-center">
              {DASHBOARD_STATS.slice(0, 4).map(s => (
                <div key={s.key} className="p-2.5 border rounded-md" style={{ background: style.cardBg, borderColor: style.border }}>
                  <span className="text-[7.5px] block opacity-60 font-bold leading-tight truncate">{s.label}</span>
                  <span className="text-[15px] font-black block mt-1" style={{ color: palette.primary }}>{s.value}</span>
                </div>
              ))}
            </div>
            <div className="max-w-full overflow-hidden border text-[9.5px]" style={{ background: style.cardBg, borderColor: style.border, borderRadius: style.cardRadius }}>
              <table className="min-w-full text-left border-collapse">
                <thead>
                  <tr className="border-b text-[8px]" style={{ borderColor: style.border, color: style.textMuted }}>
                    <th className="p-2 font-bold">登録名</th>
                    <th className="p-2 font-bold text-center">ステータス</th>
                    <th className="p-2 font-bold text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {RECENT_PLAYERS.slice(0, 4).map((p, i) => (
                    <tr key={i} className="border-b" style={{ borderColor: style.border }}>
                      <td className="p-2">
                        <div className="font-bold">{p.screenName}</div>
                        <div className="text-[8px] opacity-50">{p.realName}</div>
                      </td>
                      <td className="p-2 text-center align-middle">
                        <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold ${p.statusType === "approved" ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-600"}`}>
                          {p.status}
                        </span>
                      </td>
                      <td className="p-2 text-right align-middle font-bold">
                        <span className="cursor-pointer text-[9px]" style={{ color: palette.primary }} onClick={() => alert("Approved")}>承認 →</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
    }
  };

  // ─── 7. 【テーブル画面 (SVGベースのリアルポーカーテーブル)】 ───
  const renderTableView = (isEmbedded = false) => {
    const embedBorderColor = style.border || "#e2e8f0";

    // フェルトのベースカラーをテーマに応じて変更
    const feltColor = tableConfig.tableBorderColor;

    return (
      <div 
        className={`${
          isEmbedded 
            ? "mt-6 pt-6 border-t space-y-4" 
            : "flex-1 flex flex-col justify-between h-full"
        } ${tableConfig.font}`}
        style={isEmbedded ? { borderTopColor: embedBorderColor } : undefined}
      >
        <div>
          <h3 className="text-[12px] font-black tracking-tight" style={{ color: style.text }}>
            🃏 {tableConfig.name} (Table 1)
          </h3>
          <span className="text-[9px] text-slate-400 font-bold block mt-0.5">
            稼働: {counts.active} | 休憩: {counts.break} | 空席: {counts.empty}
          </span>
        </div>

        <div className={`flex justify-center items-center py-6 relative my-auto ${isEmbedded ? "min-h-[260px]" : "flex-1 min-h-[300px]"}`}>
          {/* ──── テーマカラー対応リアルポーカーテーブル ──── */}
          <svg viewBox="0 0 320 180" className="w-[260px] h-auto" style={{ filter: "drop-shadow(0 6px 16px rgba(0,0,0,0.2))" }}>
            <defs>
              {/* 外枠ウッドレール */}
              <linearGradient id={`rail-${activeSystem}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#8B6B4A" />
                <stop offset="30%" stopColor="#6D4C2F" />
                <stop offset="70%" stopColor="#5C3D2E" />
                <stop offset="100%" stopColor="#3E2723" />
              </linearGradient>
              {/* クッションパッド */}
              <linearGradient id={`cushion-${activeSystem}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#5C4033" />
                <stop offset="50%" stopColor="#4A3520" />
                <stop offset="100%" stopColor="#3B2A18" />
              </linearGradient>
              {/* フェルト面（テーマカラー） */}
              <radialGradient id={`felt-${activeSystem}`} cx="50%" cy="38%" r="65%">
                <stop offset="0%" stopColor={feltColor} stopOpacity="0.18" />
                <stop offset="50%" stopColor={feltColor} stopOpacity="0.12" />
                <stop offset="100%" stopColor={feltColor} stopOpacity="0.08" />
              </radialGradient>
              {/* フェルトハイライト */}
              <radialGradient id={`felt-hi-${activeSystem}`} cx="50%" cy="30%" r="50%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.08" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
              </radialGradient>
              {/* カップホルダー */}
              <radialGradient id={`cup-${activeSystem}`} cx="50%" cy="40%" r="50%">
                <stop offset="0%" stopColor="#9E8E7E" />
                <stop offset="100%" stopColor="#6D5D4D" />
              </radialGradient>
            </defs>
            {/* 外枠ウッドレール */}
            <rect x="5" y="5" width="310" height="170" rx="85" ry="85" fill={`url(#rail-${activeSystem})`} />
            {/* ウッドレールハイライト */}
            <rect x="5" y="5" width="310" height="85" rx="85" ry="85" fill="rgba(255,255,255,0.06)" />
            {/* クッションパッド */}
            <rect x="16" y="16" width="288" height="148" rx="74" ry="74" fill={`url(#cushion-${activeSystem})`} />
            {/* フェルトベース（テーマのtableBg色） */}
            <rect x="28" y="28" width="264" height="124" rx="62" ry="62" fill={tableConfig.tableBg} />
            {/* フェルト面（テーマカラーオーバーレイ） */}
            <rect x="28" y="28" width="264" height="124" rx="62" ry="62" fill={`url(#felt-${activeSystem})`} />
            {/* フェルトハイライト */}
            <rect x="28" y="28" width="264" height="124" rx="62" ry="62" fill={`url(#felt-hi-${activeSystem})`} />
            {/* フェルトエッジトリム */}
            <rect x="28" y="28" width="264" height="124" rx="62" ry="62" fill="none" stroke={feltColor} strokeWidth="1" strokeOpacity="0.2" />
            {/* ベッティングライン */}
            <rect x="52" y="46" width="216" height="88" rx="44" ry="44" fill="none" stroke={feltColor} strokeWidth="0.7" strokeOpacity="0.15" strokeDasharray="5 3" />
            {/* カップホルダー（10個） */}
            {[
              [32, 90], [56, 28], [100, 12], [160, 8], [220, 12],
              [264, 28], [288, 90], [264, 148], [220, 164], [160, 168],
              [100, 164], [56, 148],
            ].map(([cx, cy], i) => (
              <circle key={i} cx={cx} cy={cy} r="5" fill={`url(#cup-${activeSystem})`} stroke="#3E2723" strokeWidth="0.5" opacity="0.5" />
            ))}
            {/* 中央テキスト */}
            <text x="160" y="82" textAnchor="middle" fill={feltColor} fontSize="9" fontWeight="900" opacity="0.5">
              {tableConfig.name}
            </text>
            <text x="160" y="96" textAnchor="middle" fill={feltColor} fontSize="6.5" fontWeight="700" opacity="0.4">
              {counts.active + counts.break}/9 着席
            </text>
            {/* コミュニティカード5枚 */}
            {[0, 1, 2, 3, 4].map((ci) => (
              <rect key={ci} x={137 + ci * 10 - 20} y="103" width="8" height="12" rx="1.5" fill="none" stroke={feltColor} strokeWidth="0.5" opacity="0.2" />
            ))}
          </svg>

          {/* 周囲の9つの席ボタン */}
          {tableConfig.coords.map((c, index) => {
            const seatNo = index + 1;
            const status = seats[seatNo];
            const ss = tableConfig.seatStyle;
            
            let bgCol = ss.emptyBg;
            let borderCol = ss.emptyBorder;
            let textCol = ss.emptyTextColor;
            let statusLabel = "";
            let seatShadow = ss.emptyShadow;

            if (status === "active") {
              bgCol = tableConfig.tableBorderColor;
              borderCol = tableConfig.tableBorderColor;
              textCol = "#ffffff";
              statusLabel = ss.activeDot;
              seatShadow = `0 0 12px ${tableConfig.tableBorderColor}55, 0 2px 8px rgba(0,0,0,0.15)`;
            } else if (status === "break") {
              bgCol = "#fffbeb";
              borderCol = "#f59e0b";
              textCol = "#d97706";
              statusLabel = ss.breakDot;
              seatShadow = "0 0 8px rgba(245,158,11,0.25), 0 2px 6px rgba(0,0,0,0.1)";
            }

            return (
              <button
                key={seatNo}
                onClick={() => handleSeatClick(seatNo)}
                className="absolute flex flex-col items-center justify-center transition-all hover:scale-115 active:scale-95"
                style={{
                  transform: `translate(${c.x}px, ${c.y}px)`,
                  width: ss.width,
                  height: ss.height,
                  background: bgCol,
                  borderColor: borderCol,
                  borderWidth: ss.borderWidth,
                  borderStyle: "solid",
                  color: textCol,
                  borderRadius: ss.borderRadius,
                  boxShadow: seatShadow,
                  fontSize: ss.fontSize,
                  fontWeight: ss.fontWeight as any,
                  zIndex: 20,
                }}
              >
                <span className="leading-none">{seatNo}</span>
                {statusLabel && <span className="leading-none mt-0.5" style={{ fontSize: "7px" }}>{statusLabel}</span>}
              </button>
            );
          })}

          {/* ディーラーボタン (D) */}
          <div
            className="absolute w-5 h-5 font-black text-[9px] flex items-center justify-center"
            style={{
              transform: `translate(0px, -${Math.max(tableConfig.h / 2 + 15, 60)}px)`,
              background: "linear-gradient(145deg, #FFD700, #E5A800)",
              borderRadius: "9999px",
              color: "#1a1a2e",
              boxShadow: "0 1px 4px rgba(255,165,0,0.4)",
              zIndex: 20,
            }}
          >
            D
          </div>
        </div>

        <p className="text-center text-[8px] leading-normal text-slate-400">
          ※席タップで [空席] ⇄ [稼働中] ⇄ [休憩中] に切り替えられます。
        </p>
      </div>
    );
  };

  // ─── 8. 【ホーム画面】 ───
  const renderHomeView = () => {
    if (activeSystem === "line" || activeSystem === "chargespot") {
      const c = activeSystem === "line" ? { bg: "#06c755", light: "#ecfdf5" } : { bg: "#00D0C6", light: "#f0fdfa" };
      return (
        <div className="space-y-3 font-sans">
          <div className="flex gap-2 items-start">
            <button
              type="button"
              onClick={openProfileImageEditor}
              className="w-8 h-8 rounded-full flex items-center justify-center text-white text-[12px] font-bold transition-transform hover:scale-105 active:scale-95"
              style={{ background: c.bg }}
              aria-label="プロフィール画像を変更"
              title="プロフィール画像を変更"
            >
              PB
            </button>
            <div>
              <span className="text-[8px] text-slate-400 font-bold block">POKER BANANA</span>
              <div className="bg-white p-3 rounded-lg rounded-tl-none border border-slate-100 text-[11px] leading-relaxed shadow-xs">
                <strong style={{ color: c.bg }}>taro_poker</strong>さん、おかえりなさい！<br/>今すぐ稼働を開始できます 🎯
              </div>
            </div>
          </div>
          <div className="p-3 border rounded-lg shadow-xs" style={{ background: c.light, borderColor: c.bg + '30' }}>
            <div className="flex justify-between items-center">
              <span className="text-[9px] font-bold" style={{ color: c.bg }}>ポイント残高</span>
              <span className="text-[20px] font-black" style={{ color: c.bg }}>4,517<span className="text-[9px] font-normal text-slate-400"> pt</span></span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="p-3 bg-white border border-slate-100 rounded-lg text-center">
              <span className="text-[8px] text-slate-400 block">ポーカールーム</span>
              <span className="text-[18px] font-black text-slate-700">2</span>
            </div>
            <div className="p-3 bg-white border border-slate-100 rounded-lg text-center">
              <span className="text-[8px] text-slate-400 block">最終稼働</span>
              <span className="text-[12px] font-bold text-slate-700">06/16 02:56</span>
            </div>
          </div>
          <button className="w-full py-2.5 text-[11px] font-bold text-white rounded-lg" style={{ background: c.bg }}>稼働を開始する ➜</button>
        </div>
      );
    }
    if (activeSystem === "x" || activeSystem === "ubereats") {
      return (
        <div className="space-y-5 font-sans">
          <h2 className="text-[24px] font-black" style={{ color: style.text }}>taro_poker</h2>
          <div className="flex gap-6 text-[12px]" style={{ color: style.textMuted }}>
            <span><strong className="font-black" style={{ color: style.text }}>4,517</strong> pt</span>
            <span><strong className="font-black" style={{ color: style.text }}>2</strong> ルーム</span>
          </div>
          <div className="border-t" style={{ borderColor: style.border }} />
          <div className="p-4 border" style={{ borderColor: style.border, borderRadius: '4px' }}>
            <span className="text-[10px] font-bold" style={{ color: style.textMuted }}>稼働可能</span>
            <p className="text-[12px] font-bold mt-1" style={{ color: style.text }}>承認済みポーカールームでセッションを開始</p>
            <button className="mt-3 px-5 py-2 text-[11px] font-black text-white rounded-full" style={{ background: activeSystem === "x" ? "#1DA1F2" : "#06C167" }}>稼働開始</button>
          </div>
          {["稼働履歴", "ポイント交換", "プロフィール"].map((l, i) => (
            <div key={i} className="flex justify-between py-2.5 text-[12px] font-bold border-b" style={{ borderColor: style.border, color: style.text }}>
              <span>{l}</span><span style={{ color: style.textMuted }}>›</span>
            </div>
          ))}
        </div>
      );
    }
    if (activeSystem === "instagram" || activeSystem === "tiktok" || activeSystem === "tinder") {
      const g = activeSystem === "instagram" ? "linear-gradient(135deg, #f9ce34, #ee2a7b, #6228d7)"
        : activeSystem === "tiktok" ? "linear-gradient(135deg, #25f4ee, #fe2c55)" : "linear-gradient(135deg, #fd267a, #ff6036)";
      return (
        <div className="space-y-4 font-sans">
          <div className="p-5 rounded-lg text-white text-center" style={{ background: g }}>
            <span className="text-[10px] font-bold opacity-80 block">おかえりなさい</span>
            <h2 className="text-[22px] font-black mt-1">taro_poker</h2>
            <div className="flex justify-center gap-6 mt-3 text-[11px]">
              <div><span className="text-[20px] font-black block">4,517</span>ポイント</div>
              <div><span className="text-[20px] font-black block">2</span>ルーム</div>
            </div>
          </div>
          <button className="w-full py-3 text-[12px] font-black text-white rounded-lg" style={{ background: palette.primary }}>🎯 稼働を開始する</button>
          <div className="space-y-2">
            {["稼働履歴", "ポイント交換", "プロフィール"].map((l, i) => (
              <div key={i} className="p-3 bg-white border border-slate-100 rounded-lg flex justify-between items-center text-[11px] font-bold text-slate-700">
                <span>{l}</span><span className="text-slate-400">→</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (activeSystem === "discord") {
      return (
        <div className="space-y-3 font-sans">
          <div className="p-4 rounded-lg" style={{ background: '#36393f' }}>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={openProfileImageEditor}
                className="w-8 h-8 rounded-full bg-[#5865F2] flex items-center justify-center text-white text-[11px] font-bold transition-transform hover:scale-105 active:scale-95"
                aria-label="プロフィール画像を変更"
                title="プロフィール画像を変更"
              >
                T
              </button>
              <div><span className="text-[13px] font-bold text-white">taro_poker</span><span className="text-[9px] text-[#b9bbbe] block">#0001 · オンライン</span></div>
            </div>
          </div>
          <div className="p-3 rounded-lg border border-[#5865F2]/30" style={{ background: '#2f3136' }}>
            <span className="text-[9px] font-bold text-[#8e9297]"># ステータス</span>
            <div className="flex justify-between mt-2"><span className="text-[11px] text-[#dcddde]">ポイント</span><span className="text-[14px] font-black text-[#5865F2]">4,517 pt</span></div>
            <div className="flex justify-between mt-1"><span className="text-[11px] text-[#dcddde]">ポーカールーム</span><span className="text-[14px] font-black text-[#dcddde]">2</span></div>
          </div>
          <button className="w-full py-2.5 text-[11px] font-bold text-white rounded" style={{ background: '#5865F2' }}>⚔ 稼働を開始する</button>
          {["# 稼働履歴", "# ポイント交換", "# プロフィール"].map((l, i) => (
            <div key={i} className="py-1.5 px-2 rounded text-[11px] text-[#8e9297]">{l}</div>
          ))}
        </div>
      );
    }
    if (activeSystem === "youtube" || activeSystem === "smartnews") {
      const c = activeSystem === "youtube" ? { primary: "#FF0000" } : { primary: "#009beb" };
      return (
        <div className="space-y-3 font-sans">
          <div className="flex justify-between items-baseline"><h2 className="text-[20px] font-black text-slate-800">ホーム</h2><span className="text-[9px] font-bold text-slate-400">taro_poker</span></div>
          <div className="p-4 bg-white border border-slate-100 rounded" style={{ borderLeft: `3px solid ${c.primary}` }}>
            <span className="text-[8px] font-bold text-white px-1.5 py-0.5 rounded" style={{ background: c.primary }}>LIVE</span>
            <h3 className="text-[13px] font-black text-slate-800 mt-2">稼働開始できます</h3>
            <button className="mt-2 px-4 py-1.5 text-[10px] font-bold text-white rounded" style={{ background: c.primary }}>開始する</button>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[{ l: "ポイント", v: "4,517" }, { l: "ポーカールーム", v: "2" }, { l: "最終稼働", v: "06/16" }].map((s, i) => (
              <div key={i} className="p-2 bg-white border border-slate-100 rounded"><span className="text-[7px] text-slate-400 block">{s.l}</span><span className="text-[16px] font-black text-slate-800">{s.v}</span></div>
            ))}
          </div>
        </div>
      );
    }
    if (activeSystem === "mercari" || activeSystem === "healthcare") {
      const c = activeSystem === "mercari" ? "#ff0211" : "#ef4444";
      return (
        <div className="space-y-3 font-sans">
          <div className="p-4 bg-white rounded-lg border border-slate-100 shadow-sm">
            <span className="text-[9px] text-slate-400 font-bold block">ようこそ</span>
            <span className="text-[18px] font-black text-slate-800 block mt-0.5">taro_poker さん</span>
          </div>
          <div className="bg-white rounded-lg border border-slate-100 shadow-sm divide-y divide-slate-50">
            {[{ l: "ポイント残高", v: "4,517 pt", color: c }, { l: "ポーカールーム数", v: "2 ルーム", color: "#334155" }, { l: "最終稼働日", v: "06/16 02:56", color: "#334155" }].map((r, i) => (
              <div key={i} className="px-4 py-3 flex justify-between items-center"><span className="text-[11px] text-slate-500">{r.l}</span><span className="text-[13px] font-bold" style={{ color: r.color }}>{r.v}</span></div>
            ))}
          </div>
          <button className="w-full py-3 text-[11px] font-bold text-white rounded-full shadow-sm" style={{ background: c }}>稼働を開始する</button>
          <div className="bg-white rounded-lg border border-slate-100 shadow-sm divide-y divide-slate-50">
            {["稼働履歴", "ポイント交換", "プロフィール"].map((l, i) => (
              <div key={i} className="px-4 py-3 flex justify-between items-center text-[11px]"><span className="font-bold text-slate-700">{l}</span><span className="text-slate-400">＞</span></div>
            ))}
          </div>
        </div>
      );
    }
    if (activeSystem === "notion" || activeSystem === "transit") {
      return (
        <div className="space-y-4 font-sans">
          <h2 className="text-[24px] font-normal tracking-tight" style={{ color: style.text }}>👋 ホーム</h2>
          <p className="text-[12px]" style={{ color: style.textMuted }}>taro_pokerさん、おかえりなさい</p>
          <div className="border-t" style={{ borderColor: style.border }} />
          <div className="max-w-full overflow-hidden">
            <table className="min-w-full text-[11px]" style={{ color: style.text }}>
              <tbody>
                {[["ポイント残高", "4,517 pt"], ["ポーカールーム", "2"], ["最終稼働日", "06/16 02:56"]].map(([k, v], i) => (
                  <tr key={i} className="border-b" style={{ borderColor: style.border }}><td className="py-2.5 font-normal" style={{ color: style.textMuted }}>{k}</td><td className="whitespace-nowrap py-2.5 text-right font-bold">{v}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="px-4 py-2 text-[11px] font-medium border" style={{ borderColor: style.border, color: style.text, borderRadius: '3px' }}>→ 稼働を開始する</button>
        </div>
      );
    }
    return (
      <div className={`space-y-4 ${tableConfig.font}`}>
        <div><span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: palette.primary }}>HOME</span><h2 className="text-[28px] font-black tracking-tight mt-1" style={{ color: style.text }}>Hello,</h2><p className="text-[12px] mt-0.5" style={{ color: style.textMuted }}>taro_pokerさん、お帰りなさい</p></div>
        <div className="p-4 border" style={{ background: style.cardBg, borderColor: style.border, borderRadius: style.cardRadius }}><span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: palette.primary }}>NEXT ACTION</span><h3 className="text-[14px] font-black mt-1" style={{ color: style.text }}>稼働開始できます</h3><p className="text-[10px] mt-1" style={{ color: style.textMuted }}>承認済みのポーカールームを選んでセッションを開始してください。</p><button className="mt-3 px-4 py-2 text-[10px] font-bold text-white" style={{ background: palette.primary, borderRadius: style.buttonRadius || '6px' }}>稼働を開始する</button></div>
        <div className="grid grid-cols-3 gap-2">{[{ label: "ポイント残高", value: "4,517", unit: "pt" }, { label: "ポーカールーム", value: "2", unit: "ルーム" }, { label: "最終稼働日", value: "06/16", unit: "02:56" }].map((s, i) => (<div key={i} className="p-3 border" style={{ background: style.cardBg, borderColor: style.border, borderRadius: style.cardRadius }}><span className="text-[8px] font-bold" style={{ color: palette.primary }}>{s.label}</span><div className="text-[18px] font-black mt-1" style={{ color: style.text }}>{s.value}<span className="text-[9px] font-normal" style={{ color: style.textMuted }}>{s.unit}</span></div></div>))}</div>
        <div><span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: palette.primary }}>QUICK LINKS</span><div className="mt-2 divide-y" style={{ borderColor: style.border }}>{["稼働履歴", "ポイント交換", "プロフィール"].map((link, i) => (<div key={i} className="flex justify-between items-center py-3 text-[11px] font-bold" style={{ borderColor: style.border, color: style.text }}><span>{link}</span><span style={{ color: palette.primary }}>→</span></div>))}</div></div>
      </div>
    );
  };

  // ─── 9. 【ポイント画面】 ───
  const renderPointsView = () => {
    if (activeSystem === "line" || activeSystem === "chargespot") {
      const c = activeSystem === "line" ? { bg: "#06c755", light: "#ecfdf5" } : { bg: "#00D0C6", light: "#f0fdfa" };
      return (<div className="space-y-3 font-sans"><div className="p-4 rounded-lg text-center" style={{ background: c.light }}><span className="text-[9px] font-bold" style={{ color: c.bg }}>ポイント残高</span><div className="text-[36px] font-black mt-1" style={{ color: c.bg }}>4,517</div><span className="text-[10px] text-slate-400">pt (承認済)</span></div><div className="flex gap-2"><div className="flex-1 p-3 bg-white border border-slate-100 rounded-lg text-center"><span className="text-[8px] text-slate-400 block">通常</span><span className="text-[16px] font-black text-slate-700">4,517</span></div><div className="flex-1 p-3 bg-white border-2 rounded-lg text-center" style={{ borderColor: '#8B5CF6' + '40' }}><span className="text-[8px] text-[#8B5CF6] block">プロモ</span><span className="text-[16px] font-black text-slate-700">4,000</span></div></div><button className="w-full py-2.5 text-[11px] font-bold text-white rounded-lg" style={{ background: c.bg }}>交換する</button></div>);
    }
    if (activeSystem === "x" || activeSystem === "ubereats") {
      return (<div className="space-y-5 font-sans"><div className="flex justify-between items-baseline"><h2 className="text-[22px] font-black" style={{ color: style.text }}>Points</h2><button className="px-4 py-1.5 text-[10px] font-black text-white rounded-full" style={{ background: activeSystem === "x" ? "#1DA1F2" : "#06C167" }}>Exchange</button></div><div className="text-[40px] font-black tracking-tight" style={{ color: style.text }}>4,517<span className="text-[14px] font-normal" style={{ color: style.textMuted }}> pt</span></div><div className="flex gap-4 text-[11px]" style={{ color: style.textMuted }}><span>通常 <strong className="font-black" style={{ color: style.text }}>4,517</strong></span><span>プロモ <strong className="font-black" style={{ color: '#8B5CF6' }}>4,000</strong></span></div><div className="border-t" style={{ borderColor: style.border }} /></div>);
    }
    if (activeSystem === "instagram" || activeSystem === "tiktok" || activeSystem === "tinder") {
      const g = activeSystem === "instagram" ? "linear-gradient(135deg, #f9ce34, #ee2a7b, #6228d7)" : activeSystem === "tiktok" ? "linear-gradient(135deg, #25f4ee, #fe2c55)" : "linear-gradient(135deg, #fd267a, #ff6036)";
      return (<div className="space-y-4 font-sans"><div className="p-5 rounded-lg text-white text-center" style={{ background: g }}><span className="text-[10px] font-bold opacity-80">TOTAL BALANCE</span><div className="text-[38px] font-black mt-1">4,517<span className="text-[12px] font-normal opacity-70"> pt</span></div></div><div className="grid grid-cols-2 gap-2"><div className="p-3 bg-white border border-slate-100 rounded-lg"><span className="text-[8px] font-bold px-1.5 py-0.5 rounded text-white" style={{ background: palette.primary }}>通常</span><div className="text-[18px] font-black text-slate-800 mt-1.5">4,517</div></div><div className="p-3 bg-white border-2 rounded-lg" style={{ borderColor: '#8B5CF6' + '40' }}><span className="text-[8px] font-bold px-1.5 py-0.5 rounded text-white bg-[#8B5CF6]">プロモ</span><div className="text-[18px] font-black text-slate-800 mt-1.5">4,000</div></div></div><button className="w-full py-3 text-[12px] font-black text-white rounded-lg" style={{ background: palette.primary }}>交換する</button></div>);
    }
    if (activeSystem === "discord") {
      return (<div className="space-y-3 font-sans"><div className="p-4 rounded-lg" style={{ background: '#36393f' }}><span className="text-[9px] font-bold text-[#8e9297]"># ポイント</span><div className="text-[32px] font-black text-white mt-2">4,517 <span className="text-[11px] text-[#8e9297]">pt</span></div></div><div className="grid grid-cols-2 gap-2"><div className="p-3 rounded" style={{ background: '#2f3136' }}><span className="text-[8px] text-[#8e9297]">通常</span><div className="text-[16px] font-black text-[#5865F2] mt-1">4,517</div></div><div className="p-3 rounded" style={{ background: '#2f3136' }}><span className="text-[8px] text-[#8e9297]">プロモ</span><div className="text-[16px] font-black text-[#b8a0ff] mt-1">4,000</div></div></div><button className="w-full py-2.5 text-[11px] font-bold text-white rounded" style={{ background: '#5865F2' }}>交換する</button></div>);
    }
    if (activeSystem === "mercari" || activeSystem === "healthcare") {
      const c = activeSystem === "mercari" ? "#ff0211" : "#ef4444";
      return (<div className="space-y-3 font-sans"><div className="p-4 bg-white rounded-lg border border-slate-100 shadow-sm"><span className="text-[9px] text-slate-400 font-bold block">ポイント残高</span><div className="flex justify-between items-baseline mt-1"><span className="text-[30px] font-black" style={{ color: c }}>4,517<span className="text-[11px] font-normal text-slate-400"> pt</span></span><button className="px-4 py-1.5 text-[10px] font-bold text-white rounded-full" style={{ background: c }}>交換</button></div></div><div className="bg-white rounded-lg border border-slate-100 shadow-sm divide-y divide-slate-50"><div className="px-4 py-3 flex justify-between"><span className="text-[11px] text-slate-500">通常</span><span className="text-[13px] font-bold text-slate-800">4,517 pt</span></div><div className="px-4 py-3 flex justify-between"><span className="text-[11px] text-slate-500">プロモ残高</span><span className="text-[13px] font-bold text-[#8B5CF6]">4,000 pt</span></div></div></div>);
    }
    if (activeSystem === "notion" || activeSystem === "transit") {
      return (<div className="space-y-4 font-sans"><h2 className="text-[22px] font-normal" style={{ color: style.text }}>💰 ポイント</h2><div className="border p-4" style={{ borderColor: style.border, borderRadius: '3px' }}><span className="text-[10px]" style={{ color: style.textMuted }}>合計残高</span><div className="text-[28px] font-bold mt-1" style={{ color: style.text }}>4,517 pt</div></div><div className="max-w-full overflow-hidden"><table className="min-w-full text-[11px]" style={{ color: style.text }}><tbody>{[["通常（承認済）", "4,517 pt"], ["プロモ残高", "4,000 pt"], ["進行中プロモ", "3 件"]].map(([k, v], i) => (<tr key={i} className="border-b" style={{ borderColor: style.border }}><td className="py-2 font-normal" style={{ color: style.textMuted }}>{k}</td><td className="whitespace-nowrap py-2 text-right font-bold">{v}</td></tr>))}</tbody></table></div><button className="px-4 py-2 text-[11px] border font-medium" style={{ borderColor: style.border, color: style.text, borderRadius: '3px' }}>→ 交換する</button></div>);
    }
    return (<div className={`space-y-4 ${tableConfig.font}`}><div><span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: palette.primary }}>POINTS</span><h2 className="text-[28px] font-black tracking-tight mt-1" style={{ color: style.text }}>Points.</h2></div><button className="px-4 py-2 text-[10px] font-bold text-white" style={{ background: palette.primary, borderRadius: style.buttonRadius || '6px' }}>EXCHANGE</button><div className="p-4 border" style={{ background: style.cardBg, borderColor: style.border, borderRadius: style.cardRadius }}><span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: palette.primary }}>TOTAL BALANCE</span><div className="text-[32px] font-black mt-2" style={{ color: style.text }}>4,517 <span className="text-[12px] font-normal" style={{ color: style.textMuted }}>pt</span></div></div><div className="grid grid-cols-2 gap-3"><div className="p-3 border" style={{ background: style.cardBg, borderColor: style.border, borderRadius: style.cardRadius }}><span className="text-[8px] font-bold px-2 py-0.5 rounded text-white" style={{ background: palette.primary }}>通常</span><div className="text-[20px] font-black mt-2" style={{ color: style.text }}>4,517<span className="text-[9px] font-normal" style={{ color: style.textMuted }}> pt</span></div></div><div className="p-3 border-2" style={{ background: style.cardBg, borderColor: palette.primary + '40', borderRadius: style.cardRadius }}><span className="text-[8px] font-bold px-2 py-0.5 rounded text-white bg-[#8B5CF6]">プロモ</span><div className="text-[20px] font-black mt-2" style={{ color: style.text }}>4,000<span className="text-[9px] font-normal" style={{ color: style.textMuted }}> pt</span></div></div></div></div>);
  };

  // ─── 10. 【セッション画面】 ───
  const renderSessionView = () => {
    if (activeSystem === "line" || activeSystem === "chargespot") {
      const c = activeSystem === "line" ? "#06c755" : "#00D0C6";
      return (<div className="space-y-3 font-sans"><div className="p-4 rounded-lg border text-center" style={{ background: '#fff', borderColor: c + '30' }}><div className="flex justify-between mb-3"><span className="text-[9px] font-bold px-2 py-0.5 rounded text-white" style={{ background: c }}>稼働中</span><span className="text-[12px] font-black text-slate-700">Seat #6</span></div><div className="text-[44px] font-black" style={{ color: c }}>02:15:07</div><p className="text-[9px] text-slate-400 mt-1">休憩合計 15分</p><p className="text-[10px] font-bold text-slate-600 mt-2">Metro Card Club / Table 2 / 1/2 NL</p></div><button className="w-full py-2.5 text-[11px] font-bold bg-white border border-slate-200 rounded-lg text-slate-700">休憩にする</button><button className="w-full py-2.5 text-[11px] font-bold border rounded-lg" style={{ color: c, borderColor: c }}>稼働を終了する</button></div>);
    }
    if (activeSystem === "x" || activeSystem === "ubereats") {
      return (<div className="space-y-4 font-sans"><span className="text-[10px] font-bold" style={{ color: style.textMuted }}>ACTIVE · Seat #6</span><div className="text-center py-6"><div className="text-[48px] font-black tracking-tighter" style={{ color: style.text }}>02:15:07</div><p className="text-[10px] mt-1" style={{ color: style.textMuted }}>Metro Card Club / Table 2 / 1/2 NL</p></div><div className="border-t" style={{ borderColor: style.border }} /><button className="w-full py-2.5 text-[11px] font-bold border rounded-full" style={{ borderColor: style.border, color: style.text }}>休憩にする</button><button className="w-full py-2.5 text-[11px] font-bold text-center" style={{ color: palette.primary }}>稼働を終了する</button></div>);
    }
    if (activeSystem === "instagram" || activeSystem === "tiktok" || activeSystem === "tinder") {
      const g = activeSystem === "instagram" ? "linear-gradient(135deg, #f9ce34, #ee2a7b, #6228d7)" : activeSystem === "tiktok" ? "linear-gradient(135deg, #010101, #25f4ee)" : "linear-gradient(135deg, #fd267a, #ff6036)";
      return (<div className="space-y-4 font-sans"><div className="p-6 rounded-lg text-white text-center" style={{ background: g }}><span className="text-[10px] font-bold opacity-80">PLAYING NOW</span><div className="text-[48px] font-black mt-2">02:15:07</div><p className="text-[9px] opacity-70 mt-1">Seat #6 · 休憩 15分</p></div><p className="text-center text-[11px] font-bold text-slate-700">Metro Card Club / Table 2 / 1/2 NL</p><button className="w-full py-3 text-[12px] font-black text-white rounded-lg" style={{ background: palette.primary }}>休憩にする</button><button className="w-full py-2.5 text-[11px] font-bold border rounded-lg" style={{ color: palette.primary, borderColor: palette.primary }}>稼働を終了する</button></div>);
    }
    if (activeSystem === "discord") {
      return (<div className="space-y-3 font-sans"><div className="p-5 rounded-lg text-center" style={{ background: '#36393f' }}><div className="flex justify-between items-center mb-3"><span className="text-[9px] px-2 py-0.5 rounded text-white bg-[#57F287]">ACTIVE</span><span className="text-[12px] font-black text-white">#6</span></div><div className="text-[42px] font-black text-white">02:15:07</div><p className="text-[9px] text-[#8e9297] mt-1">休憩合計 15分</p><p className="text-[10px] font-bold text-[#dcddde] mt-3">Metro / Table 2 / 1/2 NL</p></div><button className="w-full py-2 text-[11px] font-bold text-white rounded" style={{ background: '#4f545c' }}>休憩にする</button><button className="w-full py-2 text-[11px] font-bold rounded" style={{ background: '#ed4245', color: '#fff' }}>稼働を終了する</button></div>);
    }
    if (activeSystem === "mercari" || activeSystem === "healthcare") {
      const c = activeSystem === "mercari" ? "#ff0211" : "#ef4444";
      return (<div className="space-y-3 font-sans"><div className="bg-white rounded-lg border border-slate-100 shadow-sm p-4"><div className="flex justify-between items-center mb-4"><span className="text-[9px] font-bold px-2 py-0.5 rounded text-white" style={{ background: c }}>稼働中</span><span className="text-[14px] font-black text-slate-700">Seat #6</span></div><div className="text-center"><div className="text-[40px] font-black text-slate-800">02:15:07</div><p className="text-[9px] text-slate-400 mt-1">休憩合計 15分</p></div><div className="text-center mt-3 pt-3 border-t border-slate-50"><p className="text-[10px] font-bold text-slate-600">Metro Card Club / Table 2</p><p className="text-[8px] text-slate-400">1/2 NL · 開始 06/16 15:05</p></div></div><button className="w-full py-2.5 text-[10px] font-bold bg-white border border-slate-200 rounded-lg text-slate-700">休憩にする</button><button className="w-full py-2.5 text-[10px] font-bold border rounded-full" style={{ color: c, borderColor: c }}>稼働を終了する</button></div>);
    }
    return (<div className={`space-y-4 ${tableConfig.font}`}><div className="p-5 border" style={{ background: style.cardBg, borderColor: style.border, borderRadius: style.cardRadius }}><div className="flex justify-between items-start"><div><span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: palette.primary }}>STATUS</span><div className="mt-1"><span className="text-[9px] font-bold px-2.5 py-1 rounded text-white" style={{ background: palette.primary }}>ACTIVE</span></div></div><div className="text-right"><span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: palette.primary }}>SEAT</span><div className="text-[24px] font-black mt-1" style={{ color: style.text }}>#6</div></div></div><div className="text-center mt-6"><span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: palette.primary }}>PLAY TIME</span><div className="text-[42px] font-black tracking-tight mt-1" style={{ color: style.text }}>02:15:07</div><p className="text-[10px] mt-1" style={{ color: palette.primary }}>休憩合計 15分</p></div><div className="text-center mt-4"><p className="text-[11px] font-bold" style={{ color: style.text }}>Metro Card Club ／ Table 2 ／ 1/2 NL</p></div></div><button className="w-full py-3 text-[11px] font-bold" style={{ background: style.cardBg, color: style.text, borderRadius: style.buttonRadius || '6px', border: `1px solid ${style.border}` }}>休憩にする</button><button className="w-full py-3 text-[11px] font-bold border" style={{ color: palette.primary, borderColor: palette.primary, borderRadius: style.buttonRadius || '6px' }}>稼働を終了する</button></div>);
  };

  // ─── 11. 【ログイン画面】 ───
  const renderLoginView = () => {
    if (activeSystem === "line" || activeSystem === "chargespot") {
      const c = activeSystem === "line" ? "#06c755" : "#00D0C6";
      return (<div className="space-y-4 font-sans flex flex-col items-center pt-10"><div className="w-16 h-16 rounded-full flex items-center justify-center text-white text-[24px] font-black" style={{ background: c }}>PB</div><h2 className="text-[16px] font-black text-slate-700">POKER BANANA</h2><div className="w-full space-y-3 mt-4"><input className="w-full py-2.5 px-3 border border-slate-200 rounded-lg text-[12px] bg-slate-50" placeholder="メールアドレス" readOnly /><input className="w-full py-2.5 px-3 border border-slate-200 rounded-lg text-[12px] bg-slate-50" placeholder="パスワード" type="password" readOnly /></div><button className="w-full py-3 text-[12px] font-bold text-white rounded-lg mt-2" style={{ background: c }}>ログイン</button><p className="text-[9px] text-slate-400 text-center">アカウント未作成の方は店舗スタッフへ</p></div>);
    }
    if (activeSystem === "x" || activeSystem === "ubereats") {
      return (<div className="space-y-5 font-sans pt-8"><h2 className="text-[28px] font-black" style={{ color: style.text }}>{activeSystem === "x" ? "𝕏にログイン" : "ログイン"}</h2><div className="space-y-4 mt-4"><div className="py-3 px-4 border rounded-full text-[12px]" style={{ borderColor: style.border, color: style.textMuted }}>email@example.com</div><div className="py-3 px-4 border rounded-full text-[12px]" style={{ borderColor: style.border, color: style.textMuted }}>••••••••</div></div><button className="w-full py-3 text-[12px] font-black text-white rounded-full" style={{ background: activeSystem === "x" ? "#1DA1F2" : "#06C167" }}>ログイン</button></div>);
    }
    if (activeSystem === "instagram" || activeSystem === "tiktok" || activeSystem === "tinder") {
      const g = activeSystem === "instagram" ? "linear-gradient(135deg, #f9ce34, #ee2a7b, #6228d7)" : activeSystem === "tiktok" ? "linear-gradient(135deg, #25f4ee, #fe2c55)" : "linear-gradient(135deg, #fd267a, #ff6036)";
      return (<div className="space-y-5 font-sans flex flex-col items-center pt-12"><h2 className="text-[28px] font-black text-center text-slate-800">POKER BANANA</h2><div className="w-full space-y-3 mt-6"><input className="w-full py-3 px-4 border border-slate-200 rounded-lg text-[12px] bg-slate-50" placeholder="メールアドレス" readOnly /><input className="w-full py-3 px-4 border border-slate-200 rounded-lg text-[12px] bg-slate-50" placeholder="パスワード" type="password" readOnly /></div><button className="w-full py-3.5 text-[13px] font-black text-white rounded-lg" style={{ background: g }}>ログイン</button></div>);
    }
    if (activeSystem === "discord") {
      return (<div className="space-y-4 font-sans pt-6"><div className="text-center"><h2 className="text-[20px] font-black text-[#dcddde]">おかえりなさい！</h2><p className="text-[11px] text-[#8e9297] mt-1">会えてうれしいです！</p></div><div className="space-y-3 mt-4"><div><span className="text-[10px] font-bold text-[#8e9297] block mb-1">メールアドレス</span><div className="py-2.5 px-3 rounded text-[12px] text-[#dcddde]" style={{ background: '#1e2124' }}>email@example.com</div></div><div><span className="text-[10px] font-bold text-[#8e9297] block mb-1">パスワード</span><div className="py-2.5 px-3 rounded text-[12px] text-[#dcddde]" style={{ background: '#1e2124' }}>••••••••</div></div></div><button className="w-full py-2.5 text-[12px] font-bold text-white rounded" style={{ background: '#5865F2' }}>ログイン</button></div>);
    }
    if (activeSystem === "mercari" || activeSystem === "healthcare") {
      const c = activeSystem === "mercari" ? "#ff0211" : "#ef4444";
      return (<div className="space-y-4 font-sans pt-8"><h2 className="text-[22px] font-black text-slate-800">ログイン</h2><p className="text-[10px] text-slate-400">メールアドレスとパスワードでログイン</p><div className="space-y-3 mt-4"><div><span className="text-[9px] text-slate-500 block mb-1">メールアドレス</span><div className="py-2.5 border-b border-slate-200 text-[12px] text-slate-400">email@example.com</div></div><div><span className="text-[9px] text-slate-500 block mb-1">パスワード</span><div className="py-2.5 border-b border-slate-200 text-[12px] text-slate-400">••••••••</div></div></div><button className="w-full py-3 text-[12px] font-bold text-white rounded-full mt-2" style={{ background: c }}>ログイン</button></div>);
    }
    return (<div className={`space-y-6 ${tableConfig.font}`}><div className="mt-8"><h2 className="text-[32px] font-black tracking-tight" style={{ color: style.text }}>LOG IN.</h2><p className="text-[11px] mt-2" style={{ color: style.textMuted }}>メールアドレスとパスワードでログイン。ロールはサーバー側で自動判別されます。</p></div><div className="space-y-5 mt-6"><span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: palette.primary }}>LOGIN</span><div><label className="text-[10px] font-bold block mb-1.5" style={{ color: style.text }}>メールアドレス</label><div className="py-2.5 border-b text-[12px]" style={{ borderColor: style.border, color: style.textMuted }}>email@example.com</div></div><div><label className="text-[10px] font-bold block mb-1.5" style={{ color: style.text }}>パスワード</label><div className="py-2.5 border-b text-[12px]" style={{ borderColor: style.border, color: style.textMuted }}>••••••••</div></div></div><button className="w-full py-3.5 text-[12px] font-bold text-white mt-6" style={{ background: palette.primary, borderRadius: style.buttonRadius || '6px' }}>ログイン</button></div>);
  };

  // ─── 12. 【その他メニュー画面】 ───
  const renderMoreView = () => {
    const ops = [{ name: "本人確認（KYC）", desc: "パスポート写真確認・承認" }, { name: "ポイント交換承認", desc: "交換リクエスト承認" }, { name: "テーブル移動履歴", desc: "移動履歴の検索・確認" }];
    const masters = [{ name: "プレイヤー管理", desc: "一覧・詳細" }, { name: "国・ルーム管理", desc: "親子構造管理" }, { name: "店舗アカウント管理", desc: "アカウント作成" }, { name: "管理者アカウント", desc: "追加・リセット" }];
    if (activeSystem === "line" || activeSystem === "chargespot") {
      const c = activeSystem === "line" ? "#06c755" : "#00D0C6";
      return (<div className="space-y-3 font-sans"><h2 className="text-[16px] font-black text-slate-800">その他</h2>{[{ t: "運用", items: ops }, { t: "マスタ", items: masters }].map((sec, si) => (<div key={si}><span className="text-[9px] font-bold px-2 py-0.5 rounded text-white" style={{ background: c }}>{sec.t}</span><div className="mt-2 bg-white border border-slate-100 rounded-lg overflow-hidden divide-y divide-slate-50">{sec.items.map((item, ii) => (<div key={ii} className="px-3 py-2.5 flex justify-between items-center"><div><span className="text-[11px] font-bold text-slate-700">{item.name}</span><span className="text-[8px] text-slate-400 block">{item.desc}</span></div><span className="text-slate-300">›</span></div>))}</div></div>))}</div>);
    }
    if (activeSystem === "x" || activeSystem === "ubereats") {
      return (<div className="space-y-4 font-sans"><h2 className="text-[20px] font-black" style={{ color: style.text }}>設定</h2>{[...ops, ...masters].map((item, i) => (<div key={i} className="flex justify-between py-2 border-b text-[12px]" style={{ borderColor: style.border }}><span className="font-bold" style={{ color: style.text }}>{item.name}</span><span style={{ color: style.textMuted }}>›</span></div>))}</div>);
    }
    if (activeSystem === "discord") {
      return (<div className="space-y-2 font-sans"><span className="text-[10px] font-bold text-[#8e9297] block px-2">サーバー設定</span>{[{ t: "運用", items: ops }, { t: "マスタ", items: masters }].map((sec, si) => (<div key={si}><span className="text-[8px] font-bold text-[#72767d] uppercase px-2 mt-2 block">{sec.t}</span>{sec.items.map((item, ii) => (<div key={ii} className="px-2 py-1.5 rounded text-[11px] text-[#dcddde]"># {item.name}</div>))}</div>))}</div>);
    }
    if (activeSystem === "mercari" || activeSystem === "healthcare") {
      return (<div className="space-y-3 font-sans"><h2 className="text-[18px] font-black text-slate-800">その他</h2><p className="text-[9px] text-slate-400">管理者機能の一覧</p>{[{ t: "運用", items: ops }, { t: "マスタ", items: masters }].map((sec, si) => (<div key={si} className="bg-white rounded-lg border border-slate-100 shadow-sm"><div className="px-4 py-2 border-b border-slate-50"><span className="text-[9px] text-slate-400 font-bold">{sec.t}</span></div><div className="divide-y divide-slate-50">{sec.items.map((item, ii) => (<div key={ii} className="px-4 py-3 flex justify-between items-center"><div><span className="text-[11px] font-bold text-slate-700">{item.name}</span><span className="text-[8px] text-slate-400 block">{item.desc}</span></div><span className="text-slate-300">＞</span></div>))}</div></div>))}</div>);
    }
    return (<div className={`space-y-5 ${tableConfig.font}`}><div><h2 className="text-[22px] font-black" style={{ color: style.text }}>その他</h2><p className="text-[10px] mt-0.5" style={{ color: style.textMuted }}>管理者機能の一覧</p></div>{[{ t: "運用", items: ops }, { t: "マスタ", items: masters }].map((sec, si) => (<div key={si}><span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: style.textMuted }}>{sec.t}</span><div className="mt-2 space-y-0.5">{sec.items.map((item, ii) => (<div key={ii} className="py-3 border-b" style={{ borderColor: style.border }}><h4 className="text-[12px] font-black" style={{ color: style.text }}>{item.name}</h4><p className="text-[9px] mt-0.5" style={{ color: style.textMuted }}>{item.desc}</p></div>))}</div></div>))}</div>);
  };


  return (
    <div className="min-h-screen bg-[#f1f5f9] text-[#334155] flex flex-col lg:flex-row font-sans">
      {errorLog.length > 0 && (
        <div className="fixed top-0 left-0 right-0 z-[9999] bg-[#dc1e32] text-white p-4 text-[12px] font-mono overflow-y-auto max-h-[150px] border-b border-black">
          <h4 className="font-bold mb-1">【デバッグログ】ブラウザでエラーが発生しています:</h4>
          {errorLog.map((log, i) => (
            <div key={i} className="border-t border-white/20 py-1">{log}</div>
          ))}
        </div>
      )}
      
      {/* ─── 左側: コントロールパネル ─────────────────────────────────────────────── */}
      <div className="w-full lg:w-[420px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#e2e8f0] bg-[#ffffff] p-6 flex flex-col gap-6 overflow-y-auto max-h-screen shadow-xs">
        <div>
          <span className="text-[10px] font-bold text-[#3B82F6] tracking-widest bg-[#3B82F6]/10 px-2 py-1 rounded font-mono">SNS / APP WRAPPER</span>
          <h1 className="text-[20px] font-black text-[#1e293b] mt-3 leading-tight">マルチSNSデザインセレクター</h1>
          <p className="text-[13px] text-[#64748b] mt-1.5 leading-relaxed">
            選択したSNS・アプリ風の見た目で、ポーカーの画面がどのように変わるかを確認できます（すべてライトベース）。
          </p>
        </div>

        <hr className="border-[#e2e8f0]" />

        {/* ① デザインシステム */}
        <div>
          <label className="text-[11px] font-bold tracking-wider text-[#475569] uppercase block mb-2">① アプリ・SNS風デザイン (全15種)</label>
          <div className="flex flex-col gap-2 max-h-[260px] overflow-y-auto pr-1 border border-[#f1f5f9] p-1.5 rounded-md bg-[#f8fafc]">
            {DESIGN_SYSTEMS.map((sys) => (
              <button
                key={sys.id}
                onClick={() => {
                  setActiveSystem(sys.id);
                  if (sys.id === "line") setActiveColor("green");
                  else if (sys.id === "chargespot") setActiveColor("blue");
                  else if (sys.id === "x") setActiveColor("blue");
                  else if (sys.id === "instagram") setActiveColor("purple");
                  else if (sys.id === "tiktok") setActiveColor("red");
                  else if (sys.id === "discord") setActiveColor("purple");
                  else if (sys.id === "youtube") setActiveColor("red");
                  else if (sys.id === "ubereats") setActiveColor("green");
                  else if (sys.id === "mercari") setActiveColor("red");
                  else if (sys.id === "smartnews") setActiveColor("blue");
                  else if (sys.id === "healthcare") setActiveColor("red");
                  else if (sys.id === "tinder") setActiveColor("red");
                  else if (sys.id === "transit") setActiveColor("green");
                  else if (sys.id === "notion") setActiveColor("gold");
                  else setActiveColor("blue");
                }}
                className={`p-2.5 text-left rounded border transition-all ${
                  activeSystem === sys.id
                    ? "bg-[#3B82F6]/5 border-[#3B82F6] text-[#1e293b]"
                    : "bg-[#ffffff] border-[#e2e8f0] hover:bg-[#f1f5f9] text-[#475569]"
                }`}
              >
                <div className="text-[12px] font-black">{sys.name}</div>
                <div className="text-[10px] text-[#64748b] mt-0.5">{sys.desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* ② 表示画面 */}
        <div>
          <label className="text-[11px] font-bold tracking-wider text-[#475569] uppercase block mb-2">② 表示する機能画面</label>
          <div className="grid grid-cols-4 gap-1.5">
            {[
              { id: "home", label: "🏠 ホーム" },
              { id: "points", label: "💰 ポイント" },
              { id: "session", label: "⏱ セッション" },
              { id: "player", label: "👤 プレイヤー" },
              { id: "admin", label: "🔑 管理者" },
              { id: "table", label: "🃏 テーブル" },
              { id: "login", label: "🔐 ログイン" },
              { id: "more", label: "📋 その他" },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => setActivePage(p.id as any)}
                className={`py-1.5 px-1 text-[10px] font-bold rounded transition-colors text-center ${
                  activePage === p.id ? "bg-[#3B82F6] text-white" : "bg-[#f8fafc] border border-[#e2e8f0] text-[#475569] hover:bg-[#f1f5f9]"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* ②.5 ライト/ダークモード */}
        <div>
          <label className="text-[11px] font-bold tracking-wider text-[#475569] uppercase block mb-2">②.5 モード</label>
          <div className="flex gap-2">
            <button
              onClick={() => setIsDark(false)}
              className={`flex-1 py-2 text-[11px] font-bold rounded transition-colors text-center ${
                !isDark ? "bg-[#3B82F6] text-white" : "bg-[#f8fafc] border border-[#e2e8f0] text-[#475569] hover:bg-[#f1f5f9]"
              }`}
            >
              ☀️ ライト
            </button>
            <button
              onClick={() => setIsDark(true)}
              className={`flex-1 py-2 text-[11px] font-bold rounded transition-colors text-center ${
                isDark ? "bg-[#3B82F6] text-white" : "bg-[#f8fafc] border border-[#e2e8f0] text-[#475569] hover:bg-[#f1f5f9]"
              }`}
            >
              🌙 ダーク
            </button>
          </div>
        </div>

        {/* ③ アクセントカラー */}
        <div>
          <label className="text-[11px] font-bold tracking-wider text-[#475569] uppercase block mb-2">③ アクセントカラー（5種）</label>
          <div className="flex gap-3">
            {COLORS.map((c) => (
              <button
                key={c.id}
                onClick={() => setActiveColor(c.id)}
                className={`w-9 h-9 rounded-full relative transition-transform hover:scale-110 ${
                  activeColor === c.id ? "ring-2 ring-[#3B82F6] scale-105" : ""
                }`}
                style={{ background: c.primary }}
                title={c.name}
              >
                {activeColor === c.id && (
                  <span className="absolute inset-0 flex items-center justify-center text-[10px] text-white font-bold font-sans">✓</span>
                )}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-[#64748b] mt-1.5 block font-bold">選択カラー: {palette.name}</span>
        </div>

        {/* ④ ベーステーマ */}
        <div className="flex-1 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-2">
            <label className="text-[11px] font-bold tracking-wider text-[#475569] uppercase block">④ ベーステーマ（ライト系15種）</label>
            <button
              type="button"
              onClick={saveTheme}
              className="rounded-full bg-[#0f172a] px-3 py-1.5 text-[10px] font-black text-white transition-opacity hover:opacity-85 disabled:opacity-50"
              disabled={activeTheme === savedTheme}
            >
              {activeTheme === savedTheme ? "保存済み" : "このテーマを保存"}
            </button>
          </div>
          <div className="flex flex-col gap-2 overflow-y-auto max-h-[160px] lg:max-h-none pr-1">
            {THEMES.map((t) => {
              const isCurrent = activeTheme === t.id;
              const isSaved = savedTheme === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTheme(t.id)}
                  className={`p-3 text-left rounded border transition-all ${
                    isCurrent
                      ? "bg-[#f1f5f9] border-[#3B82F6] text-[#0f172a]"
                      : "bg-[#f8fafc] border-[#e2e8f0] hover:bg-[#f1f5f9] text-[#475569]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold">{t.name}</div>
                      <div className="text-[11px] text-[#64748b] mt-0.5">{t.desc}</div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {isCurrent && (
                        <span className="rounded-full bg-[#3B82F6] px-2 py-0.5 text-[9px] font-black text-white">
                          現在適用中
                        </span>
                      )}
                      {isSaved && (
                        <span className="rounded-full border border-[#10B981] bg-[#ECFDF5] px-2 py-0.5 text-[9px] font-black text-[#047857]">
                          保存済み
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ─── 右側: プレビューエリア ──────────────────────────────────────────────── */}
      <div
        className="flex-1 p-4 md:p-8 flex flex-col justify-center items-center bg-[#f1f5f9] transition-colors duration-300 relative overflow-hidden min-h-[850px]"
      >
        {/* スマホモックアップ */}
        <div
          className={`relative w-[375px] h-[780px] rounded-[52px] border-[12px] shadow-xl flex flex-col overflow-hidden transition-all z-10 ${isDark ? 'border-[#1a1a2e] bg-[#0f0f0f]' : 'border-[#334155] bg-white'}`}
          style={{
            borderColor: isDark ? '#1a1a2e' : (activeTheme === "cyberpunk_light" ? palette.primary : "#334155"),
            boxShadow: style.glow
              ? `0 25px 50px -12px rgba(0,0,0,0.1), 0 0 20px ${palette.glow}`
              : "0 25px 50px -12px rgba(0,0,0,0.1)",
          }}
        >
          {/* 上部ステータスバー */}
          <div className={`absolute top-0 inset-x-0 h-8 bg-transparent z-30 flex justify-between items-center px-6 text-[10px] font-sans pointer-events-none font-bold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
            <span>15:00</span>
            <div className={`w-[110px] h-[18px] rounded-full absolute left-1/2 -translate-x-1/2 top-1.5 ${isDark ? 'bg-slate-700' : 'bg-black'}`} />
            <div className="flex items-center gap-1.5">
              <span>📶</span>
              <span>🔋</span>
            </div>
          </div>

          {/* スマホ画面内のスクロール領域 */}
          <div
            className="flex-1 overflow-y-auto pt-10 pb-6 px-3.5 scrollbar-none flex flex-col bg-white"
            style={{
              background: style.bg,
              fontFamily: style.fontFamily,
              color: style.text,
            }}
          >
            {/* ─── 共通ヘッダー（デザインシステム連動） ─── */}
            <div 
              className="p-3 -mx-3.5 -mt-10 pt-10 flex justify-between items-center text-[13px] font-black shadow-xs mb-4"
              style={{ 
                background: brandHeader.bg, 
                color: brandHeader.text,
                borderBottom: brandHeader.border ? `1px solid ${brandHeader.border}` : "none" 
              }}
            >
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openProfileImageEditor}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-[10px] font-black shadow-xs transition-transform hover:scale-105 active:scale-95"
                  style={{ color: palette.primary }}
                  aria-label="プロフィールメニューを開く"
                  title="プロフィールメニューを開く"
                >
                  PB
                </button>
                <span>{brandHeader.name}</span>
              </span>
              <div className="flex gap-2.5 text-[12px] opacity-80">
                <span>🔍</span>
                <span>⚙️</span>
              </div>
            </div>

            {/* 画面出し分け */}
            {activePage === "home" && renderHomeView()}
            {activePage === "points" && renderPointsView()}
            {activePage === "session" && renderSessionView()}
            {activePage === "player" && renderPlayerView()}
            {activePage === "admin" && renderAdminView()}
            {activePage === "table" && renderTableView(false)}
            {activePage === "login" && renderLoginView()}
            {activePage === "more" && renderMoreView()}
          </div>

          {isProfileImageEditorOpen && (
            <div className="absolute inset-0 z-40 flex items-stretch justify-start bg-black/35">
              <button
                type="button"
                className="absolute inset-0 cursor-default"
                aria-label="プロフィールメニューを閉じる"
                onClick={() => setIsProfileImageEditorOpen(false)}
              />
              <div
                className="relative flex h-full w-[290px] flex-col border-r px-5 pb-6 pt-12 shadow-2xl"
                style={{
                  background: style.cardBg,
                  borderColor: style.border,
                  color: style.text,
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: style.textMuted }}>
                      Profile
                    </p>
                    <h3 className="mt-1 text-[18px] font-black">プロフィールメニュー</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsProfileImageEditorOpen(false)}
                    className="flex h-8 w-8 items-center justify-center rounded-full border text-[14px] font-black"
                    style={{ borderColor: style.border, color: style.text }}
                    aria-label="閉じる"
                  >
                    x
                  </button>
                </div>

                <div className="mt-6 flex items-center gap-4">
                  <div
                    className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-[20px] font-black text-white shadow-lg"
                    style={{ background: palette.primary }}
                  >
                    PB
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-black" style={{ color: style.text }}>
                      taro_poker
                    </p>
                    <p className="mt-1 text-[10px] leading-relaxed" style={{ color: style.textMuted }}>
                      プロフィール画像とテーマ状態を確認できます。
                    </p>
                  </div>
                </div>

                <div className="mt-6 rounded-2xl border p-3" style={{ borderColor: style.border }}>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black" style={{ color: style.text }}>
                      プロフィール画像
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[10px] font-black ${
                        profileImageStatus === "saved"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {profileImageStatus === "saved" ? "保存済み" : "未保存"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={markProfileImageEditing}
                      className="rounded-xl border px-3 py-2.5 text-[11px] font-black"
                      style={{ borderColor: style.border, color: style.text }}
                    >
                      画像を選択
                    </button>
                    <button
                      type="button"
                      onClick={markProfileImageEditing}
                      className="rounded-xl border px-3 py-2.5 text-[11px] font-black text-rose-600"
                      style={{ borderColor: style.border }}
                    >
                      削除
                    </button>
                  </div>
                </div>

                <div className="mt-3 rounded-2xl border p-3" style={{ borderColor: style.border }}>
                  <span className="text-[11px] font-black" style={{ color: style.text }}>
                    テーマ状態
                  </span>
                  <div className="mt-3 space-y-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: style.textMuted }}>現在適用中</span>
                      <span className="rounded-full bg-[#3B82F6] px-2 py-0.5 text-[9px] font-black text-white">
                        {THEMES.find((t) => t.id === activeTheme)?.name ?? activeTheme}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: style.textMuted }}>保存済み</span>
                      <span className="rounded-full border border-[#10B981] bg-[#ECFDF5] px-2 py-0.5 text-[9px] font-black text-[#047857]">
                        {THEMES.find((t) => t.id === savedTheme)?.name ?? savedTheme}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-auto flex gap-2 pt-5">
                  <button
                    type="button"
                    onClick={() => setIsProfileImageEditorOpen(false)}
                    className="flex-1 rounded-full border px-4 py-3 text-[11px] font-black"
                    style={{ borderColor: style.border, color: style.text }}
                  >
                    閉じる
                  </button>
                  <button
                    type="button"
                    onClick={saveProfileImage}
                    className="flex-1 rounded-full px-4 py-3 text-[11px] font-black text-white disabled:opacity-55"
                    style={{ background: palette.primary }}
                    disabled={profileImageStatus === "saved"}
                  >
                    保存する
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 下部ホームインジケータ */}
          <div className="absolute bottom-1.5 inset-x-0 h-4 bg-transparent z-30 flex justify-center items-center pointer-events-none">
            <div className="w-[110px] h-[4px] bg-slate-400/30 rounded-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
