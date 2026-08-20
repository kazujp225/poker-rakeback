"use client";

import { useState } from "react";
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
      // Server Action 送信
      await submitPlayerSurvey({
        favoriteBuyinRanges: selectedBuyins,
        frequentRegions: selectedRegions,
      });

      // Local mock store の現在のプレイヤーデータに回答を反映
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
    <div className="min-h-screen bg-black text-white font-sans flex flex-col justify-between p-4 sm:p-6 selection:bg-emerald-500 selection:text-black">
      {/* ── Top Bar ── */}
      {step > 1 && (
        <div className="w-full max-w-md mx-auto pt-2 pb-4">
          <div className="flex items-center justify-between text-xs font-bold mb-2">
            <button
              onClick={() => setStep((prev) => Math.max(1, prev - 1))}
              className="flex items-center gap-1 text-gray-400 hover:text-white transition-colors"
            >
              <span>‹</span>
              <span>{step < 5 ? "HyperPoker を知る" : "ホームをカスタマイズ"}</span>
            </button>
            <span className="text-emerald-400 font-mono">{currentProgress}%</span>
          </div>
          <div className="h-1.5 w-full bg-gray-900 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-300 rounded-full"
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
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 text-black font-black text-xl shadow-lg shadow-emerald-500/30">
                P
              </span>
              <span className="text-3xl font-black tracking-tight text-white font-mono">
                HyperPoker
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
                <div className="text-2xl sm:text-3xl font-black text-emerald-400 font-mono">
                  41,792
                </div>
                <div className="text-xs text-gray-400 font-bold mt-1">登録会員数</div>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-black text-emerald-400 font-mono">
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
              <span className="text-emerald-400 font-black">日本語</span>
              <span>|</span>
              <span>한국어</span>
            </div>

            <button
              onClick={() => setStep(2)}
              className="w-full rounded-2xl bg-emerald-500 py-4 text-base font-black text-black transition-all hover:bg-emerald-400 hover:scale-102 active:scale-98 shadow-xl shadow-emerald-500/25"
            >
              数ステップで始められます
            </button>
          </div>
        )}

        {/* SLIDE 2: 座席を予約 */}
        {step === 2 && (
          <div className="w-full space-y-6 animate-fadeIn">
            <div className="text-center space-y-2">
              <h2 className="text-2xl font-black text-white">座席を予約</h2>
              <p className="text-xs text-gray-400 leading-relaxed font-medium">
                ワンタップで席を確保し、トーナメントの予定を手軽に管理できます
              </p>
            </div>

            {/* Card Preview */}
            <div className="space-y-3 pt-2">
              <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-2">
                <div className="text-[10px] font-black text-amber-400 flex items-center gap-1">
                  <span>✓ 予約完了 — カウンターでお支払いください</span>
                </div>
                <div className="flex items-center justify-between text-sm font-black text-white">
                  <span>3400 日常限時</span>
                  <span className="text-gray-400 text-xs">4/13</span>
                </div>
                <div className="text-xs text-gray-400 font-medium">王者撲克協會 台北信義店</div>
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-emerald-400 font-black">NT$ 3,400</span>
                  <span className="text-gray-400">18:00 | 👥 1/9</span>
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-2">
                <div className="flex items-center justify-between text-sm font-black text-white">
                  <span>6600 高額場</span>
                  <span className="text-gray-400 text-xs">4/13</span>
                </div>
                <div className="text-xs text-gray-400 font-medium">中山撲克協會 大安店</div>
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-emerald-400 font-black">NT$ 6,600</span>
                  <span className="text-gray-400">21:00 | 👥 0/9</span>
                </div>
              </div>
            </div>

            <button
              onClick={() => setStep(3)}
              className="w-full rounded-2xl bg-emerald-500 py-4 text-base font-black text-black transition-all hover:bg-emerald-400 hover:scale-102 active:scale-98 shadow-xl shadow-emerald-500/25 mt-4"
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
                <span className="text-emerald-400 border-b-2 border-emerald-400 pb-1">情報</span>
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
                  <span className="font-mono font-black text-emerald-400">$3,400</span>
                </div>
              </div>
            </div>

            <button
              onClick={() => setStep(4)}
              className="w-full rounded-2xl bg-emerald-500 py-4 text-base font-black text-black transition-all hover:bg-emerald-400 hover:scale-102 active:scale-98 shadow-xl shadow-emerald-500/25 mt-4"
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
                  <div className="text-sm font-black text-emerald-400 font-mono">+NT$8,200</div>
                  <div className="text-[10px] text-emerald-300 bg-emerald-950/60 px-2 py-0.5 rounded-full inline-block mt-0.5 font-bold">🏆 #2 獲得</div>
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
              className="w-full rounded-2xl bg-emerald-500 py-4 text-base font-black text-black transition-all hover:bg-emerald-400 hover:scale-102 active:scale-98 shadow-xl shadow-emerald-500/25 mt-4"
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
                          ? "border-emerald-500 bg-emerald-500/20 text-emerald-400 shadow-md shadow-emerald-500/10"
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
                          ? "border-emerald-500 bg-emerald-500/20 text-emerald-400 shadow-md shadow-emerald-500/10"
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
                className="w-full rounded-2xl bg-emerald-500 py-4 text-base font-black text-black transition-all hover:bg-emerald-400 hover:scale-102 active:scale-98 shadow-xl shadow-emerald-500/25 disabled:opacity-50"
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
