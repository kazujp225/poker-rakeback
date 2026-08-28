import "dotenv/config";
import { db } from "@/lib/db";

// 表示確認用のサンプル記事・大会を投入する。
// タイトルはすべて「【サンプル】」で始めてあるので、まとめて削除できる。
//   投入: npx tsx scripts/seed-sample-content.ts
//   削除: npx tsx scripts/seed-sample-content.ts --clear

const PREFIX = "【サンプル】";

const NEWS = [
  { t: "マニラ新ポーカールームが本日オープン、初日から満卓", c: "philippines", img: "/promo/newport-resort.jpeg", d: 0, p: "featured_news",
    s: "マニラ市内に新しいポーカールームが開業。初日から全卓が埋まり、深夜まで待ちリストが続いた。",
    b: "マニラ市内に新しいポーカールームが開業しました。\n\n初日から全卓が埋まり、深夜まで待ちリストが続く盛況ぶり。日本人プレイヤーの姿も多く見られました。\n\n※これは表示確認用のサンプル記事です。" },
  { t: "日本人プレイヤーがAPT台北でファイナルテーブル進出", c: "jp_player", img: "/promo/casino-grand-hall.png", d: 1,
    s: "アジアポーカーツアー台北大会のメインイベントで、日本人プレイヤーがファイナルテーブルに残った。" },
  { t: "ソウルのポーカー事情2026 — 現地レートと客層", c: "korea", img: "/promo/casino-paradise.png", d: 2,
    s: "韓国・ソウルの主要ポーカールームのレート帯と客層を、現地取材をもとにまとめた。" },
  { t: "台北の大会スケジュールが発表、9月は3シリーズ集中", c: "taiwan", img: "/promo/casino-golden-tiger.png", d: 3,
    s: "台北で開催される9月のトーナメントスケジュールが公開。3つのシリーズが重なる過密日程となる。" },
  { t: "Solaire Poker Room が高レート卓を増設", c: "poker_room", img: "/promo/casino-solaire.png", d: 4,
    s: "マニラのSolaire Poker Roomが高レート卓を増設。週末は5/10 NL以上が常時稼働する見込み。" },
  { t: "Poker Banana、提携ポーカールームが10店舗に", c: "poker_banana", img: "/promo/monkey-jackpot.jpeg", d: 5,
    s: "Poker Bananaの提携ポーカールームが10店舗に到達しました。" },
];

const FEATURES = [
  { t: "はじめての海外ポーカー — 渡航前に準備しておきたいこと", c: "guide", img: "/promo/manila-low-rate.jpeg", d: 1,
    s: "パスポート、両替、現地SIM、宿泊先。初めての海外遠征で押さえておきたい準備をまとめました。" },
  { t: "海外ポーカールームの選び方 — レート帯と客層で見る", c: "guide", img: "/promo/casino-metro-card.png", d: 2,
    s: "同じ都市でもルームによって客層は大きく違います。選び方の基準を解説します。" },
  { t: "現地での注意点 — 支払い、チップ、トラブル対応", c: "guide", img: "/promo/casino-royale-roulette.png", d: 3,
    s: "現地で戸惑いやすい支払い方法やチップの習慣、トラブル時の対応をまとめました。" },
  { t: "海外遠征レポート — マニラ7日間の記録", c: "poker_banana", img: "/promo/monkey-standup.jpeg", d: 4,
    s: "マニラで7日間プレイした遠征の記録。移動、宿泊、収支まで公開します。" },
];

const TOURNAMENTS = [
  { n: "JOPT Manila 2026", country: "フィリピン", city: "マニラ", venue: "Newport World Resorts",
    s: "2026-09-01", e: "2026-09-14", buyIn: "PHP 55,000", gtd: "PHP 50,000,000 GTD", img: "/promo/newport-resort.jpeg",
    sum: "アジア最大級のライブトーナメントシリーズ。メインイベントは9月上旬に開催。" },
  { n: "APT Taipei 2026", country: "台湾", city: "台北", venue: "Grand Hall Taipei",
    s: "2026-09-20", e: "2026-09-29", buyIn: "TWD 40,000", gtd: "TWD 15,000,000 GTD", img: "/promo/casino-golden-tiger.png",
    sum: "アジアポーカーツアーの台北大会。サテライトも多数開催される。" },
  { n: "Seoul Poker Championship 2026", country: "韓国", city: "ソウル", venue: "Paradise Casino Walkerhill",
    s: "2026-10-08", e: "2026-10-18", buyIn: "KRW 2,200,000", gtd: "KRW 1,000,000,000 GTD", img: "/promo/casino-paradise.png",
    sum: "ソウルで開催される大型シリーズ。日本からのアクセスが良く参加者も多い。" },
];

function daysAgo(n: number) { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(0, 0, 0, 0); return d; }

async function main() {
  if (process.argv.includes("--clear")) {
    const a = await db.contentItem.deleteMany({ where: { title: { startsWith: PREFIX } } });
    const t = await db.tournament.deleteMany({ where: { name: { startsWith: PREFIX } } });
    console.log(`削除: 記事 ${a.count} 件 / 大会 ${t.count} 件`);
    await db.$disconnect();
    return;
  }

  await db.contentItem.deleteMany({ where: { title: { startsWith: PREFIX } } });
  await db.tournament.deleteMany({ where: { name: { startsWith: PREFIX } } });

  for (const a of NEWS) {
    await db.contentItem.create({ data: {
      kind: "news", category: a.c, title: PREFIX + a.t, summary: a.s, body: a.b ?? `${a.s}\n\n※これは表示確認用のサンプル記事です。`,
      imageUrl: a.img, status: "active", displayStart: daysAgo(a.d), placement: a.p ?? "latest_news", sortOrder: 1,
    }});
  }
  for (const a of FEATURES) {
    await db.contentItem.create({ data: {
      kind: "feature", category: a.c, title: PREFIX + a.t, summary: a.s, body: `${a.s}\n\n※これは表示確認用のサンプル記事です。`,
      imageUrl: a.img, status: "active", displayStart: daysAgo(a.d), placement: "features_guides", sortOrder: 1,
    }});
  }
  for (const [i, t] of TOURNAMENTS.entries()) {
    await db.tournament.create({ data: {
      name: PREFIX + t.n, countryName: t.country, cityName: t.city, venueName: t.venue,
      startDate: new Date(t.s), endDate: new Date(t.e), mainEventBuyIn: t.buyIn, guaranteeText: t.gtd,
      imageUrl: t.img, summary: t.sum, status: "active", sortOrder: i,
    }});
  }
  console.log(`投入: ニュース ${NEWS.length} 件 / 特集 ${FEATURES.length} 件 / 大会 ${TOURNAMENTS.length} 件`);
  await db.$disconnect();
}
main();
