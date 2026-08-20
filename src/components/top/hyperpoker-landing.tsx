"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { LanguageMenu } from "@/components/language-menu";
import { useAuth } from "@/lib/hooks/use-auth";
import { INK, BORDER, headingEn } from "@/lib/theme";

// アクセントカラー（ポーカーイエロー ＆ ポーカーバナナピンク）
const YELLOW = "#FACC15";
const YELLOW_MUTED = "rgba(250, 204, 21, 0.15)";
const PINK = "#E8192C";

// カウントアップ数値コンポーネント (アニメーション ＆ リアルタイム微増エフェクト)
function CountUpNumber({ endValue, incrementInterval = 4000 }: { endValue: number; incrementInterval?: number }) {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    let start = 0;
    const duration = 1500;
    const stepTime = 30;
    const steps = duration / stepTime;
    const increment = endValue / steps;

    const timer = setInterval(() => {
      start += increment;
      if (start >= endValue) {
        setDisplayValue(endValue);
        clearInterval(timer);
      } else {
        setDisplayValue(Math.floor(start));
      }
    }, stepTime);

    return () => clearInterval(timer);
  }, [endValue]);

  // リアルタイム動的カウントアップエフェクト
  useEffect(() => {
    const liveTimer = setInterval(() => {
      setDisplayValue((prev) => prev + Math.floor(Math.random() * 3) + 1);
    }, incrementInterval);
    return () => clearInterval(liveTimer);
  }, [incrementInterval]);

  return <span>{displayValue.toLocaleString()}</span>;
}

// モックの大会/稼働セッションデータ (HyperPokerスタイル)
const UPCOMING_GAMES = [
  {
    id: "g1",
    city: "マニラ",
    time: "今日 16:30",
    title: "[限時錦標賽] 2/5 NLH 特別集計",
    room: "Metro Card Club マニラ店",
    reserved: 14,
    capacity: 20,
    buyin: "50/100 PHP",
    tag: "NOW OPEN",
  },
  {
    id: "g2",
    city: "マニラ",
    time: "今日 17:00",
    title: "Solaire High Rollers 5/10",
    room: "Solaire Resort Poker Room",
    reserved: 8,
    capacity: 10,
    buyin: "100/200 PHP",
    tag: "NOW OPEN",
  },
  {
    id: "g3",
    city: "ソウル",
    time: "今日 18:00",
    title: "Paradise Walkerhill 特設デイリー",
    room: "Paradise Walkerhill ソウル",
    reserved: 11,
    capacity: 18,
    buyin: "1,000/2,000 KRW",
    tag: "人気",
  },
  {
    id: "g4",
    city: "台北",
    time: "今日 19:30",
    title: "6BET Poker Club 11,000 GTD",
    room: "6BET Poker Club 台北大巨蛋店",
    reserved: 18,
    capacity: 20,
    buyin: "11,000 TWD",
    tag: "保底10萬",
  },
  {
    id: "g5",
    city: "マニラ",
    time: "今日 20:00",
    title: "Resorts World Manila NLH 100/200",
    room: "Resorts World Manila",
    reserved: 6,
    capacity: 9,
    buyin: "100/200 PHP",
    tag: "締切間近",
  },
  {
    id: "g6",
    city: "台北",
    time: "今日 21:15",
    title: "Win Win Poker 旗艦館 ナイトサテライト",
    room: "Win Win Poker 旗艦館",
    reserved: 4,
    capacity: 10,
    buyin: "3,400 TWD",
    tag: "NOW OPEN",
  },
];

// LIVE NOW 進行中卓ボードデータ
const LIVE_TABLES = [
  {
    id: "l1",
    room: "Metro Card Club マニラ店",
    title: "2/5 NL Cash Table #3",
    level: "レベル 4",
    timeRemaining: "00:14:22",
    cards: ["2♦", "3♥", "A♦", "8♥", "8♣"],
    players: "9人",
  },
  {
    id: "l2",
    room: "Solaire Resort Poker Room",
    title: "5/10 Deepstack Cash #1",
    level: "レベル 2",
    timeRemaining: "01:06:48",
    cards: ["3♠", "9♥", "8♦", "4♥", "Q♠"],
    players: "7人",
  },
  {
    id: "l3",
    room: "Paradise Walkerhill",
    title: "1,000/2,000 KRW Table #5",
    level: "レベル 3",
    timeRemaining: "00:45:10",
    cards: ["9♣", "Q♥", "2♦", "3♦", "T♠"],
    players: "8人",
  },
  {
    id: "l4",
    room: "6BET Poker Club 台北店",
    title: "33,000 TWD ハイローラー",
    level: "レベル 5",
    timeRemaining: "01:39:29",
    cards: ["A♠", "K♣", "Q♥", "J♦", "T♠"],
    players: "9人",
  },
  {
    id: "l5",
    room: "Win Win Poker 旗艦館",
    title: "10,000 GTD Final Table",
    level: "レベル 7",
    timeRemaining: "00:22:15",
    cards: ["K♦", "K♠", "7♣", "2♥", "A♣"],
    players: "6人",
  },
];

// 提携パートナー
const PARTNERS = [
  "Metro Card Club",
  "Solaire Resort",
  "Resorts World Manila",
  "Paradise Walkerhill",
  "6BET Poker Club",
  "Win Win Poker",
  "Showcard Taiwan",
  "POKER QUEST",
  "Hero Poker",
  "ABC Poker Club",
];

// FAQアコーディオンデータ
const FAQS = [
  {
    q: "POKER BANANA とは何ですか？",
    a: "アジア最大級のライブポーカー・プラットフォームです。提携しているポーカールームの卓状況、予約、稼働チェックイン、ポイント獲得をスマートフォン1つでリアルタイムに管理・完結できます。",
  },
  {
    q: "台湾やフィリピンでポーカーの稼働や大会に参加するには？予約はどうしますか？",
    a: "会員登録後、都市や店舗を選んでオンラインで約10秒で予約・申込が完了します。現地会場ではQRコードチェックインでそのままスムーズに着席できます。",
  },
  {
    q: "プレイヤーの利用手数料はかかりますか？",
    a: "基本機能（大会・卓予約、稼働追跡、ポイント獲得、戦績記録）はプレイヤーはすべて無料でご利用いただけます。",
  },
  {
    q: "稼働時間に応じたポイントや還元はどのように計算・反映されますか？",
    a: "チェックイン後の実プレイ時間（休憩時間を除く）が自動集計され、対象店舗の還元率や適用中のプロモーションに応じてリアルタイムにアカウントへポイントが加算されます。",
  },
];

export function HyperPokerLanding() {
  const { user } = useAuth();
  const [selectedCity, setSelectedCity] = useState("すべて");
  const [selectedDate, setSelectedDate] = useState("今日");
  const [selectedBuyin, setSelectedBuyin] = useState("指定なし");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // フィルタリング処理
  const filteredGames = UPCOMING_GAMES.filter((game) => {
    if (selectedCity !== "すべて" && game.city !== selectedCity) return false;
    return true;
  });

  return (
    <div className="min-h-screen bg-[#0B0E11] text-[#E5E7EB] font-sans selection:bg-yellow-500 selection:text-black">
      {/* ─── 1. TOP HEADER ─── */}
      <header className="sticky top-0 z-50 border-b backdrop-blur-md bg-[#0B0E11]/90" style={{ borderColor: BORDER }}>
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          {/* LOGO */}
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full text-[10px] font-black tracking-widest text-black shadow-lg shadow-yellow-500/20" style={{ background: YELLOW }}>
              PB
            </span>
            <div>
              <div className="text-[9px] font-black tracking-[0.2em] text-[#FACC15]">
                POKER BANANA
              </div>
              <div className="text-base font-extrabold tracking-tight text-white" style={headingEn}>
                POKER BANANA PLATFORM
              </div>
            </div>
          </Link>

          {/* RIGHT ACTIONS */}
          <div className="flex items-center gap-3">
            <LanguageMenu />
            {user ? (
              <Link
                href={
                  user.role === "admin"
                    ? "/admin/dashboard"
                    : user.role === "shop_staff"
                    ? "/shop/dashboard"
                    : "/player/home"
                }
                className="rounded-full px-5 py-2 text-xs font-bold text-black transition-transform hover:scale-105 shadow-md shadow-yellow-500/20"
                style={{ background: YELLOW }}
              >
                マイページへ
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden rounded-full border px-4 py-1.5 text-xs font-bold transition-all hover:bg-white/10 sm:block"
                  style={{ borderColor: BORDER, color: INK }}
                >
                  LOGIN / ログイン
                </Link>
                <Link
                  href="/signup"
                  className="rounded-full px-5 py-2 text-xs font-black text-black transition-transform hover:scale-105 shadow-md shadow-yellow-500/20"
                  style={{ background: YELLOW }}
                >
                  SIGN UP / 新規登録
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ─── 2. HERO SECTION WITH CASINO BG ─── */}
      <section className="relative overflow-hidden border-b py-16 lg:py-24" style={{ borderColor: BORDER }}>
        {/* 背景高画質カジノ画像 ＋ ネオンオーバーレイ */}
        <div className="absolute inset-0 z-0 opacity-25">
          <Image
            src="/images/poker_hero_bg.png"
            alt="Poker Room Background"
            fill
            priority
            className="object-cover object-center filter blur-[1px] brightness-90"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0B0E11]/80 via-[#0B0E11]/90 to-[#0B0E11]" />
        </div>

        {/* 背景ネオン発光エフェクト */}
        <div className="pointer-events-none absolute -top-40 left-1/2 h-[500px] w-[500px] -translate-x-1/2 rounded-full bg-yellow-500/15 blur-[140px]" />

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center">
            <div className="inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-[11px] font-black tracking-widest shadow-lg shadow-yellow-500/10" style={{ borderColor: "rgba(250, 204, 21, 0.4)", background: YELLOW_MUTED, color: YELLOW }}>
              <span className="h-2 w-2 rounded-full bg-yellow-400 animate-pulse" />
              アジア最大のライブポーカー・プラットフォーム
            </div>

            <h1 className="mt-6 text-3xl font-black tracking-tight sm:text-5xl lg:text-6xl text-white drop-shadow-md">
              今すぐ予約 テキサスホールデムのクラブ大会
            </h1>

            <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-gray-300 sm:text-base">
              都市・日付・バイイン帯を選べば、いま予約できる大会がすぐに表示。
              スマホからオンラインで10秒で席を確保、会場ではそのまま着席できます。
            </p>
          </div>

          {/* 検索フィルターボックス */}
          <div className="mt-10 rounded-2xl border p-4 sm:p-6 backdrop-blur-xl shadow-2xl shadow-yellow-500/10 transition-all hover:border-yellow-400/60" style={{ borderColor: `${YELLOW}55`, background: "rgba(20, 23, 28, 0.88)" }}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                  都市
                </label>
                <select
                  value={selectedCity}
                  onChange={(e) => setSelectedCity(e.target.value)}
                  className="w-full rounded-xl border bg-black/70 px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-yellow-400"
                  style={{ borderColor: BORDER }}
                >
                  <option value="すべて">すべて (全エリア)</option>
                  <option value="マニラ">マニラ (フィリピン)</option>
                  <option value="台北">台北 (台湾)</option>
                  <option value="ソウル">ソウル (韓国)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                  日付
                </label>
                <select
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full rounded-xl border bg-black/70 px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-yellow-400"
                  style={{ borderColor: BORDER }}
                >
                  <option value="今日">今日</option>
                  <option value="明日">明日</option>
                  <option value="今週末">今週末</option>
                  <option value="指定なし">指定なし</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                  バイイン / レート
                </label>
                <select
                  value={selectedBuyin}
                  onChange={(e) => setSelectedBuyin(e.target.value)}
                  className="w-full rounded-xl border bg-black/70 px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-yellow-400"
                  style={{ borderColor: BORDER }}
                >
                  <option value="指定なし">指定なし</option>
                  <option value="low">低レート (50/100 PHP〜)</option>
                  <option value="mid">中レート (100/200 PHP〜)</option>
                  <option value="high">高レート (High Roller)</option>
                </select>
              </div>

              <div className="flex items-end">
                <button
                  type="button"
                  className="w-full rounded-xl py-3 text-xs font-black text-black transition-all hover:brightness-110 active:scale-95 shadow-lg shadow-yellow-500/25"
                  style={{ background: YELLOW }}
                >
                  検索する ({filteredGames.length}件)
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── 3. 無限横スクロール PARTNERS MARQUEE TICKER ─── */}
      <section className="py-6 border-b overflow-hidden bg-black/40" style={{ borderColor: BORDER }}>
        <div className="flex items-center gap-2 px-6 mb-3">
          <span className="text-[10px] font-black tracking-widest text-[#FACC15]">PARTNER CLUBS</span>
          <span className="h-px flex-1 bg-white/10" />
        </div>
        <div className="relative flex overflow-x-hidden">
          <div className="animate-marquee flex items-center gap-6 whitespace-nowrap py-2">
            {[...PARTNERS, ...PARTNERS].map((p, i) => (
              <span key={i} className="inline-flex items-center gap-2 rounded-xl border px-5 py-2 text-xs font-extrabold text-white shadow-sm transition-all hover:border-yellow-400/60" style={{ borderColor: BORDER, background: "rgba(20,23,28,0.85)" }}>
                <span className="text-yellow-400">♠️</span>
                <span>{p}</span>
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ─── 4. LIVE NOW 進行中卓ボード (無限横スライド MARQUEE) ─── */}
      <section className="py-12 border-b overflow-hidden" style={{ borderColor: BORDER }}>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 mb-6">
          <div className="flex items-center gap-3">
            <span className="flex h-3 w-3 rounded-full bg-emerald-400 animate-ping" />
            <div>
              <p className="text-[10px] font-black tracking-widest text-emerald-400">LIVE NOW · 進行中</p>
              <h2 className="text-xl font-black text-white sm:text-2xl mt-0.5">
                いま進行中の大会・卓リアルタイムボード (自動スライド中)
              </h2>
            </div>
          </div>
        </div>

        {/* 無限横スライド Marquee 演出 */}
        <div className="relative flex overflow-x-hidden">
          <div className="animate-marquee flex items-center gap-4 py-2">
            {[...LIVE_TABLES, ...LIVE_TABLES].map((table, idx) => (
              <div key={idx} className="w-72 shrink-0 rounded-2xl border p-4 space-y-3 shadow-md transition-all hover:border-emerald-500/50 hover:scale-102" style={{ borderColor: `${BORDER}aa`, background: "rgba(15, 18, 22, 0.95)" }}>
                <div className="text-[11px] font-bold text-yellow-400 truncate">{table.room}</div>
                <div className="text-sm font-black text-white truncate">{table.title}</div>
                <div className="flex items-center justify-between text-xs text-gray-400">
                  <span>{table.level}</span>
                  <span className="font-mono text-emerald-400 font-bold">{table.timeRemaining}</span>
                </div>

                {/* ボードカード表示演出 */}
                <div className="flex gap-1.5 pt-1 justify-center">
                  {table.cards.map((card, cIdx) => (
                    <span key={cIdx} className="rounded border px-1.5 py-1 text-xs font-black bg-gradient-to-b from-white to-gray-200 text-black font-mono shadow-md">
                      {card}
                    </span>
                  ))}
                </div>

                <div className="text-right text-[11px] font-bold text-gray-400">
                  着席: <span className="text-white font-black">{table.players}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── 5. REAL-TIME STATS (動的カウントアップエフェクト) ─── */}
      <section className="py-14 border-b relative overflow-hidden" style={{ borderColor: BORDER, background: "rgba(250, 204, 21, 0.02)" }}>
        <div className="pointer-events-none absolute top-1/2 left-1/2 h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-yellow-500/10 blur-[100px]" />

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center mb-10">
            <p className="text-[10px] font-black tracking-widest text-[#FACC15]">REAL-TIME · リアルタイム指標</p>
            <h2 className="mt-1 text-2xl font-black text-white sm:text-3xl">
              成長し続けるポーカーネットワーク
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              { num: 41788, label: "プラットフォーム利用者数" },
              { num: 1972, label: "予約成立した大会数" },
              { num: 27227, label: "累計予約回数" },
              { num: 8266800, label: "節約できた待ち時間（秒）" },
            ].map((stat, i) => (
              <div key={i} className="rounded-2xl border p-6 text-center shadow-lg transition-all hover:border-yellow-400/50 hover:shadow-yellow-500/10" style={{ borderColor: BORDER, background: "rgba(20, 23, 28, 0.75)" }}>
                <div className="text-2xl font-black text-[#FACC15] sm:text-4xl tabular-nums tracking-tight drop-shadow">
                  <CountUpNumber endValue={stat.num} />
                </div>
                <div className="mt-2 text-xs font-bold text-gray-400">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── 6. UPCOMING TOURNAMENTS & CLUBS (検索結果グリッド) ─── */}
      <section className="py-14 border-b" style={{ borderColor: BORDER }}>
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <div className="text-[10px] font-black tracking-widest text-[#FACC15]">
                CLUB / TOURNAMENT SEARCH
              </div>
              <h2 className="text-xl font-black text-white sm:text-2xl mt-1">
                クラブ / 大会名一覧 ({filteredGames.length}件)
              </h2>
            </div>
            <span className="text-xs text-gray-400 font-bold">
              すべて · 今日 · 38件
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredGames.map((game) => (
              <div
                key={game.id}
                className="group relative overflow-hidden rounded-2xl border p-5 transition-all hover:border-yellow-400/60 hover:shadow-xl hover:shadow-yellow-500/5 hover:-translate-y-0.5"
                style={{ borderColor: BORDER, background: "rgba(20, 23, 28, 0.6)" }}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-yellow-400">{game.time}</span>
                  <span className="rounded-full px-2.5 py-0.5 text-[10px] font-extrabold text-black shadow-sm" style={{ background: YELLOW }}>
                    {game.tag}
                  </span>
                </div>

                <h3 className="mt-3 text-base font-black leading-snug text-white group-hover:text-yellow-400 transition-colors">
                  {game.title}
                </h3>

                <p className="mt-1 text-xs text-gray-400 font-medium">{game.room}</p>

                <div className="mt-4 flex items-center justify-between border-t pt-3" style={{ borderColor: `${BORDER}66` }}>
                  <div className="text-xs font-bold text-gray-300">
                    予約状況: <span className="text-white font-extrabold">{game.reserved}</span> / {game.capacity}名
                  </div>

                  <Link
                    href="/player/session/start"
                    className="rounded-full px-4 py-1.5 text-xs font-extrabold text-black transition-all hover:scale-105 shadow-md shadow-yellow-500/20"
                    style={{ background: YELLOW }}
                  >
                    10秒で即予約
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── 7. 5大特徴 SECTIONS (01〜05) WITH IMAGE MOCKUP ─── */}
      <section className="py-16 border-b" style={{ borderColor: BORDER }}>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-20">
          {[
            {
              no: "01",
              title: "即予約、クラブをまたいだ補欠も逃さない",
              desc: "スマホで30秒で大会を選び、QRでチェックイン、卓状況はリアルタイム同期。対応クラブは自動同期、未対応クラブも基本情報を表示。対応店舗は順次拡大中。",
              tags: ["地図でクラブ検索", "リアルタイム卓状況", "補欠リスト同期", "プッシュ通知"],
              image: "/images/poker_app_booking.png",
            },
            {
              no: "02",
              title: "残高一覧、参加費・ポイント・チケットが一目で",
              desc: "アプリで各クラブの保有状況をいつでも確認 — 前払い参加費、アクティビティポイント、未使用チケットを一画面で。カウンターに聞いたり記録を探す必要はありません。クラブをまたいだ保有も同じアカウントに集約。",
              tags: ["前払い参加費", "アクティビティポイント", "未使用チケット", "全クラブ横断"],
              image: "/images/poker_app_balance.png",
            },
            {
              no: "03",
              title: "戦績記録、都市をまたいでワンタップ生成",
              desc: "バイイン / キャッシュ / ファイナルテーブル、ROI を自動精算。プラットフォーム外のプライベートゲームも bankroll ツールで手動記録が可能。アジア各クラブで同じプロフィールが付いてまわり、出資デッキや履歴にはシェアリンクをそのまま。",
              tags: ["クラブ横断で集計", "ROI 分析", "手動 Bankroll 記録", "グラフ自動生成"],
              image: "/images/poker_app_analytics.png",
            },
            {
              no: "04",
              title: "ハンドリプレイ、一手ずつ完全再現",
              desc: "プリフロップからリバーまでの各アクション、ポットの変化、最終ボードを一枚の画像で再現。セッション後の振り返り、判断の検討、重要ハンドの共有まで一目瞭然。",
              tags: ["ストリート再生", "アクションとポット", "最終ボード", "ワンタップ共有"],
              image: "/images/poker_app_handreplay.png",
            },
            {
              no: "05",
              title: "ランキング、出資者や見込みの生徒に見せられる",
              desc: "月間 / 年間リーダーボード、アジア・都市別ランキングを PBP（Poker Banana Points）で集計、戦績は公開検証可能。スポンサー探し・生徒募集・個人ブランディングに、POKER BANANA プロフィールはあなたのポーカー版 LinkedIn。",
              tags: ["公開戦績", "出資者フレンドリー", "生徒募集", "ソーシャルプルーフ"],
              image: "/images/poker_app_leaderboard.png",
            },
          ].map((item, idx) => (
            <div key={idx} className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-center">
              <div className="lg:col-span-6 space-y-4">
                <div className="text-4xl font-black text-yellow-400 font-mono tracking-wider">{item.no}</div>
                <h3 className="text-2xl font-black text-white sm:text-3xl leading-snug">{item.title}</h3>
                <p className="text-sm text-gray-300 leading-relaxed">{item.desc}</p>
                <div className="flex flex-wrap gap-2 pt-2">
                  {item.tags.map((t, i) => (
                    <span key={i} className="rounded-full border px-3 py-1 text-xs font-bold text-yellow-300 shadow-sm" style={{ borderColor: `${YELLOW}55`, background: YELLOW_MUTED }}>
                      ✓ {t}
                    </span>
                  ))}
                </div>
              </div>
              <div className="lg:col-span-6 flex justify-center">
                <div className="relative aspect-square w-full max-w-sm overflow-hidden rounded-3xl border p-4 shadow-2xl shadow-yellow-500/15 transition-all hover:scale-105 hover:border-yellow-400/70" style={{ borderColor: `${YELLOW}55`, background: "rgba(20,23,28,0.85)" }}>
                  <Image
                    src={item.image}
                    alt={`POKER BANANA Feature ${item.no}`}
                    fill
                    className="object-cover object-center rounded-2xl"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ─── 8. REVIEWS / TESTIMONIALS ─── */}
      <section className="py-14 border-b" style={{ borderColor: BORDER }}>
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center mb-10">
            <p className="text-[10px] font-black tracking-widest text-[#FACC15]">TESTIMONIALS · プレイヤー × クラブ</p>
            <h2 className="mt-1 text-2xl font-black text-white sm:text-3xl">
              市場の両側が、どちらも使っている
            </h2>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                name: "Ray Yen",
                tag: "@playraygun0920",
                text: "自動スケジュールが最高。毎週火木 19:00 のターボで、POKER BANANA が席を確保し、埋まったら早めに来るよう通知してくれる。3か月ノーノーショー、クラブのオーナーに覚えられた。",
              },
              {
                name: "Charlie Chao",
                tag: "@charlie_chao",
                text: "グループチャットで卓を探す必要はもうない。POKER BANANA なら 30秒で予約完了。先週末は 6BET で2戦、卓状況はリアルタイム同期。",
              },
              {
                name: "Yi-Pin Chang",
                tag: "@pingz1018",
                text: "POKER BANANA の使い勝手が本当に気に入っています。予約が速く、テーブル状況もリアルタイムで共有され、各クラブのトーナメント情報がまとまっているので探し回らなくてもすぐ見つかります。",
              },
            ].map((rev, i) => (
              <div key={i} className="rounded-2xl border p-5 space-y-3 shadow-md" style={{ borderColor: BORDER, background: "rgba(20,23,28,0.75)" }}>
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-white text-sm">{rev.name}</span>
                  <span className="text-[11px] text-gray-500 font-mono">{rev.tag}</span>
                </div>
                <p className="text-xs text-gray-300 leading-relaxed">"{rev.text}"</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── 9. FAQ ACCORDION ─── */}
      <section className="py-14 border-b" style={{ borderColor: BORDER }}>
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <div className="text-center mb-10">
            <p className="text-[10px] font-black tracking-widest text-[#FACC15]">FAQ · よくある質問</p>
            <h2 className="mt-1 text-2xl font-black text-white sm:text-3xl">
              POKER BANANA に関するご質問
            </h2>
          </div>

          <div className="space-y-3">
            {FAQS.map((faq, i) => (
              <div key={i} className="rounded-2xl border overflow-hidden transition-all" style={{ borderColor: BORDER, background: "rgba(20,23,28,0.6)" }}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(openFaq === i ? null : i)}
                  className="flex w-full items-center justify-between p-5 text-left text-sm font-extrabold text-white hover:text-yellow-400"
                >
                  <span>{faq.q}</span>
                  <span className="text-base font-mono">{openFaq === i ? "−" : "+"}</span>
                </button>
                {openFaq === i && (
                  <div className="px-5 pb-5 text-xs leading-relaxed text-gray-400 border-t pt-3" style={{ borderColor: `${BORDER}44` }}>
                    {faq.a}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── 10. FOOTER ─── */}
      <footer className="py-12 bg-black text-center text-xs text-gray-500">
        <div className="mx-auto max-w-7xl px-4">
          <div className="flex justify-center gap-6 mb-6">
            <Link href="/signup" className="text-yellow-400 font-bold hover:underline">新規登録</Link>
            <Link href="/login" className="text-gray-300 font-bold hover:underline">ログイン</Link>
            <Link href="/design-selector" className="text-gray-400 hover:underline">🎨 デザイン選択</Link>
          </div>
          <p>© 2026 POKER BANANA. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
