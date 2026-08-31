/**
 * mock-storeのプロモーション・広告データをSupabase(content_items)にインポートするスクリプト
 * 実行: npx tsx scripts/import-mock-promos.ts
 */
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { assertNotProduction } from "./qa-db-guard";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set");
assertNotProduction(databaseUrl);
const adapter = new PrismaPg(databaseUrl);
const db = new PrismaClient({ adapter });

const today = new Date();
const daysAgo = (n: number) => new Date(today.getTime() - n * 86400000);
const daysFromNow = (n: number) => new Date(today.getTime() + n * 86400000);

const mockPromos = [
  {
    id: "pr-promo-1",
    kind: "promo",
    title: "マニラ春キャンペーン 2026",
    summary: "特定レート稼働で最大 +500pt。期間中に2/5 NLで通算10時間プレイ達成でボーナス加算。",
    body: "マニラ市内の提携ポーカールームでプレイした時間に応じて、円建てポイントを通常レートの最大1.5倍で付与します。期間中に2/5 NLを通算10時間プレイすると、追加で500ポイントのボーナスを獲得できます。\n\nポイントは宿泊や食事券との交換が可能で、最低交換単位は1,000ポイントです。プロモ申込の承認と現地のプレイヤーズカード登録が前提となります。\n\n【PERIOD】2026.04.20 〜 2026.06.15\n【ROOMS】Solaire Poker Room / Metro Card Club / Resorts World Manila",
    imageUrl: "/promo/manila-low-rate.jpeg",
    linkUrl: null,
    sponsor: null,
    placement: "top_hero",
    displayStart: daysAgo(30),
    displayEnd: daysFromNow(90),
    sortOrder: 1,
    status: "active",
  },
  {
    id: "pr-promo-2",
    kind: "promo",
    title: "ソウル渡航サポート",
    summary: "往復航空券＋宿泊をポイントでプレゼント。韓国 Paradise Walkerhill で稼働開始。",
    body: "韓国・ソウルの提携ポーカールームで初プレイを行うプレイヤー向けの渡航支援プロモです。往復航空券と2泊分のホテルをポイントで交換できます。\n\n渡航前にプロモ申込を済ませ、ソウル現地で通算15時間のプレイを達成すると交換権が付与されます。\n\n【PERIOD】2026.05.01 〜 2026.08.31\n【ROOMS】Paradise Casino Walkerhill",
    imageUrl: "/promo/newport-resort.jpeg",
    linkUrl: null,
    sponsor: null,
    placement: "inline",
    displayStart: daysAgo(10),
    displayEnd: daysFromNow(60),
    sortOrder: 2,
    status: "active",
  },
  {
    id: "pr-promo-3",
    kind: "promo",
    title: "週末限定 レーキバック30%",
    summary: "2/5 NL以上で金〜日の稼働に対し、通常の1.3倍のレーキバックを還元。",
    body: "週末限定のレーキバック強化プロモ。金・土・日の稼働に対し、2/5 NL以上のレートなら通常の1.3倍のポイントを付与します。\n\n現地時間の金曜0時から日曜23時59分までの稼働が対象です。他のプロモとは併用不可で、より有利な方が自動的に適用されます。\n\n【PERIOD】毎週 金曜0:00 〜 日曜23:59（現地時間）\n【ROOMS】全提携店舗",
    imageUrl: "/promo/prime-poker-club.jpeg",
    linkUrl: null,
    sponsor: null,
    placement: "inline",
    displayStart: daysAgo(30),
    displayEnd: daysFromNow(180),
    sortOrder: 3,
    status: "active",
  },
  {
    id: "pr-promo-4",
    kind: "promo",
    title: "新規プレイヤー登録ボーナス",
    summary: "仮登録から30日以内にプロモ申込＆初プレイ達成で3,000ポイントプレゼント。",
    body: "はじめて本サービスに登録するプレイヤー向けの入会ボーナス。仮登録後30日以内にプロモ申込→管理者承認→現地で初セッション完了の3ステップを達成すると、3,000ポイントをプレゼントします。\n\n付与されたポイントは通常ポイントと同様に、宿泊や食事券への交換に利用できます。",
    imageUrl: null,
    linkUrl: null,
    sponsor: null,
    placement: "inline",
    displayStart: daysAgo(30),
    displayEnd: daysFromNow(180),
    sortOrder: 4,
    status: "active",
  },
  {
    id: "pr-ad-1",
    kind: "ad",
    title: "JOPT Manila 2026 タイアップ",
    summary: "アジア最大級のライブトーナメントシリーズ JOPT Manila 2026 とのタイアップ広告枠。",
    body: "JOPT Manila 2026 のメインイベント開催にあわせたタイアップ広告。トップページのヒーロースロットで最大サイズ表示。出場予約・サテライト情報への外部リンクを設置できます。\n\n実運用ではスポンサー入稿の画像と外部リンクを管理画面から差し替え可能です。\n\n【PERIOD】2026.06.01 〜 2026.06.15",
    imageUrl: null,
    linkUrl: null,
    sponsor: "JOPT",
    placement: "top_hero",
    displayStart: daysAgo(5),
    displayEnd: daysFromNow(30),
    sortOrder: 5,
    status: "active",
  },
  {
    id: "pr-ad-2",
    kind: "ad",
    title: "APT Taipei 2026",
    summary: "アジアポーカーツアー台北大会の告知枠。サテライトへの導線を提供。",
    body: "APT Taipei 2026 の直前プロモーション枠。インラインバナーとしてプロモ一覧の間に表示され、Day1サテライトの申込ページへ誘導します。\n\n【PERIOD】2026.05.10 〜 2026.05.25",
    imageUrl: null,
    linkUrl: null,
    sponsor: "APT",
    placement: "inline",
    displayStart: daysAgo(3),
    displayEnd: daysFromNow(60),
    sortOrder: 6,
    status: "active",
  },
];

async function main() {
  console.log("mock-storeプロモをcontent_itemsにインポート開始...");
  let created = 0;
  let skipped = 0;

  for (const promo of mockPromos) {
    const existing = await db.contentItem.findFirst({ where: { id: promo.id } });
    if (existing) {
      console.log(`  スキップ (既存): ${promo.title}`);
      skipped++;
      continue;
    }
    await db.contentItem.create({
      data: {
        id: promo.id,
        kind: promo.kind,
        title: promo.title,
        summary: promo.summary,
        body: promo.body,
        imageUrl: promo.imageUrl,
        linkUrl: promo.linkUrl,
        sponsor: promo.sponsor,
        placement: promo.placement,
        displayStart: promo.displayStart,
        displayEnd: promo.displayEnd,
        sortOrder: promo.sortOrder,
        status: promo.status,
      },
    });
    console.log(`  ✓ インポート: ${promo.title}`);
    created++;
  }

  console.log(`\n完了: ${created}件作成 / ${skipped}件スキップ`);
  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
