"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useMockStore } from "@/lib/mock-store/provider";
import { submitPlayerSurvey } from "@/lib/actions/players";

const BUYIN_OPTIONS = [
  "3,400 未満",
  "3,400 - 11,000",
  "11,000 - 50,000",
  "50,000 以上",
];

const REGION_OPTIONS = [
  "台北",
  "新北",
  "基隆",
  "桃園",
  "新竹",
  "台中",
  "彰化",
  "雲林",
  "嘉義",
  "台南",
  "高雄",
  "屏東",
  "宜蘭",
  "花蓮",
  "マニラ",
  "ソウル",
  "東京",
  "大阪",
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

      // 1. 指が5番席に向かって出現・到達
      t1 = setTimeout(() => {
        setPointerPhase("seat");
      }, 500);

      // 2. 5番席直上でタップ！(タップした瞬間に5番席が赤く点灯)
      t2 = setTimeout(() => {
        setSeatSelected(true);
      }, 1400);

      // 3. カーソルが下の Start Session ボタンへ移動
      t3 = setTimeout(() => {
        setPointerPhase("button");
      }, 2100);

      // 4. Start Session ボタンをタップ！
      t4 = setTimeout(() => {
        setBtnClicked(true);
      }, 2800);

      // 5. 3枚目スクショのアクティブ稼働画面(Play Time 00:00)へ切り替え！
      t5 = setTimeout(() => {
        setStage("active");
        setPointerPhase("hidden");
      }, 3400);

      // 6. 8秒周期でループ再生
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
    /* 📱 リアルなスマホ（縦横 9:16 比率 / iPhone風）フレーム構造 */
    <div className="relative w-full max-w-[285px] aspect-[9/16] mx-auto rounded-[38px] border-[7px] border-[#222731] bg-[#0b0e11] p-3 shadow-2xl overflow-hidden select-none ring-1 ring-white/15 flex flex-col justify-between">
      {/* 📱 ステータスバー */}
      <div className="w-full flex items-center justify-between px-1.5 pt-0.5 pb-1.5 border-b border-white/5 z-40 select-none">
        <span className="text-[10px] font-black text-white font-mono tracking-tight">19:06</span>
        <div className="w-16 h-3 bg-black rounded-full flex items-center justify-center border border-white/10 shadow-inner">
          <div className="w-2 h-2 bg-[#111] rounded-full mr-1.5" />
          <div className="w-1 h-1 bg-[#0a1a2f] rounded-full" />
        </div>
        <div className="flex items-center gap-1 text-[9px] font-black text-white font-mono">
          <span className="tracking-tighter text-[9px]">5G</span>
          <span className="text-[8px] opacity-90">📶</span>
          <div className="w-3.5 h-2 rounded-[2px] border border-white/80 p-[0.5px] flex items-center ml-0.5">
            <div className="h-full w-[75%] bg-emerald-400 rounded-[0.5px]" />
          </div>
        </div>
      </div>

      {/* スマホ画面内部コンテンツ */}
      <div className="relative flex-1 flex flex-col justify-between overflow-hidden pt-1.5">
        {stage === "selecting" ? (
          <div className="relative w-full h-full flex flex-col justify-between space-y-2 animate-fadeIn">
            {/* Header Card (1/2 NL 200 PHP) */}
            <div className="rounded-xl border border-red-900/60 bg-[#12161F] p-2 text-left">
              <div className="text-xs font-black text-white">1/2 NL</div>
              <div className="text-[9px] text-gray-400 font-mono">200 PHP</div>
            </div>

            <div className="text-left text-[9px] font-bold text-red-500 tracking-wide pl-1">
              Seat Number *
            </div>

            {/* 2枚目スクショ完全再現の小ぶりで綺麗なポーカーテーブル (高さ210px) */}
            <div className="relative w-full h-[210px] rounded-2xl bg-[#0b0e11] p-1 overflow-hidden my-0.5 flex items-center justify-center">
              {/* 中央の楕円テーブルフェルト */}
              <div
                className="absolute rounded-[100%] border border-[#254538] bg-[#0e221b] shadow-xl flex items-center justify-center"
                style={{ top: "20%", left: "16%", width: "68%", height: "60%" }}
              >
                <div className="text-[9px] font-black text-[#1b3d30] tracking-[0.2em] font-mono select-none">
                  POKER BANANA
                </div>
              </div>

              {/* ディーラーボタン D (上部中央) */}
              <div
                className="absolute z-10 -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center text-[8px] font-black bg-[#3a3218] text-[#d4af37] border border-[#6b5821] shadow-md"
                style={{ top: "6%", left: "50%" }}
              >
                D
              </div>

              {/* 2枚目スクショ完全同一配置の 9つの席ノード */}
              {[
                { seatNo: 1, top: 9, left: 68 },
                { seatNo: 2, top: 36, left: 88 },
                { seatNo: 3, top: 66, left: 88 },
                { seatNo: 4, top: 91, left: 72 },
                { seatNo: 5, top: 91, left: 50 }, // Target seat #5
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
                        : "bg-[#161a22] text-gray-300 border border-[#2c3340]"
                    }`}
                    style={{ top: `${seat.top}%`, left: `${seat.left}%` }}
                  >
                    {seat.seatNo}
                  </div>
                );
              })}

              {/* 👆 テーブル領域内での絶対配置：5番席(top: 91%, left: 50%)に100%ピンポイント重なる指ポインター */}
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

            {/* Start Session Button Area */}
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

              {/* 👆 ボタン領域内での絶対配置：Start Sessionボタン中央に100%ピンポイント重なる指ポインター */}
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
          /* Active Screen (3枚目のスクショ完全再現) */
          <div className="relative w-full h-full flex flex-col justify-between space-y-3 animate-fadeIn">
            {/* Top Status Card */}
            <div className="rounded-2xl border border-white/20 bg-[#161A22] p-3.5 text-center relative shadow-xl">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[9px] font-bold text-red-400 block text-left">Status</span>
                  <span className="inline-block rounded-full bg-[#E8192C] px-2.5 py-0.5 text-[9px] font-black text-white shadow-sm mt-0.5">
                    Active
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[9px] font-bold text-red-400 block">Seat</span>
                  <span className="text-base font-black text-white font-mono">#5</span>
                </div>
              </div>

              <div className="my-2">
                <span className="text-[9px] text-red-400 font-bold block">Play Time</span>
                <div className="text-2xl font-black text-white font-mono tracking-wider">00:00</div>
                <div className="text-[9px] text-gray-400 mt-0.5 font-medium">Total break 0 minutes</div>
              </div>

              <div className="border-t border-white/10 pt-2 text-[10px] text-gray-300 font-bold space-y-0.5">
                <div>Resorts World Manila ／ Table 01 ／ 1/2 NL</div>
                <div className="text-[8px] text-gray-500 font-mono">Start: 08/20 20:12</div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2">
              <div className="w-full rounded-full bg-slate-800/90 py-2.5 text-[11px] font-bold text-gray-200 text-center shadow-md">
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

      // 1. 指が Metro Card Club カードに向かって移動
      t1 = setTimeout(() => {
        setPointerPhase("card");
      }, 600);

      // 2. Metro Card Club カードをタップ！
      t2 = setTimeout(() => {
        setMcClicked(true);
      }, 1500);

      // 3. モーダル画面(3枚目スクショ)に切り替え！
      t3 = setTimeout(() => {
        setStage("completed");
        setPointerPhase("modal_btn");
      }, 2100);

      // 4. モーダルの「ホームで申込状況を見る」ボタンをタップ！
      t4 = setTimeout(() => {
        // action
      }, 3000);

      // 5. ループ再生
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
    /* 📱 リアルなスマホ（縦横 9:16 比率 / iPhone風）フレーム構造 */
    <div className="relative w-full max-w-[285px] aspect-[9/16] mx-auto rounded-[38px] border-[7px] border-[#222731] bg-[#0b0e11] p-3 shadow-2xl overflow-hidden select-none ring-1 ring-white/15 flex flex-col justify-between">
      {/* 📱 ステータスバー */}
      <div className="w-full flex items-center justify-between px-1.5 pt-0.5 pb-1.5 border-b border-white/5 z-40 select-none">
        <span className="text-[10px] font-black text-white font-mono tracking-tight">19:06</span>
        <div className="w-16 h-3 bg-black rounded-full flex items-center justify-center border border-white/10 shadow-inner">
          <div className="w-2 h-2 bg-[#111] rounded-full mr-1.5" />
          <div className="w-1 h-1 bg-[#0a1a2f] rounded-full" />
        </div>
        <div className="flex items-center gap-1 text-[9px] font-black text-white font-mono">
          <span className="tracking-tighter text-[9px]">5G</span>
          <span className="text-[8px] opacity-90">📶</span>
          <div className="w-3.5 h-2 rounded-[2px] border border-white/80 p-[0.5px] flex items-center ml-0.5">
            <div className="h-full w-[75%] bg-emerald-400 rounded-[0.5px]" />
          </div>
        </div>
      </div>

      {/* スマホ画面内部コンテンツ */}
      <div className="relative flex-1 flex flex-col justify-between overflow-hidden pt-1 font-sans">
        {/* 2枚目のスクショ画面完全再現 */}
        <div className="w-full h-full flex flex-col justify-between text-left space-y-2">
          {/* Header */}
          <div className="flex items-center justify-between pt-1">
            <h3 className="text-xs font-black text-white tracking-tight">準備はできましたか？</h3>
            <span className="text-xs text-gray-400">🔔</span>
          </div>

          {/* Banner Card */}
          <div className="rounded-xl bg-[#1a170f] border border-yellow-500/20 p-2 space-y-1">
            <div className="flex items-center gap-1.5">
              <span className="w-4 h-4 rounded bg-yellow-400 text-black text-[8px] font-black flex items-center justify-center">PB</span>
              <span className="text-[9px] font-bold text-yellow-300">PokerBanana</span>
            </div>
            <div className="text-[11px] font-black text-white">今夜の予定を先に確認</div>
            <div className="text-[8px] text-gray-400">トーナメント・イベント・配信を一覧でチェック</div>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1">
            <span className="rounded-full border border-yellow-400/50 bg-yellow-400/10 px-2 py-0.5 text-[8px] font-bold text-yellow-300">すべて</span>
            <span className="ml-auto text-[10px] text-gray-400">🔍</span>
          </div>

          {/* Venue Cards Grid (2枚目スクショ) */}
          <div className="grid grid-cols-2 gap-1.5 relative">
            {/* 1. Metro Card Club (指ポインターのターゲット) */}
            <div
              className={`rounded-xl border p-1.5 space-y-1 transition-all duration-200 relative ${
                mcClicked
                  ? "border-yellow-400 bg-yellow-500/20 scale-95 shadow-lg shadow-yellow-400/30"
                  : "border-white/10 bg-[#161a22]"
              }`}
            >
              <div className="w-full h-11 rounded-lg bg-gradient-to-br from-amber-900/80 to-amber-950 flex items-end p-1 relative overflow-hidden">
                <span className="absolute top-1 right-1 bg-emerald-500/80 text-[7px] font-black text-black px-1 rounded-full">● LIVE</span>
                <span className="w-4 h-4 rounded bg-yellow-400 text-black text-[8px] font-black flex items-center justify-center shadow">MC</span>
              </div>
              <div className="text-[9px] font-black text-white truncate">Metro Card Club</div>
              <div className="text-[7px] text-gray-400 flex items-center gap-0.5">
                <span>🇵🇭</span>
                <span>Makati, Manila</span>
              </div>
              <div className="inline-block text-[7px] font-bold text-yellow-400 bg-yellow-400/10 border border-yellow-400/30 px-1 py-0.5 rounded">
                12 Tables
              </div>

              {/* 👆 指ポインター: Metro Card Club の真上 */}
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

            {/* 2. Solaire Poker Room */}
            <div className="rounded-xl border border-white/10 bg-[#161a22] p-1.5 space-y-1 opacity-80">
              <div className="w-full h-11 rounded-lg bg-gradient-to-br from-blue-900/60 to-purple-950 flex items-end p-1 relative overflow-hidden">
                <span className="w-4 h-4 rounded bg-yellow-400 text-black text-[8px] font-black flex items-center justify-center shadow">SL</span>
              </div>
              <div className="text-[9px] font-black text-white truncate">Solaire Poker Room</div>
              <div className="text-[7px] text-gray-400 flex items-center gap-0.5">
                <span>🇵🇭</span>
                <span>Parañaque, Manila</span>
              </div>
              <div className="inline-block text-[7px] font-bold text-yellow-400 bg-yellow-400/10 border border-yellow-400/30 px-1 py-0.5 rounded">
                18 Tables
              </div>
            </div>
          </div>

          {/* Bottom Bar Controls (2枚目スクショ) */}
          <div className="flex items-center justify-between border-t border-white/10 pt-1 text-[8px] text-gray-400">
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

        {/* 3枚目のスクショ画面完全再現 (申し込みが完了しました モーダル) */}
        {stage === "completed" && (
          <div className="absolute inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2.5 animate-fadeIn">
            <div className="w-full rounded-2xl border border-white/15 bg-[#171B22] p-3 text-center space-y-2.5 shadow-2xl relative">
              <div className="flex items-center justify-between text-[11px] font-bold text-white border-b border-white/10 pb-1.5">
                <span>申し込みが完了しました</span>
                <span className="text-gray-400 text-xs">✕</span>
              </div>

              {/* Red Circle Check Icon */}
              <div className="mx-auto w-9 h-9 rounded-full bg-red-950/80 border border-red-600/60 flex items-center justify-center text-red-500 text-base font-black shadow-lg">
                ✓
              </div>

              <div className="space-y-1">
                <h4 className="text-[11px] font-black text-white leading-snug">
                  プロモーションへの申し込みを受け付けました。
                </h4>
                <p className="text-[8px] text-gray-400 leading-relaxed font-medium">
                  管理者が内容を確認します。承認状況はプレイヤーホームから確認できます。
                </p>
              </div>

              {/* Action Button */}
              <div className="relative pt-0.5">
                <button
                  type="button"
                  className="w-full rounded-full bg-[#E8192C] py-2 text-[9px] font-black text-white shadow-lg shadow-red-600/40"
                >
                  ホームで申込状況を見る
                </button>

                {/* 👆 指ポインター: モーダルボタンの真上 */}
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
 * MAIN ONBOARDING FLOW COMPONENT
 * ───────────────────────────────────────────────────────────── */
export function OnboardingFlow() {
  const router = useRouter();
  const { state, setState } = useMockStore();
  const [step, setStep] = useState<number>(1);
  const [selectedBuyins, setSelectedBuyins] = useState<string[]>(["3,400 - 11,000"]);
  const [selectedRegions, setSelectedRegions] = useState<string[]>(["台北", "マニラ"]);
  const [isSubmitting, setIsSubmitting] = useState(false);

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

  const handleFinish = async () => {
    setIsSubmitting(true);
    try {
      await submitPlayerSurvey({
        favoriteBuyinRanges: selectedBuyins,
        frequentRegions: selectedRegions,
      });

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
    } catch {
      // ignore
    } finally {
      setIsSubmitting(false);
      router.push("/player/home");
    }
  };

  const currentProgress = step === 1 ? 0 : step < 5 ? 14 : 29;

  return (
    <div className="min-h-screen bg-black text-white font-sans flex flex-col justify-between p-4 sm:p-6 selection:bg-yellow-400 selection:text-black">
      {/* ── Top Bar ── */}
      {step > 1 && (
        <div className="w-full max-w-md mx-auto pt-2 pb-4">
          <div className="flex items-center justify-between text-xs font-bold mb-2">
            <button
              onClick={() => setStep((prev) => Math.max(1, prev - 1))}
              className="flex items-center gap-1 text-gray-400 hover:text-white transition-colors"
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
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-yellow-400 text-black font-black text-xl shadow-lg shadow-yellow-400/30">
                PB
              </span>
              <span className="text-3xl font-black tracking-tight text-white font-mono">
                POKER BANANA
              </span>
            </div>

            <div className="space-y-4">
              <h1 className="text-2xl sm:text-3xl font-black leading-snug tracking-tight text-white">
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
                <div className="text-xs text-gray-400 font-bold mt-1">登録会員数</div>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-black text-yellow-400 font-mono">
                  1,978
                </div>
                <div className="text-xs text-gray-400 font-bold mt-1">予約成立数</div>
              </div>
            </div>

            <div className="text-xs text-gray-500 space-x-2 font-bold">
              <span>中文</span>
              <span>|</span>
              <span>English</span>
              <span>|</span>
              <span className="text-yellow-400 font-black">日本語</span>
              <span>|</span>
              <span>한국어</span>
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
              <p className="text-xs text-gray-400 leading-relaxed font-medium">
                マップからお好きな席を選び、ワンタップで稼働を開始できます
              </p>
            </div>

            {/* Interactive Demo Player */}
            <SeatSelectionDemo />

            <button
              onClick={() => setStep(3)}
              className="w-full rounded-2xl bg-yellow-400 py-4 text-base font-black text-black transition-all hover:bg-yellow-300 hover:scale-102 active:scale-98 shadow-xl shadow-yellow-400/25 mt-2"
            >
              次へ
            </button>
          </div>
        )}

        {/* SLIDE 3: イベント・プロモーションへの申し込み */}
        {step === 3 && (
          <div className="w-full space-y-4 animate-fadeIn">
            <div className="text-center space-y-1">
              <h2 className="text-2xl font-black text-white">プロモーションに申込</h2>
              <p className="text-xs text-gray-400 leading-relaxed font-medium">
                気になるクラブを選んでワンタップで申し込みを完了できます
              </p>
            </div>

            {/* Interactive Demo Player (2枚目〜3枚目スクショ) */}
            <PromoApplicationDemo />

            <button
              onClick={() => setStep(4)}
              className="w-full rounded-2xl bg-yellow-400 py-4 text-base font-black text-black transition-all hover:bg-yellow-300 hover:scale-102 active:scale-98 shadow-xl shadow-yellow-400/25 mt-2"
            >
              次へ
            </button>
          </div>
        )}

        {/* SLIDE 4: 戦績をチェック */}
        {step === 4 && (
          <div className="w-full space-y-6 animate-fadeIn">
            <div className="text-center space-y-2">
              <h2 className="text-2xl font-black text-white">戦績をチェック</h2>
              <p className="text-xs text-gray-400 leading-relaxed font-medium">
                トーナメントの履歴と1戦ごとの収支を一目で確認できます
              </p>
            </div>

            <div className="space-y-3">
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 flex items-center justify-between">
                <div>
                  <div className="text-xs font-black text-white">NLH $3,400 日常限時</div>
                  <div className="text-[10px] text-gray-400">王者撲克協會 台北信義店</div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-black text-yellow-400 font-mono">+NT$8,200</div>
                  <div className="text-[10px] text-yellow-300 bg-yellow-950/60 px-2 py-0.5 rounded-full inline-block mt-0.5 font-bold">🏆 #2 獲得</div>
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 flex items-center justify-between">
                <div>
                  <div className="text-xs font-black text-white">PLO $6,600</div>
                  <div className="text-[10px] text-gray-400">中山撲克協會 大安店</div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-black text-red-400 font-mono">-NT$6,600</div>
                </div>
              </div>
            </div>

            <button
              onClick={() => setStep(5)}
              className="w-full rounded-2xl bg-yellow-400 py-4 text-base font-black text-black transition-all hover:bg-yellow-300 hover:scale-102 active:scale-98 shadow-xl shadow-yellow-400/25 mt-4"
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
              <p className="text-xs text-gray-400 leading-relaxed font-medium">
                ご希望に合ったゲームをおすすめします。
              </p>
            </div>

            {/* Q1: よく参加する参加費 */}
            <div className="space-y-3">
              <label className="text-xs font-black text-gray-300 block">
                よく参加する参加費（NT$ / 円）
              </label>
              <div className="grid grid-cols-2 gap-2">
                {BUYIN_OPTIONS.map((opt) => {
                  const isSelected = selectedBuyins.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => toggleBuyin(opt)}
                      className={`rounded-full border px-4 py-3 text-xs font-bold transition-all text-center ${
                        isSelected
                          ? "border-yellow-400 bg-yellow-400/20 text-yellow-300 shadow-md shadow-yellow-400/10"
                          : "border-white/10 bg-white/5 text-gray-400 hover:border-white/20 hover:text-white"
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Q2: よく行く地域 */}
            <div className="space-y-3 pt-2">
              <label className="text-xs font-black text-gray-300 block">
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
                          : "border-white/10 bg-white/5 text-gray-400 hover:border-white/20 hover:text-white"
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
              <button
                onClick={handleFinish}
                disabled={isSubmitting}
                className="w-full rounded-2xl bg-yellow-400 py-4 text-base font-black text-black transition-all hover:bg-yellow-300 hover:scale-102 active:scale-98 shadow-xl shadow-yellow-400/25 disabled:opacity-50"
              >
                {isSubmitting ? "設定保存中..." : "この内容で次へ"}
              </button>

              <button
                type="button"
                onClick={handleFinish}
                className="text-xs text-gray-500 hover:text-gray-300 transition-colors font-bold underline"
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
