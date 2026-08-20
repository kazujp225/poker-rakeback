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

function SeatSelectionDemo() {
  const [stage, setStage] = useState<"selecting" | "active">("selecting");
  const [selectedSeat, setSelectedSeat] = useState<number | null>(null);
  const [cursorState, setCursorState] = useState<{ x: number; y: number; click: boolean; opacity: number }>({
    x: 240,
    y: 40,
    click: false,
    opacity: 0,
  });

  useEffect(() => {
    let timer1: NodeJS.Timeout;
    let timer2: NodeJS.Timeout;
    let timer3: NodeJS.Timeout;
    let timer4: NodeJS.Timeout;
    let timer5: NodeJS.Timeout;
    let timer6: NodeJS.Timeout;

    const runLoop = () => {
      setStage("selecting");
      setSelectedSeat(null);
      setCursorState({ x: 240, y: 40, click: false, opacity: 1 });

      // 1. カーソルが #5 席にスムーズ移動
      timer1 = setTimeout(() => {
        setCursorState({ x: 160, y: 220, click: false, opacity: 1 });
      }, 800);

      // 2. #5 席をタップ！
      timer2 = setTimeout(() => {
        setCursorState({ x: 160, y: 220, click: true, opacity: 1 });
        setSelectedSeat(5);
      }, 1600);

      // 3. タップ解除 & カーソルが Start Session ボタンへ移動
      timer3 = setTimeout(() => {
        setCursorState({ x: 160, y: 285, click: false, opacity: 1 });
      }, 2100);

      // 4. Start Session ボタンをタップ！
      timer4 = setTimeout(() => {
        setCursorState({ x: 160, y: 285, click: true, opacity: 1 });
      }, 2800);

      // 5. 稼働中アクティブ画面 (3枚目のスクショ) に切り替え！
      timer5 = setTimeout(() => {
        setStage("active");
        setCursorState({ x: 160, y: 285, click: false, opacity: 0 });
      }, 3300);

      // 6. 7秒後にリセットして最初から繰り返しデモ
      timer6 = setTimeout(() => {
        runLoop();
      }, 7500);
    };

    runLoop();

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
      clearTimeout(timer4);
      clearTimeout(timer5);
      clearTimeout(timer6);
    };
  }, []);

  return (
    <div className="relative w-full max-w-sm mx-auto rounded-3xl border border-white/15 bg-[#0B0E11] p-4 shadow-2xl overflow-hidden min-h-[360px] flex flex-col justify-between select-none">
      {stage === "selecting" ? (
        <div className="relative w-full h-full flex flex-col justify-between space-y-3 animate-fadeIn">
          {/* Header Card (1/2 NL 200 PHP) */}
          <div className="rounded-xl border border-red-900/60 bg-[#12161F] p-3 text-left">
            <div className="text-sm font-black text-white">1/2 NL</div>
            <div className="text-[10px] text-gray-400 font-mono">200 PHP</div>
          </div>

          <div className="text-left text-[11px] font-bold text-red-500 tracking-wide">
            Seat Number *
          </div>

          {/* Oval Poker Table with Seat Nodes */}
          <div className="relative w-full h-44 flex items-center justify-center my-1">
            {/* Table Felt */}
            <div className="w-56 h-28 rounded-[100px] border-4 border-[#1c2e27] bg-[#0d211a] shadow-inner flex items-center justify-center">
              <span className="text-[10px] font-bold text-[#1e3c31] tracking-widest uppercase">
                POKER BANANA
              </span>
            </div>

            {/* Seat Pods */}
            {/* Top row */}
            <div className="absolute top-0 flex gap-10 items-center">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold ${selectedSeat === 9 ? "bg-red-600 text-white ring-2 ring-red-400" : "bg-gray-800/90 text-gray-400 border border-gray-700"}`}>9</div>
              <div className="w-6 h-6 rounded-full flex items-center justify-center text-[9px] font-bold bg-amber-900/80 text-amber-200 border border-amber-600">D</div>
              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold ${selectedSeat === 1 ? "bg-red-600 text-white ring-2 ring-red-400" : "bg-gray-800/90 text-gray-400 border border-gray-700"}`}>1</div>
            </div>

            {/* Left & Right */}
            <div className="absolute left-1 flex flex-col gap-6">
              <div className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold bg-gray-800/90 text-gray-400 border border-gray-700">8</div>
              <div className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold bg-gray-800/90 text-gray-400 border border-gray-700">7</div>
            </div>

            <div className="absolute right-1 flex flex-col gap-6">
              <div className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold bg-gray-800/90 text-gray-400 border border-gray-700">2</div>
              <div className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold bg-gray-800/90 text-gray-400 border border-gray-700">3</div>
            </div>

            {/* Bottom row */}
            <div className="absolute bottom-0 flex gap-6 items-center">
              <div className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold bg-gray-800/90 text-gray-400 border border-gray-700">6</div>
              {/* SEAT #5 (Target) */}
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-black transition-all duration-300 ${
                  selectedSeat === 5
                    ? "bg-red-600 text-white ring-4 ring-red-500/50 scale-110 shadow-lg shadow-red-600/50"
                    : "bg-gray-800 text-gray-300 border border-gray-600"
                }`}
              >
                5
              </div>
              <div className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold bg-gray-800/90 text-gray-400 border border-gray-700">4</div>
            </div>
          </div>

          {/* Start Session Button (2枚目スクショ完全再現) */}
          <button
            type="button"
            className={`w-full rounded-2xl py-3.5 text-sm font-black text-white transition-all duration-200 ${
              selectedSeat === 5
                ? "bg-red-600 shadow-lg shadow-red-600/30 scale-102"
                : "bg-red-600/80 opacity-70"
            }`}
          >
            Start Session
          </button>
        </div>
      ) : (
        /* Active Screen (3枚目のスクショ完全再現) */
        <div className="relative w-full h-full flex flex-col justify-between space-y-4 animate-fadeIn">
          {/* Top Status Card */}
          <div className="rounded-2xl border border-white/20 bg-[#161A22] p-4 text-center relative shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold text-red-400 block text-left">Status</span>
                <span className="inline-block rounded-full bg-red-600 px-2.5 py-0.5 text-[10px] font-black text-white shadow-sm mt-0.5">
                  Active
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-bold text-red-400 block">Seat</span>
                <span className="text-lg font-black text-white font-mono">#5</span>
              </div>
            </div>

            <div className="my-2">
              <span className="text-[10px] text-red-400 font-bold block">Play Time</span>
              <div className="text-3xl font-black text-white font-mono tracking-wider">00:00</div>
              <div className="text-[10px] text-gray-400 mt-0.5 font-medium">Total break 0 minutes</div>
            </div>

            <div className="border-t border-white/10 pt-2 text-[11px] text-gray-300 font-bold space-y-0.5">
              <div>Resorts World Manila ／ Table 01 ／ 1/2 NL</div>
              <div className="text-[9px] text-gray-500 font-mono">Start: 08/20 20:12</div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="space-y-2">
            <div className="w-full rounded-full bg-slate-800/90 py-3 text-xs font-bold text-gray-200 text-center shadow-md">
              take a break
            </div>
            <div className="w-full rounded-full border border-red-600/80 bg-transparent py-2.5 text-xs font-bold text-red-500 text-center">
              end operation
            </div>
          </div>
        </div>
      )}

      {/* Simulated Finger Pointer Cursor */}
      <div
        className="pointer-events-none absolute z-30 transition-all duration-700 ease-out"
        style={{
          left: `${cursorState.x}px`,
          top: `${cursorState.y}px`,
          opacity: cursorState.opacity,
          transform: cursorState.click ? "scale(0.85)" : "scale(1)",
        }}
      >
        <div className="relative">
          <span className="text-2xl drop-shadow-lg filter drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
            👆
          </span>
          {cursorState.click && (
            <span className="absolute -top-1 -left-1 w-8 h-8 rounded-full border-2 border-yellow-400 animate-ping opacity-75" />
          )}
        </div>
      </div>
    </div>
  );
}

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

        {/* SLIDE 3: トーナメント詳細 */}
        {step === 3 && (
          <div className="w-full space-y-6 animate-fadeIn">
            <div className="text-center space-y-2">
              <h2 className="text-2xl font-black text-white">トーナメント詳細</h2>
              <p className="text-xs text-gray-400 leading-relaxed font-medium">
                トーナメント情報、ブラインドストラクチャー、参加者リストをまとめて確認できます
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-4">
              <div className="text-sm font-black text-white">3400 日常限時</div>
              <div className="grid grid-cols-3 gap-2 border-b border-white/10 pb-3 text-xs font-bold text-gray-400 text-center">
                <span>参加状況</span>
                <span>予約リスト</span>
                <span className="text-yellow-400 border-b-2 border-yellow-400 pb-1">情報</span>
              </div>
              <div className="space-y-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-gray-400">開始予定</span>
                  <span className="font-mono font-bold text-white">2026/04/13 18:00</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">クラブ</span>
                  <span className="font-bold text-white">王者撲克協會 台北信義店</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">参加費用</span>
                  <span className="font-mono font-black text-yellow-400">$3,400</span>
                </div>
              </div>
            </div>

            <button
              onClick={() => setStep(4)}
              className="w-full rounded-2xl bg-yellow-400 py-4 text-base font-black text-black transition-all hover:bg-yellow-300 hover:scale-102 active:scale-98 shadow-xl shadow-yellow-400/25 mt-4"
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
