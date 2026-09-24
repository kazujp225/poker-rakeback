"use client";

import { useState, useEffect } from "react";
import { useI18n } from "@/lib/i18n";
import { BrandLogo } from "@/components/brand-logo";
import { useRouter } from "next/navigation";
import { useMockStore } from "@/lib/mock-store/provider";
import { submitPlayerSurvey } from "@/lib/actions/players";
import { signupReturnPath } from "@/lib/auth/safe-callback-url";

// よく遊ぶポーカーのレート（ブラインド）。通貨ごとに専用のレートを出す。
// 保存する値は「PHP 25/50」のように通貨コードつきにし、店舗・管理画面でも通貨が分かるようにする。
const STAKE_OPTIONS = [
  { currencyLabel: "フィリピンペソ（PHP）", code: "PHP", stakes: ["25/50", "50/100", "100/200", "200/400", "500/1,000"] },
  { currencyLabel: "台湾ドル（TWD）", code: "TWD", stakes: ["50/100", "100/200", "200/400", "500/1,000", "1,000/2,000"] },
] as const;

const REGION_OPTIONS = [
  "ソウル",
  "済州",
  "マカオ",
  "フィリピン",
  "セブ",
  "クアラルンプール",
  "カンボジア",
];

/* ─────────────────────────────────────────────────────────────
 * SLIDE 2 DEMO: 座席選択 〜 Start Session 〜 アクティブ稼働画面
 * ───────────────────────────────────────────────────────────── */
function SeatSelectionDemo() {
  const [stage, setStage] = useState<"selecting" | "active">("selecting");
  const [seatSelected, setSeatSelected] = useState(false);
  const [btnClicked, setBtnClicked] = useState(false);
  const [pointerPhase, setPointerPhase] = useState<"hidden" | "seat" | "button">("hidden");

  useEffect(() => {
    let t1: NodeJS.Timeout, t2: NodeJS.Timeout, t3: NodeJS.Timeout, t4: NodeJS.Timeout, t5: NodeJS.Timeout, t6: NodeJS.Timeout;

    const runLoop = () => {
      setStage("selecting");
      setSeatSelected(false);
      setBtnClicked(false);
      setPointerPhase("hidden");

      t1 = setTimeout(() => {
        setPointerPhase("seat");
      }, 500);

      t2 = setTimeout(() => {
        setSeatSelected(true);
      }, 1400);

      t3 = setTimeout(() => {
        setPointerPhase("button");
      }, 2100);

      t4 = setTimeout(() => {
        setBtnClicked(true);
      }, 2800);

      t5 = setTimeout(() => {
        setStage("active");
        setPointerPhase("hidden");
      }, 3400);

      t6 = setTimeout(() => {
        runLoop();
      }, 8000);
    };

    runLoop();

    return () => {
      clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); clearTimeout(t4); clearTimeout(t5); clearTimeout(t6);
    };
  }, []);

  return (
    <div className="relative w-full max-w-[285px] aspect-[9/16] mx-auto rounded-[38px] border-[7px] border-[color:var(--surface-4)] bg-[color:var(--canvas)] p-3 shadow-2xl overflow-hidden select-none ring-1 ring-[color:rgba(var(--overlay-rgb),0.15)] flex flex-col justify-between">
      {/* 📱 ステータスバー */}
      <div className="w-full flex items-center justify-between px-1.5 pt-0.5 pb-1.5 border-b border-[color:rgba(var(--overlay-rgb),0.05)] z-40 select-none">
        <span className="text-[10px] font-black text-[color:var(--ink)] font-mono tracking-tight">19:06</span>
        <div className="w-16 h-3 bg-black rounded-full flex items-center justify-center border border-white/10 shadow-inner">
          <div className="w-2 h-2 bg-[#111] rounded-full mr-1.5" />
          <div className="w-1 h-1 bg-[#0a1a2f] rounded-full" />
        </div>
        <div className="flex items-center gap-1 text-[9px] font-black text-[color:var(--ink)] font-mono">
          <span className="tracking-tighter text-[9px]">5G</span>
          <span className="text-[8px] opacity-90">📶</span>
          <div className="w-3.5 h-2 rounded-[2px] border border-[color:rgba(var(--overlay-rgb),0.8)] p-[0.5px] flex items-center ml-0.5">
            <div className="h-full w-[75%] bg-emerald-400 rounded-[0.5px]" />
          </div>
        </div>
      </div>

      {/* スマホ画面内部コンテンツ */}
      <div className="relative flex-1 flex flex-col justify-between overflow-hidden pt-1.5">
        {stage === "selecting" ? (
          <div className="relative w-full h-full flex flex-col justify-between space-y-2 animate-fadeIn">
            <div className="rounded-xl border border-red-900/60 bg-[#12161F] p-2 text-left">
              <div className="text-xs font-black text-white">1/2 NL</div>
              <div className="text-[9px] text-[#9CA3AF] font-mono">200 PHP</div>
            </div>

            <div className="text-left text-[9px] font-bold text-red-500 tracking-wide pl-1">
              Seat Number *
            </div>

            <div className="relative w-full h-[210px] rounded-2xl bg-[color:var(--canvas)] p-1 overflow-hidden my-0.5 flex items-center justify-center">
              <div
                className="absolute rounded-[100%] border border-[#254538] bg-[#0e221b] shadow-xl flex items-center justify-center"
                style={{ top: "20%", left: "16%", width: "68%", height: "60%" }}
              >
                <div className="text-[9px] font-black text-[#1b3d30] tracking-[0.2em] font-mono select-none">
                  POKER BANANA
                </div>
              </div>

              <div
                className="absolute z-10 -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center text-[8px] font-black bg-[#3a3218] text-[#d4af37] border border-[#6b5821] shadow-md"
                style={{ top: "6%", left: "50%" }}
              >
                D
              </div>

              {[
                { seatNo: 1, top: 9, left: 68 },
                { seatNo: 2, top: 36, left: 88 },
                { seatNo: 3, top: 66, left: 88 },
                { seatNo: 4, top: 91, left: 72 },
                { seatNo: 5, top: 91, left: 50 },
                { seatNo: 6, top: 91, left: 28 },
                { seatNo: 7, top: 66, left: 12 },
                { seatNo: 8, top: 36, left: 12 },
                { seatNo: 9, top: 9, left: 32 },
              ].map((seat) => {
                const isSelected = seat.seatNo === 5 && seatSelected;
                return (
                  <div
                    key={seat.seatNo}
                    className={`absolute z-10 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-300 shadow-md ${
                      isSelected
                        ? "bg-[#E8192C] text-white ring-4 ring-red-500/60 scale-110 shadow-lg shadow-red-600/70 font-black"
                        : "bg-[color:var(--surface-1)] text-[color:var(--ink-2)] border border-[#2c3340]"
                    }`}
                    style={{ top: `${seat.top}%`, left: `${seat.left}%` }}
                  >
                    {seat.seatNo}
                  </div>
                );
              })}

              {pointerPhase === "seat" && (
                <div
                  className="pointer-events-none absolute z-50 -translate-x-1/2 transition-all duration-500 ease-out"
                  style={{
                    top: "91%",
                    left: "50%",
                    transform: `translate(-35%, -15%) ${seatSelected ? "scale(0.85)" : "scale(1)"}`,
                  }}
                >
                  <div className="relative">
                    <span className="text-3xl drop-shadow-[0_4px_10px_rgba(0,0,0,0.95)] filter">
                      👆
                    </span>
                    {seatSelected && (
                      <span className="absolute -top-1 left-0 w-8 h-8 rounded-full border-2 border-yellow-400 animate-ping opacity-90" />
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                className={`w-full rounded-2xl py-3 text-xs font-black text-white transition-all duration-200 ${
                  btnClicked
                    ? "bg-red-700 scale-95 shadow-inner"
                    : seatSelected
                    ? "bg-[#E8192C] shadow-lg shadow-red-600/40 scale-102"
                    : "bg-[#E8192C]/80 opacity-80"
                }`}
              >
                Start Session
              </button>

              {pointerPhase === "button" && (
                <div
                  className="pointer-events-none absolute z-50 transition-all duration-300 ease-out"
                  style={{
                    top: "50%",
                    left: "50%",
                    transform: `translate(-35%, -35%) ${btnClicked ? "scale(0.85)" : "scale(1)"}`,
                  }}
                >
                  <div className="relative">
                    <span className="text-3xl drop-shadow-[0_4px_10px_rgba(0,0,0,0.95)] filter">
                      👆
                    </span>
                    {btnClicked && (
                      <span className="absolute -top-1 left-0 w-8 h-8 rounded-full border-2 border-yellow-400 animate-ping opacity-90" />
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="relative w-full h-full flex flex-col justify-between space-y-3 animate-fadeIn">
            <div className="rounded-2xl border border-[color:rgba(var(--overlay-rgb),0.2)] bg-[color:var(--surface-1)] p-3.5 text-center relative shadow-xl">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[9px] font-bold text-red-400 block text-left">Status</span>
                  <span className="inline-block rounded-full bg-[#E8192C] px-2.5 py-0.5 text-[9px] font-black text-white shadow-sm mt-0.5">
                    Active
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[9px] font-bold text-red-400 block">Seat</span>
                  <span className="text-base font-black text-[color:var(--ink)] font-mono">#5</span>
                </div>
              </div>

              <div className="my-2">
                <span className="text-[9px] text-red-400 font-bold block">Play Time</span>
                <div className="text-2xl font-black text-[color:var(--ink)] font-mono tracking-wider">00:00</div>
                <div className="text-[9px] text-[color:var(--ink-3)] mt-0.5 font-medium">Total break 0 minutes</div>
              </div>

              <div className="border-t border-[color:rgba(var(--overlay-rgb),0.1)] pt-2 text-[10px] text-[color:var(--ink-2)] font-bold space-y-0.5">
                <div>Resorts World Manila ／ Table 01 ／ 1/2 NL</div>
                <div className="text-[8px] text-[color:var(--ink-4)] font-mono">Start: 08/20 20:12</div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="w-full rounded-full bg-slate-800/90 py-2.5 text-[11px] font-bold text-white text-center shadow-md">
                take a break
              </div>
              <div className="w-full rounded-full border border-red-600/80 bg-transparent py-2 text-[11px] font-bold text-red-500 text-center">
                end operation
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────
 * SLIDE 3 DEMO: 準備はできましたか？ 〜 Metro Card Clubタップ 〜 申し込み完了モーダル
 * ───────────────────────────────────────────────────────────── */
function PromoApplicationDemo() {
  const [stage, setStage] = useState<"browsing" | "completed">("browsing");
  const [mcClicked, setMcClicked] = useState(false);
  const [pointerPhase, setPointerPhase] = useState<"hidden" | "card" | "modal_btn">("hidden");

  useEffect(() => {
    let t1: NodeJS.Timeout, t2: NodeJS.Timeout, t3: NodeJS.Timeout, t4: NodeJS.Timeout, t5: NodeJS.Timeout;

    const runLoop = () => {
      setStage("browsing");
      setMcClicked(false);
      setPointerPhase("hidden");

      t1 = setTimeout(() => {
        setPointerPhase("card");
      }, 600);

      t2 = setTimeout(() => {
        setMcClicked(true);
      }, 1500);

      t3 = setTimeout(() => {
        setStage("completed");
        setPointerPhase("modal_btn");
      }, 2100);

      t4 = setTimeout(() => {
        // action
      }, 3000);

      t5 = setTimeout(() => {
        runLoop();
      }, 7500);
    };

    runLoop();

    return () => {
      clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); clearTimeout(t4); clearTimeout(t5);
    };
  }, []);

  return (
    <div className="relative w-full max-w-[285px] aspect-[9/16] mx-auto rounded-[38px] border-[7px] border-[color:var(--surface-4)] bg-[color:var(--canvas)] p-3 shadow-2xl overflow-hidden select-none ring-1 ring-[color:rgba(var(--overlay-rgb),0.15)] flex flex-col justify-between">
      {/* 📱 ステータスバー */}
      <div className="w-full flex items-center justify-between px-1.5 pt-0.5 pb-1.5 border-b border-[color:rgba(var(--overlay-rgb),0.05)] z-40 select-none">
        <span className="text-[10px] font-black text-[color:var(--ink)] font-mono tracking-tight">19:06</span>
        <div className="w-16 h-3 bg-black rounded-full flex items-center justify-center border border-white/10 shadow-inner">
          <div className="w-2 h-2 bg-[#111] rounded-full mr-1.5" />
          <div className="w-1 h-1 bg-[#0a1a2f] rounded-full" />
        </div>
        <div className="flex items-center gap-1 text-[9px] font-black text-[color:var(--ink)] font-mono">
          <span className="tracking-tighter text-[9px]">5G</span>
          <span className="text-[8px] opacity-90">📶</span>
          <div className="w-3.5 h-2 rounded-[2px] border border-[color:rgba(var(--overlay-rgb),0.8)] p-[0.5px] flex items-center ml-0.5">
            <div className="h-full w-[75%] bg-emerald-400 rounded-[0.5px]" />
          </div>
        </div>
      </div>

      <div className="relative flex-1 flex flex-col justify-between overflow-hidden pt-1 font-sans">
        <div className="w-full h-full flex flex-col justify-between text-left space-y-2">
          <div className="flex items-center justify-between pt-1">
            <h3 className="text-xs font-black text-[color:var(--ink)] tracking-tight">準備はできましたか？</h3>
            <span className="text-xs text-[color:var(--ink-3)]">🔔</span>
          </div>

          <div className="rounded-xl bg-[#1a170f] border border-yellow-500/20 p-2 space-y-1">
            <div className="flex items-center gap-1.5">
              <span className="w-4 h-4 rounded bg-yellow-400 text-black text-[8px] font-black flex items-center justify-center">PB</span>
              <span className="text-[9px] font-bold text-yellow-300">PokerBanana</span>
            </div>
            <div className="text-[11px] font-black text-white">今夜の予定を先に確認</div>
            <div className="text-[8px] text-[#9CA3AF]">トーナメント・イベント・配信を一覧でチェック</div>
          </div>

          <div className="flex items-center gap-1">
            <span className="rounded-full border border-yellow-400/50 bg-yellow-400/10 px-2 py-0.5 text-[8px] font-bold text-yellow-300">すべて</span>
            <span className="ml-auto text-[10px] text-[color:var(--ink-3)]">🔍</span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 relative">
            <div
              className={`rounded-xl border p-1.5 space-y-1 transition-all duration-200 relative ${
                mcClicked
                  ? "border-yellow-400 bg-yellow-500/20 scale-95 shadow-lg shadow-yellow-400/30"
                  : "border-[color:rgba(var(--overlay-rgb),0.1)] bg-[color:var(--surface-1)]"
              }`}
            >
              <div className="w-full h-11 rounded-lg bg-gradient-to-br from-amber-900/80 to-amber-950 flex items-end p-1 relative overflow-hidden">
                <span className="absolute top-1 right-1 bg-emerald-500/80 text-[7px] font-black text-black px-1 rounded-full">● LIVE</span>
                <span className="w-4 h-4 rounded bg-yellow-400 text-black text-[8px] font-black flex items-center justify-center shadow">MC</span>
              </div>
              <div className="text-[9px] font-black text-[color:var(--ink)] truncate">Metro Card Club</div>
              <div className="text-[7px] text-[color:var(--ink-3)] flex items-center gap-0.5">
                <span>🇵🇭</span>
                <span>Makati, Manila</span>
              </div>
              <div className="inline-block text-[7px] font-bold text-yellow-400 bg-yellow-400/10 border border-yellow-400/30 px-1 py-0.5 rounded">
                12 Tables
              </div>

              {pointerPhase === "card" && (
                <div
                  className="pointer-events-none absolute z-50 transition-all duration-500 ease-out"
                  style={{
                    top: "50%",
                    left: "50%",
                    transform: `translate(-35%, -20%) ${mcClicked ? "scale(0.85)" : "scale(1)"}`,
                  }}
                >
                  <div className="relative">
                    <span className="text-3xl drop-shadow-[0_4px_10px_rgba(0,0,0,0.95)] filter">
                      👆
                    </span>
                    {mcClicked && (
                      <span className="absolute -top-1 left-0 w-8 h-8 rounded-full border-2 border-yellow-400 animate-ping opacity-90" />
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[color:rgba(var(--overlay-rgb),0.1)] bg-[color:var(--surface-1)] p-1.5 space-y-1 opacity-80">
              <div className="w-full h-11 rounded-lg bg-gradient-to-br from-blue-900/60 to-purple-950 flex items-end p-1 relative overflow-hidden">
                <span className="w-4 h-4 rounded bg-yellow-400 text-black text-[8px] font-black flex items-center justify-center shadow">SL</span>
              </div>
              <div className="text-[9px] font-black text-[color:var(--ink)] truncate">Solaire Poker Room</div>
              <div className="text-[7px] text-[color:var(--ink-3)] flex items-center gap-0.5">
                <span>🇵🇭</span>
                <span>Parañaque, Manila</span>
              </div>
              <div className="inline-block text-[7px] font-bold text-yellow-400 bg-yellow-400/10 border border-yellow-400/30 px-1 py-0.5 rounded">
                18 Tables
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[color:rgba(var(--overlay-rgb),0.1)] pt-1 text-[8px] text-[color:var(--ink-3)]">
            <div className="flex items-center gap-1.5">
              <span className="text-yellow-400">🏠 ホーム</span>
              <span>👤 プレイヤー</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span>🔧 ツール</span>
              <span>🔑 ログイン</span>
            </div>
          </div>
        </div>

        {stage === "completed" && (
          <div className="absolute inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2.5 animate-fadeIn">
            <div className="w-full rounded-2xl border border-white/15 bg-[#171B22] p-3 text-center space-y-2.5 shadow-2xl relative">
              <div className="flex items-center justify-between text-[11px] font-bold text-white border-b border-white/10 pb-1.5">
                <span>申し込みが完了しました</span>
                <span className="text-[#9CA3AF] text-xs">✕</span>
              </div>

              <div className="mx-auto w-9 h-9 rounded-full bg-red-950/80 border border-red-600/60 flex items-center justify-center text-red-500 text-base font-black shadow-lg">
                ✓
              </div>

              <div className="space-y-1">
                <h4 className="text-[11px] font-black text-white leading-snug">
                  会員限定特典への申し込みを受け付けました。
                </h4>
                <p className="text-[8px] text-[#9CA3AF] leading-relaxed font-medium">
                  管理者が内容を確認します。承認状況はプレイヤーホームから確認できます。
                </p>
              </div>

              <div className="relative pt-0.5">
                <button
                  type="button"
                  className="w-full rounded-full bg-[#E8192C] py-2 text-[9px] font-black text-white shadow-lg shadow-red-600/40"
                >
                  ホームで申込状況を見る
                </button>

                {pointerPhase === "modal_btn" && (
                  <div
                    className="pointer-events-none absolute z-50 transition-all duration-300 ease-out"
                    style={{
                      top: "50%",
                      left: "50%",
                      transform: "translate(-35%, -35%)",
                    }}
                  >
                    <div className="relative">
                      <span className="text-3xl drop-shadow-[0_4px_10px_rgba(0,0,0,0.95)] filter">
                        👆
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────
 * SLIDE 4 DEMO: ポイント画面 〜 QRコード表示 〜 店舗スキャン 〜 おめでとうダイアログ
 * ───────────────────────────────────────────────────────────── */
function PointRedemptionDemo() {
  const [stage, setStage] = useState<"points_home" | "qr_pay" | "congrats">("points_home");
  const [btnClicked, setBtnClicked] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [pointerPhase, setPointerPhase] = useState<"hidden" | "use_qr_btn" | "close_btn">("hidden");

  useEffect(() => {
    let t1: NodeJS.Timeout, t2: NodeJS.Timeout, t3: NodeJS.Timeout, t4: NodeJS.Timeout, t5: NodeJS.Timeout, t6: NodeJS.Timeout;

    const runLoop = () => {
      setStage("points_home");
      setBtnClicked(false);
      setScanning(false);
      setPointerPhase("hidden");

      // 1. 指が「QRでポイントを使う」ボタンに向かって移動
      t1 = setTimeout(() => {
        setPointerPhase("use_qr_btn");
      }, 700);

      // 2. 赤ボタンをタップ！
      t2 = setTimeout(() => {
        setBtnClicked(true);
      }, 1600);

      // 3. QRコード画面(3枚目スクショ)に切り替わりスキャン開始！
      t3 = setTimeout(() => {
        setStage("qr_pay");
        setPointerPhase("hidden");
        setScanning(true);
      }, 2200);

      // 4. スキャン完了後、おめでとうモーダル(4枚目スクショ)表示！
      t4 = setTimeout(() => {
        setScanning(false);
        setStage("congrats");
        setPointerPhase("close_btn");
      }, 4200);

      // 5. モーダルの「確認して閉じる」ボタンタップ
      t5 = setTimeout(() => {
        // action
      }, 5500);

      // 6. ループ再生
      t6 = setTimeout(() => {
        runLoop();
      }, 8200);
    };

    runLoop();

    return () => {
      clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); clearTimeout(t4); clearTimeout(t5); clearTimeout(t6);
    };
  }, []);

  return (
    /* 📱 リアルなスマホ（縦横 9:16 比率 / iPhone風）フレーム構造 */
    <div className="relative w-full max-w-[285px] aspect-[9/16] mx-auto rounded-[38px] border-[7px] border-[color:var(--surface-4)] bg-[color:var(--canvas)] p-3 shadow-2xl overflow-hidden select-none ring-1 ring-[color:rgba(var(--overlay-rgb),0.15)] flex flex-col justify-between">
      {/* 📱 ステータスバー */}
      <div className="w-full flex items-center justify-between px-1.5 pt-0.5 pb-1.5 border-b border-[color:rgba(var(--overlay-rgb),0.05)] z-40 select-none">
        <span className="text-[10px] font-black text-[color:var(--ink)] font-mono tracking-tight">19:06</span>
        <div className="w-16 h-3 bg-black rounded-full flex items-center justify-center border border-white/10 shadow-inner">
          <div className="w-2 h-2 bg-[#111] rounded-full mr-1.5" />
          <div className="w-1 h-1 bg-[#0a1a2f] rounded-full" />
        </div>
        <div className="flex items-center gap-1 text-[9px] font-black text-[color:var(--ink)] font-mono">
          <span className="tracking-tighter text-[9px]">5G</span>
          <span className="text-[8px] opacity-90">📶</span>
          <div className="w-3.5 h-2 rounded-[2px] border border-[color:rgba(var(--overlay-rgb),0.8)] p-[0.5px] flex items-center ml-0.5">
            <div className="h-full w-[75%] bg-emerald-400 rounded-[0.5px]" />
          </div>
        </div>
      </div>

      {/* スマホ画面内部コンテンツ */}
      <div className="relative flex-1 flex flex-col justify-between overflow-hidden pt-1 font-sans">
        {/* STAGE 1: ポイントトップ画面 (添付2枚目のスクショ完全再現) */}
        {stage === "points_home" && (
          <div className="w-full h-full flex flex-col justify-between text-left space-y-2 animate-fadeIn">
            <div className="space-y-1">
              <span className="inline-block rounded-full bg-[#E8192C] px-2 py-0.5 text-[8px] font-black text-white">
                ポイント
              </span>
              <h3 className="text-base font-black text-[color:var(--ink)] tracking-tight">ポイント</h3>
              <p className="text-[8px] text-[color:var(--ink-3)] leading-tight">
                円建ての統一ポイント。最終稼働日から1年で有効期限が更新されます
              </p>
            </div>

            {/* 赤色の「QRでポイントを使う」ボタン (指のターゲット) */}
            <div className="relative">
              <button
                type="button"
                className={`w-full rounded-full bg-[#E8192C] py-2 text-[10px] font-black text-white transition-all duration-200 ${
                  btnClicked ? "bg-red-700 scale-95 shadow-inner" : "shadow-md shadow-red-600/40"
                }`}
              >
                QRでポイントを使う
              </button>

              {/* 👆 指ポインター: 赤ボタンの真上 */}
              {pointerPhase === "use_qr_btn" && (
                <div
                  className="pointer-events-none absolute z-50 transition-all duration-500 ease-out"
                  style={{
                    top: "50%",
                    left: "50%",
                    transform: `translate(-35%, -35%) ${btnClicked ? "scale(0.85)" : "scale(1)"}`,
                  }}
                >
                  <div className="relative">
                    <span className="text-3xl drop-shadow-[0_4px_10px_rgba(0,0,0,0.95)] filter">
                      👆
                    </span>
                    {btnClicked && (
                      <span className="absolute -top-1 left-0 w-8 h-8 rounded-full border-2 border-yellow-400 animate-ping opacity-90" />
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 合計残高カード (50,123 pt) */}
            <div className="rounded-xl border border-white/10 bg-[#161a24] p-2.5 space-y-0.5">
              <div className="text-[8px] font-bold text-red-400">合計残高</div>
              <div className="text-2xl font-black text-white font-mono tracking-tight">
                50,123 <span className="text-xs text-[#9CA3AF] font-sans font-bold">pt</span>
              </div>
            </div>

            {/* 通常 / 特典 2カラムカード */}
            <div className="grid grid-cols-2 gap-1.5">
              <div className="rounded-xl border border-white/10 bg-[#161a24] p-2 space-y-1">
                <span className="inline-block rounded-full bg-red-600 px-1.5 py-0.5 text-[7px] font-black text-white">通常</span>
                <div className="text-[8px] text-[#9CA3AF]">稼働時間やボーナスで獲得</div>
                <div className="text-xs font-black text-white font-mono">50,123 <span className="text-[8px]">pt</span></div>
              </div>
              <div className="rounded-xl border border-purple-500/30 bg-[#181324] p-2 space-y-1">
                <span className="inline-block rounded-full bg-purple-600 px-1.5 py-0.5 text-[7px] font-black text-white">特典</span>
                <div className="text-[8px] text-[#9CA3AF]">条件達成後に確定</div>
                <div className="text-xs font-black text-purple-300 font-mono">0 <span className="text-[8px]">pt</span></div>
              </div>
            </div>

            <div className="border-t border-[color:rgba(var(--overlay-rgb),0.1)] pt-1 text-[9px] font-bold text-[color:var(--ink-3)]">
              ポイント履歴
            </div>
          </div>
        )}

        {/* STAGE 2: QRコード決済画面 ＋ 店舗端末スキャンビーム (添付3枚目のスクショ完全再現) */}
        {stage === "qr_pay" && (
          <div className="w-full h-full flex flex-col justify-between text-left space-y-2 animate-fadeIn relative">
            <div className="space-y-0.5">
              <span className="inline-block rounded-full bg-[#E8192C] px-2 py-0.5 text-[8px] font-black text-white">
                POINT PAY
              </span>
              <h3 className="text-base font-black text-[color:var(--ink)] tracking-tight">ポイントを使う</h3>
              <p className="text-[8px] text-[color:var(--ink-3)]">会計時に、この画面を店舗スタッフへ見せてください。</p>
            </div>

            {/* QR Card Container */}
            <div className="rounded-2xl border border-white/15 bg-[#141822] p-2.5 text-center space-y-2 relative overflow-hidden shadow-xl">
              <div className="flex items-center justify-between text-[8px] font-bold text-[#9CA3AF]">
                <span>利用可能残高</span>
                <span className="font-mono text-white font-bold">taro_poker</span>
              </div>
              <div className="text-xl font-black text-white font-mono">
                50,123 <span className="text-xs font-sans text-[#9CA3AF]">pt</span>
              </div>

              {/* QR Code Container with Red Laser Scan Beam */}
              <div className="relative mx-auto w-36 h-36 bg-white rounded-xl p-2 flex items-center justify-center shadow-md overflow-hidden">
                {/* SVG QR Code Simulation */}
                <div className="w-full h-full bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="black"><path d="M2 2h8v8H2V2zm2 2v4h4V4H4zm8-2h8v8h-8V2zm2 2v4h4V4h-4zM2 14h8v8H2v-8zm2 2v4h4v-4H4zm14 3h2v3h-2v-3zm-4-3h2v2h-2v-2zm2 2h2v2h-2v-2zm-2 2h2v2h-2v-2zm4-2h2v2h-2v-2zm0-4h2v2h-2v-2zm-4 0h2v2h-2v-2z"/></svg>')` }} />

                {/* 🔴 店舗端末のスキャナー・赤レーザービームアニメーション */}
                {scanning && (
                  <div className="absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-red-500 to-transparent shadow-[0_0_12px_#ef4444] animate-scanBeam z-20" />
                )}
              </div>

              <div className="flex items-center justify-between border-t border-white/10 pt-1 text-[8px] font-mono text-[#9CA3AF]">
                <div>受付コード <span className="text-white font-bold tracking-wider">6268 4363</span></div>
                <div>有効期限 <span className="text-red-400 font-bold">02:56</span></div>
              </div>
            </div>

            <div className="rounded-full border border-[color:rgba(var(--overlay-rgb),0.2)] bg-[color:rgba(var(--overlay-rgb),0.05)] py-1.5 text-center text-[8px] font-bold text-[color:var(--ink-2)]">
              QRと受付コードを更新
            </div>
          </div>
        )}

        {/* STAGE 3: おめでとうございます モーダル (添付4枚目のスクショ完全再現) */}
        {stage === "congrats" && (
          <div className="absolute inset-0 z-40 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 animate-fadeIn">
            <div className="w-full rounded-2xl border border-yellow-500/40 bg-[#131722] p-4 text-center space-y-3 shadow-2xl shadow-yellow-500/20 relative">
              {/* トロフィー/クラッカーアイコン */}
              <div className="mx-auto w-11 h-11 rounded-full bg-gradient-to-br from-yellow-400 to-amber-500 flex items-center justify-center text-yellow-950 text-xl font-black shadow-lg shadow-yellow-400/40 animate-bounce">
                🎉
              </div>

              <div className="space-y-1">
                <h4 className="text-xs font-black text-white tracking-tight">
                  おめでとうございます！
                </h4>
                <p className="text-[11px] font-black text-white leading-relaxed">
                  <span className="text-yellow-400 underline decoration-yellow-400 decoration-2 underline-offset-2">
                    デラックスルーム 1泊
                  </span>
                  <br />
                  を獲得しました
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/5 py-1.5 px-2 text-[9px] font-bold text-[#D1D5DB]">
                利用ポイント: <span className="font-mono text-yellow-400 font-black">30,000 pt</span>
              </div>

              {/* Action Button */}
              <div className="relative pt-0.5">
                <button
                  type="button"
                  className="w-full rounded-2xl bg-yellow-400 py-2.5 text-[10px] font-black text-black shadow-lg shadow-yellow-400/30"
                >
                  確認して閉じる
                </button>

                {/* 👆 指ポインター: 「確認して閉じる」ボタンの上 */}
                {pointerPhase === "close_btn" && (
                  <div
                    className="pointer-events-none absolute z-50 transition-all duration-300 ease-out"
                    style={{
                      top: "50%",
                      left: "50%",
                      transform: "translate(-35%, -35%)",
                    }}
                  >
                    <div className="relative">
                      <span className="text-3xl drop-shadow-[0_4px_10px_rgba(0,0,0,0.95)] filter">
                        👆
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────
 * MAIN ONBOARDING FLOW COMPONENT
 * ───────────────────────────────────────────────────────────── */
const ONBOARDING_LANGUAGES = [["zh", "中文"], ["en", "English"], ["ja", "日本語"], ["ko", "한국어"]] as const;

export function OnboardingFlow() {
  const { locale } = useI18n();
  const router = useRouter();
  const { state, setState } = useMockStore();
  const [step, setStep] = useState<number>(1);
  const [selectedBuyins, setSelectedBuyins] = useState<string[]>([]);
  const [selectedRegions, setSelectedRegions] = useState<string[]>(["ソウル", "マカオ"]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const toggleBuyin = (val: string) => {
    setSelectedBuyins((prev) =>
      prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val]
    );
  };

  const toggleRegion = (val: string) => {
    setSelectedRegions((prev) =>
      prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val]
    );
  };

  // 「あとで設定する」で固定初期値を回答済みとして保存しない。
  const handleSkip = () => {
    router.push(signupReturnPath(window.location.search));
  };

  const handleFinish = async () => {
    setIsSubmitting(true);
    setSaveError(null);
    try {
      const result = await submitPlayerSurvey({
        favoriteBuyinRanges: selectedBuyins,
        frequentRegions: selectedRegions,
      });
      // 保存失敗を成功扱いにしない。
      if (!result.success) {
        setSaveError(result.error ?? "保存に失敗しました");
        setIsSubmitting(false);
        return;
      }

      const currentPlayerId = state.auth.role === "player" ? state.auth.playerId : null;
      if (currentPlayerId) {
        setState((prev) => ({
          ...prev,
          players: prev.players.map((p) =>
            p.id === currentPlayerId
              ? {
                  ...p,
                  favoriteBuyinRanges: selectedBuyins,
                  frequentRegions: selectedRegions,
                  onboardingCompleted: true,
                }
              : p
          ),
        }));
      }
    } catch (error: unknown) {
      console.error("[onboarding] submitPlayerSurvey", error);
      setSaveError("保存に失敗しました");
      setIsSubmitting(false);
      return;
    }
    setIsSubmitting(false);
    router.push(signupReturnPath(window.location.search));
  };

  const currentProgress = step === 1 ? 0 : step < 5 ? Math.round((step / 5) * 100) : 100;

  return (
    <div className="min-h-screen bg-black text-white font-sans flex flex-col justify-between p-4 sm:p-6 selection:bg-yellow-400 selection:text-black">
      {/* ── Top Bar ── */}
      {step > 1 && (
        <div className="w-full max-w-md mx-auto pt-2 pb-4">
          <div className="flex items-center justify-between text-xs font-bold mb-2">
            <button
              onClick={() => setStep((prev) => Math.max(1, prev - 1))}
              className="flex items-center gap-1 text-[#9CA3AF] hover:text-white transition-colors"
            >
              <span>‹</span>
              <span>{step < 5 ? "POKER BANANA を知る" : "ホームをカスタマイズ"}</span>
            </button>
            <span className="text-yellow-400 font-mono">{currentProgress}%</span>
          </div>
          <div className="h-1.5 w-full bg-gray-900 rounded-full overflow-hidden">
            <div
              className="h-full bg-yellow-400 transition-all duration-300 rounded-full"
              style={{ width: `${currentProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* ── Main Content Area ── */}
      <div className="flex-1 flex flex-col justify-center items-center max-w-md mx-auto w-full py-6">
        {/* SLIDE 1: Welcome Banner */}
        {step === 1 && (
          <div className="text-center space-y-8 animate-fadeIn">
            {/* Logo */}
            <div className="flex items-center justify-center gap-3">
              <BrandLogo size={56} />
              <span className="text-3xl font-black tracking-tight text-white font-mono">
                POKER BANANA
              </span>
            </div>

            <div className="space-y-4">
              <h1 className="text-[clamp(18px,6.4vw,24px)] sm:text-3xl font-black leading-snug tracking-tight text-white">
                プレイヤーのために作られた
                <br />
                トーナメントプラットフォーム
              </h1>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 gap-4 py-4 border-y border-white/10">
              <div>
                <div className="text-2xl sm:text-3xl font-black text-yellow-400 font-mono">
                  41,792
                </div>
                <div className="text-xs text-[#9CA3AF] font-bold mt-1">登録会員数</div>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-black text-yellow-400 font-mono">
                  1,978
                </div>
                <div className="text-xs text-[#9CA3AF] font-bold mt-1">予約成立数</div>
              </div>
            </div>

            {/* 言語名はネイティブ表記のまま出し、現在の表示言語だけ強調する（繁体字も「中文」扱い）。 */}
            <div className="text-xs text-[#9CA3AF] space-x-2 font-bold" data-no-translate>
              {ONBOARDING_LANGUAGES.flatMap(([code, label], index) => [
                index > 0 ? <span key={`sep-${code}`}>|</span> : null,
                <span key={code} className={code === (locale === "hk" ? "zh" : locale) ? "text-yellow-400 font-black" : undefined}>
                  {label}
                </span>,
              ])}
            </div>

            <button
              onClick={() => setStep(2)}
              className="w-full rounded-2xl bg-yellow-400 py-4 text-base font-black text-black transition-all hover:bg-yellow-300 hover:scale-102 active:scale-98 shadow-xl shadow-yellow-400/25"
            >
              数ステップで始められます
            </button>
          </div>
        )}

        {/* SLIDE 2: 席を選んで稼働開始 */}
        {step === 2 && (
          <div className="w-full space-y-4 animate-fadeIn">
            <div className="text-center space-y-1">
              <h2 className="text-2xl font-black text-white">座席を選んで稼働開始</h2>
              <p className="text-xs text-[#9CA3AF] leading-relaxed font-medium">
                マップからお好きな席を選び、ワンタップで稼働を開始できます
              </p>
            </div>

            <SeatSelectionDemo />

            <button
              onClick={() => setStep(3)}
              className="w-full rounded-2xl bg-yellow-400 py-4 text-base font-black text-black transition-all hover:bg-yellow-300 hover:scale-102 active:scale-98 shadow-xl shadow-yellow-400/25 mt-2"
            >
              次へ
            </button>
          </div>
        )}

        {/* SLIDE 3: イベント・会員限定特典への申し込み */}
        {step === 3 && (
          <div className="w-full space-y-4 animate-fadeIn">
            <div className="text-center space-y-1">
              <h2 className="text-2xl font-black text-white">会員限定特典に申込</h2>
              <p className="text-xs text-[#9CA3AF] leading-relaxed font-medium">
                気になるクラブを選んでワンタップで申し込みを完了できます
              </p>
            </div>

            <PromoApplicationDemo />

            <button
              onClick={() => setStep(4)}
              className="w-full rounded-2xl bg-yellow-400 py-4 text-base font-black text-black transition-all hover:bg-yellow-300 hover:scale-102 active:scale-98 shadow-xl shadow-yellow-400/25 mt-2"
            >
              次へ
            </button>
          </div>
        )}

        {/* SLIDE 4: ポイントで特典をゲット */}
        {step === 4 && (
          <div className="w-full space-y-4 animate-fadeIn">
            <div className="text-center space-y-1">
              <h2 className="text-2xl font-black text-white">ポイントで特典をゲット</h2>
              <p className="text-xs text-[#9CA3AF] leading-relaxed font-medium">
                稼働で貯めたポイントはQRコード決済で簡単に飲食券や宿泊券に交換できます
              </p>
            </div>

            {/* Interactive Demo Player */}
            <PointRedemptionDemo />

            <button
              onClick={() => setStep(5)}
              className="w-full rounded-2xl bg-yellow-400 py-4 text-base font-black text-black transition-all hover:bg-yellow-300 hover:scale-102 active:scale-98 shadow-xl shadow-yellow-400/25 mt-2"
            >
              次へ
            </button>
          </div>
        )}

        {/* SLIDE 5: アンケート (ホームをカスタマイズ) */}
        {step === 5 && (
          <div className="w-full space-y-6 animate-fadeIn">
            <div className="space-y-2">
              <h2 className="text-2xl sm:text-3xl font-black text-white leading-tight">
                どこで、どのくらい打ちますか？
              </h2>
              <p className="text-xs text-[#9CA3AF] leading-relaxed font-medium">
                ご希望に合ったゲームをおすすめします。
              </p>
            </div>

            {/* Q1: よく遊ぶレート（通貨ごと） */}
            <div className="space-y-3">
              <label className="text-xs font-black text-[#D1D5DB] block">
                よく遊ぶレート（ペソ / 台湾ドル）
              </label>
              {STAKE_OPTIONS.map((currency) => (
                <div key={currency.code} className="space-y-2">
                  <p className="text-[11px] font-bold text-[#9CA3AF]">{currency.currencyLabel}</p>
                  <div className="grid grid-cols-3 gap-2">
                    {currency.stakes.map((stake) => {
                      const value = `${currency.code} ${stake}`;
                      const isSelected = selectedBuyins.includes(value);
                      return (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={isSelected}
                          aria-label={value}
                          onClick={() => toggleBuyin(value)}
                          className={`rounded-full border px-3 py-3 text-xs font-bold transition-all text-center tabular-nums ${
                            isSelected
                              ? "border-yellow-400 bg-yellow-400/20 text-yellow-300 shadow-md shadow-yellow-400/10"
                              : "border-white/10 bg-white/5 text-[#9CA3AF] hover:border-white/20 hover:text-white"
                          }`}
                        >
                          {stake}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Q2: よく行く地域 */}
            <div className="space-y-3 pt-2">
              <label className="text-xs font-black text-[#D1D5DB] block">
                よく行く地域
              </label>
              <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto pr-1">
                {REGION_OPTIONS.map((region) => {
                  const isSelected = selectedRegions.includes(region);
                  return (
                    <button
                      key={region}
                      type="button"
                      onClick={() => toggleRegion(region)}
                      className={`rounded-full border px-4 py-2 text-xs font-bold transition-all ${
                        isSelected
                          ? "border-yellow-400 bg-yellow-400/20 text-yellow-300 shadow-md shadow-yellow-400/10"
                          : "border-white/10 bg-white/5 text-[#9CA3AF] hover:border-white/20 hover:text-white"
                      }`}
                    >
                      {region}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-4 space-y-3 text-center">
              {saveError && (
                <p role="alert" className="text-xs font-bold text-red-400">
                  {saveError}
                </p>
              )}
              <button
                onClick={handleFinish}
                disabled={isSubmitting}
                className="w-full rounded-2xl bg-yellow-400 py-4 text-base font-black text-black transition-all hover:bg-yellow-300 hover:scale-102 active:scale-98 shadow-xl shadow-yellow-400/25 disabled:opacity-50"
              >
                {isSubmitting ? "設定保存中..." : "この内容で次へ"}
              </button>

              <button
                type="button"
                onClick={handleSkip}
                className="text-xs text-[#9CA3AF] hover:text-[#D1D5DB] transition-colors font-bold underline"
              >
                あとで設定する
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
