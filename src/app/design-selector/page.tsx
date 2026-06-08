"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMockStore } from "@/lib/mock-store/provider";
import { THEMES, COLORS, THEME_STYLES } from "@/lib/theme";


export default function DesignSelectorPage() {
  const { state, setState, signInAs } = useMockStore();
  const router = useRouter();

  const activeTheme = state.activeTheme || "cyberpunk";
  const activeColor = state.activeColor || "red";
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

  const handlePageClick = (pageId: string) => {
    setActivePage(pageId);
    if (pageId === "player") {
      signInAs({ role: "player", playerId: "p-taro" });
      router.push("/player/home");
    } else if (pageId === "admin") {
      signInAs({ role: "admin", adminId: "admin-ichiro" });
      router.push("/admin/dashboard");
    } else if (pageId === "table") {
      signInAs({ role: "shop_staff", staffId: "staff-metro", roomId: "room-metro" });
      router.push("/shop/tables");
    }
  };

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
                onClick={() => handlePageClick(p.id)}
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
                onClick={() => setState((prev) => ({ ...prev, activeColor: c.id }))}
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
          <label className="text-[11px] font-bold tracking-wider text-[#939db5] uppercase block mb-2">ベーステーマ（10種）</label>
          <div className="flex flex-col gap-2 overflow-y-auto max-h-[300px] lg:max-h-none pr-1">
            {THEMES.map((t) => (
              <button
                key={t.id}
                onClick={() => setState((prev) => ({ ...prev, activeTheme: t.id }))}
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
        className="flex-1 p-4 md:p-8 flex flex-col justify-center items-center transition-colors duration-300 relative overflow-hidden"
        style={{
          background: style.bg,
          fontFamily: style.fontFamily,
        }}
      >
        {/* Aero Glass テーマ用 動的背景グラブ */}
        {activeTheme === "glass" && (
          <>
            <div
              className="absolute w-[300px] h-[300px] rounded-full blur-[100px] opacity-30 transition-colors duration-500 pointer-events-none"
              style={{
                top: "10%",
                left: "20%",
                background: palette.primary,
              }}
            />
            <div
              className="absolute w-[250px] h-[250px] rounded-full blur-[80px] opacity-20 transition-colors duration-500 pointer-events-none"
              style={{
                bottom: "15%",
                right: "15%",
                background: "#E8192C",
              }}
            />
          </>
        )}

        <div className="w-full max-w-[640px] z-10 transition-all">
          {/* ─────────────────────────────────────────────────────────────────
              ページA: プレイヤー画面
              ───────────────────────────────────────────────────────────────── */}
          {activePage === "player" && (
            <div className="space-y-6">
              {/* ヘッダー */}
              <div className="flex justify-between items-end">
                <div>
                  <span
                    className="inline-block rounded-full px-2.5 py-0.5 text-[9px] font-bold tracking-[0.14em]"
                    style={{ background: palette.primary, color: activeTheme === "glass" ? "#fff" : style.bg }}
                  >
                    POINTS
                  </span>
                  <h2 className="text-[28px] font-black tracking-tight mt-1" style={{ color: style.text }}>
                    Points.
                  </h2>
                </div>
                <button
                  className="px-4 py-2 text-[11px] font-black rounded-full border transition-opacity hover:opacity-80"
                  style={{
                    background: palette.primary,
                    borderColor: style.border,
                    color: "#fff",
                  }}
                >
                  EXCHANGE
                </button>
              </div>

              {/* 残高カード */}
              <div
                className={`p-5 border ${style.backdropBlur || ""}`}
                style={{
                  background: style.cardBg,
                  borderColor: style.border,
                  borderRadius: style.cardRadius,
                  boxShadow: style.glow ? `0 0 15px ${palette.glow}` : "none",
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
                className={`p-5 border ${style.backdropBlur || ""}`}
                style={{
                  background: style.cardBg,
                  borderColor: style.border,
                  borderRadius: style.cardRadius,
                  boxShadow: style.glow ? `0 0 15px ${palette.glow}` : "none",
                }}
              >
                <span
                  className="inline-block rounded-full px-2 py-0.5 text-[8px] font-black tracking-wider mb-2"
                  style={{ background: palette.primaryBg || "rgba(255,255,255,0.1)", color: palette.primary }}
                >
                  ACTIVE PROMO MISSION
                </span>
                <h3 className="text-[16px] font-black" style={{ color: style.text }}>PROMO-40H</h3>
                <p className="text-[11px] mt-1.5 leading-relaxed" style={{ color: style.textMuted }}>
                  本プロモーションの条件達成まで、通常のプレイポイントは一時的にお休みとなります。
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

                <div className="w-full bg-black/30 h-2 rounded-full overflow-hidden border mt-4" style={{ borderColor: style.border }}>
                  <div className="h-full rounded-full transition-all" style={{ background: palette.primary, width: "30%" }} />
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
                    borderRadius: style.cardRadius,
                    color: style.text,
                  }}
                >
                  {[
                    { type: "稼動ポイント付与", pts: "+56", time: "2026/06/06 23:00" },
                    { type: "稼動ポイント付与", pts: "+461", time: "2026/06/06 17:22" },
                  ].map((h, i) => (
                    <div key={i} className="p-4 flex justify-between items-center" style={{ borderColor: style.border }}>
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
                  <h2 className="text-[22px] font-black" style={{ color: style.text }}>
                    taro_poker
                  </h2>
                  <p className="text-[11px]" style={{ color: style.textMuted }}>
                    taro@example.com / YAMADA TARO
                  </p>
                </div>
                <span
                  className="rounded px-2.5 py-1 text-[10px] font-bold"
                  style={{ background: palette.primaryBg || "rgba(255,255,255,0.1)", color: palette.primary }}
                >
                  本人確認済
                </span>
              </div>

              {/* サマリーカード */}
              <div className="grid grid-cols-2 gap-4">
                <div
                  className="p-4 border"
                  style={{ background: style.cardBg, borderColor: style.border, borderRadius: style.cardRadius }}
                >
                  <span className="text-[10px] block mb-1" style={{ color: style.textMuted }}>ポイント残高</span>
                  <span className="text-[22px] font-black" style={{ color: style.text }}>4,517 <span className="text-[11px] font-normal opacity-50">pt</span></span>
                </div>
                <div
                  className="p-4 border"
                  style={{ background: style.cardBg, borderColor: style.border, borderRadius: style.cardRadius }}
                >
                  <span className="text-[10px] block mb-1" style={{ color: style.textMuted }}>累計稼働セッション</span>
                  <span className="text-[22px] font-black" style={{ color: style.text }}>14 <span className="text-[11px] font-normal opacity-50">回</span></span>
                </div>
              </div>

              {/* 本人確認（KYC）管理テーブル */}
              <div
                className="border p-5"
                style={{ background: style.cardBg, borderColor: style.border, borderRadius: style.cardRadius }}
              >
                <h3 className="text-[14px] font-bold mb-4" style={{ color: style.text }}>本人確認（KYC）</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[12px]">
                    <thead>
                      <tr className="border-b" style={{ borderColor: style.border, color: style.textMuted }}>
                        <th className="pb-2 font-bold">提出日</th>
                        <th className="pb-2 font-bold">ステータス</th>
                        <th className="pb-2 font-bold text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody style={{ color: style.text }}>
                      <tr className="border-b" style={{ borderColor: style.border }}>
                        <td className="py-3">2026/06/06</td>
                        <td className="py-3">
                          <span
                            className="inline-block rounded px-1.5 py-0.5 text-[9px] font-bold"
                            style={{ background: palette.primaryBg || "rgba(255,255,255,0.1)", color: palette.primary }}
                          >
                            審査待ち
                          </span>
                        </td>
                        <td className="py-3 text-right">
                          <button
                            className="px-3 py-1 rounded text-[10px] font-bold hover:opacity-80"
                            style={{ background: palette.primary, color: "#fff" }}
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
                className="border p-5"
                style={{ background: style.cardBg, borderColor: style.border, borderRadius: style.cardRadius }}
              >
                <h3 className="text-[14px] font-bold mb-4" style={{ color: style.text }}>新規ポイント付与 (事前配布)</h3>
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] block mb-1" style={{ color: style.textMuted }}>付与ポイント</label>
                      <input
                        type="text"
                        defaultValue="4000"
                        className="w-full h-9 px-3 text-[12px] bg-black/40 border rounded focus:outline-none"
                        style={{ borderColor: style.border, color: style.text }}
                      />
                    </div>
                    <div>
                      <label className="text-[10px] block mb-1" style={{ color: style.textMuted }}>必要時間 (時間)</label>
                      <input
                        type="text"
                        defaultValue="40"
                        className="w-full h-9 px-3 text-[12px] bg-black/40 border rounded focus:outline-none"
                        style={{ borderColor: style.border, color: style.text }}
                      />
                    </div>
                  </div>
                  <button
                    className="w-full h-9 rounded text-[12px] font-bold transition-opacity hover:opacity-80"
                    style={{ background: palette.primary, color: "#fff" }}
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
            <div className="space-y-6">
              {/* ヘッダー情報 */}
              <div className="flex justify-between items-center">
                <div>
                  <span className="text-[10px] font-bold" style={{ color: palette.primary }}>SHOP DASHBOARD</span>
                  <h2 className="text-[20px] font-black mt-1" style={{ color: style.text }}>フロア管理</h2>
                </div>
                <div className="flex gap-4 text-center">
                  <div>
                    <span className="text-[18px] font-black tabular-nums" style={{ color: palette.primary }}>{counts.active}</span>
                    <span className="text-[9px] block" style={{ color: style.textMuted }}>稼働中</span>
                  </div>
                  <div>
                    <span className="text-[18px] font-black tabular-nums" style={{ color: "#F59E0B" }}>{counts.break}</span>
                    <span className="text-[9px] block" style={{ color: style.textMuted }}>休憩中</span>
                  </div>
                  <div>
                    <span className="text-[18px] font-black tabular-nums" style={{ color: style.textMuted }}>{counts.empty}</span>
                    <span className="text-[9px] block" style={{ color: style.textMuted }}>空席</span>
                  </div>
                </div>
              </div>

              {/* テーブル選択タブ */}
              <div className="flex gap-2 border-b pb-1" style={{ borderColor: style.border }}>
                <span
                  className="px-4 py-2 text-[12px] font-bold cursor-pointer border-b-2"
                  style={{
                    color: palette.primary,
                    borderColor: palette.primary,
                  }}
                >
                  Table 1 <span className="opacity-50 text-[10px] ml-1">{counts.active + counts.break}/9</span>
                </span>
                <span className="px-4 py-2 text-[12px] font-bold opacity-40">Table 2</span>
                <span className="px-4 py-2 text-[12px] font-bold opacity-40">Table 3</span>
              </div>

              {/* ポーカーテーブルのビジュアル */}
              <div className="flex justify-center items-center py-12 relative min-h-[380px]">
                {/* 楕円のポーカーテーブル本体 */}
                <div
                  className="w-[340px] sm:w-[420px] h-[180px] sm:h-[220px] rounded-full border-8 relative flex items-center justify-center transition-colors"
                  style={{
                    background: activeTheme === "emerald" ? "#062b16" : "rgba(255, 255, 255, 0.02)",
                    borderColor: style.border,
                    boxShadow: style.glow ? `inset 0 0 30px ${palette.glow}, 0 0 20px rgba(0,0,0,0.5)` : "0 0 20px rgba(0,0,0,0.5)",
                  }}
                >
                  <div className="text-center">
                    <p className="text-[16px] font-black text-white">Table 1</p>
                    <p className="text-[10px] mt-1" style={{ color: style.textMuted }}>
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
                  // 楕円周上での配置計算
                  const radiusX = 200; // X軸半径
                  const radiusY = 110; // Y軸半径
                  const x = Math.round(Math.cos(rad) * radiusX);
                  const y = Math.round(Math.sin(rad) * radiusY);

                  const status = seats[s.seatNo];
                  let seatColor = "rgba(255,255,255,0.06)";
                  let seatBorderColor = style.border;
                  let fontColor = style.text;
                  let glowStyle = "none";

                  if (status === "active") {
                    seatColor = palette.primaryBg || "rgba(255,255,255,0.1)";
                    seatBorderColor = palette.primary;
                    fontColor = "#fff";
                    glowStyle = `0 0 8px ${palette.glow}`;
                  } else if (status === "break") {
                    seatColor = "rgba(245, 158, 11, 0.1)";
                    seatBorderColor = "#F59E0B";
                    fontColor = "#F59E0B";
                    glowStyle = "0 0 8px rgba(245, 158, 11, 0.4)";
                  }

                  return (
                    <button
                      key={s.seatNo}
                      onClick={() => handleSeatClick(s.seatNo)}
                      className="absolute w-10 h-10 sm:w-11 sm:h-11 rounded-full border flex items-center justify-center text-[13px] font-black transition-all hover:scale-110 active:scale-95"
                      style={{
                        transform: `translate(${x}px, ${y}px)`,
                        background: seatColor,
                        borderColor: seatBorderColor,
                        color: fontColor,
                        boxShadow: glowStyle,
                      }}
                      title={`席 #${s.seatNo} - クリックで切替`}
                    >
                      {s.seatNo}
                    </button>
                  );
                })}

                {/* ディーラーボタン (D) フローティング */}
                <div
                  className="absolute w-6 h-6 rounded-full bg-white border border-[#000] text-black font-black text-[10px] flex items-center justify-center shadow"
                  style={{
                    transform: "translate(0px, -70px)",
                  }}
                  title="ディーラーボタン"
                >
                  D
                </div>
              </div>

              {/* 操作ガイド */}
              <p className="text-center text-[11px]" style={{ color: style.textMuted }}>
                ※席番号 (1〜9) をクリックすると、席の状態を **[空席] ⇄ [稼働中(青)] ⇄ [休憩中(黄)]** に切り替えられます。
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
