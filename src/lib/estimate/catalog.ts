// 見積もりチェックシートのデータ定義（docs/estimate.csv・feature-checklist.md と同期）
// サーバー（集計の再計算）とクライアント（UI表示）の両方から参照する単一の出典。

export type Status = "need" | "skip" | "hold" | "none";

export interface Feature {
  id: string;
  name: string;
  desc: string; // できること
  benefit: string; // 期待できる効果（このシステム文脈での成果イメージ）
  fallback: string; // 入れない場合の運用
  depends?: { id: string; label: string }; // 前提機能
  recommend: "◎" | "○" | "△" | "⛔";
  cost: number; // 万円
  months: number; // 人月
}

export const PHASE2: Feature[] = [
  { id: "5", name: "稼働可能日登録", desc: "プレイヤーが働ける日時（午前/午後/夜間/深夜）を複数登録し、承認店舗が確認できる", benefit: "来店予定が事前に読めるので、人員配置と集客施策を先回りで打て、空席ロスを減らせます。", fallback: "LINE等の口頭・チャット連絡でやり取り", recommend: "△", cost: 6.0, months: 0.2 },
  { id: "7", name: "席ステータス可視化UI", desc: "卓ごとの席を色分け表示（青=稼働/黄=休憩/グレー=空）し、タップ操作できる", benefit: "卓の空きが一目で分かり、回転率が上がってレーキ収益の取りこぼしを防げます。", fallback: "稼働中プレイヤーの一覧リストで代替", recommend: "○", cost: 9.0, months: 0.3 },
  { id: "8", name: "稼働ログ編集", desc: "時間・レート・イベントを画面上で修正し、ポイントを自動再計算", benefit: "記録ミスをその場で正せ、ポイントの信頼性が上がり問い合わせ対応が激減します。", fallback: "管理者がデータベースを直接修正（要技術担当）", recommend: "○", cost: 4.5, months: 0.15 },
  { id: "10", name: "多通貨・換算レート管理", desc: "地域通貨→円建てポイントの換算レート設定・履歴管理", benefit: "為替を吸収した公平な付与ができ、海外店舗も同じ仕組みで運用できます。", fallback: "円建て固定で運用", recommend: "◎", cost: 6.0, months: 0.2 },
  { id: "13", name: "店舗支払金額サマリ", desc: "各店舗が運営側へ支払う金額を個人別＋合計で表示（過去分含む）", benefit: "店舗ごとの精算額が自動集計され、経理の手間と支払いトラブルがなくなります。", fallback: "スプレッドシートで集計", recommend: "○", cost: 4.5, months: 0.15 },
  { id: "A", name: "Topページ UI刷新", desc: "トップをリッチUI（キービジュアル・カルーセル等）へ刷新", benefit: "第一印象が洗練され、新規プレイヤーの登録率と広告枠の訴求力が高まります。", fallback: "シンプルなカードリスト型トップで運用", recommend: "△", cost: 4.5, months: 0.15 },
  { id: "C", name: "管理者ダッシュボード（KPI）", desc: "稼働中人数・承認待ち件数・付与予定を1画面に集約", benefit: "経営に必要な数字が1画面に集約され、状況把握と意思決定が一気に速くなります。", fallback: "各画面へ個別に移動して確認", recommend: "○", cost: 3.0, months: 0.1 },
  { id: "D", name: "i18n（多言語）文字列基盤", desc: "表示文字列を辞書ファイル化し、言語切替の土台を作る", benefit: "多言語化の土台を先に作ることで、将来の海外展開コストを大幅に下げられます。", fallback: "日本語固定で運用", recommend: "◎", cost: 4.5, months: 0.15 },
  { id: "E", name: "集約ナビゲーションページ", desc: "サブ機能リンクを集約（/shop/more・/admin/more）＋リセット導線", benefit: "操作導線が整理され、店舗スタッフの教育コストと操作ミスが減ります。", fallback: "各画面へ直接アクセス", recommend: "○", cost: 1.5, months: 0.05 },
  { id: "F", name: "MVP機能強化（4機能）", desc: "テーブル移動・席移動／交換メニューCRUD／店舗一斉配信／レート別集計・TZ切替をフル仕様化", benefit: "現場の細かなストレスを解消し、スタッフ満足度と定着率の向上につながります。", fallback: "MVPの簡易運用を継続", recommend: "○", cost: 15.6, months: 0.52 },
];

export const EXTRA: Feature[] = [
  { id: "19", name: "ポイント2（事前配布型）", desc: "広告経由で事前配布し、プレイ条件達成でアクティブ化＋既存ポイントとの切替", benefit: "広告と連動した新規獲得の仕組み。配布→来店→稼働の動線で集客を自動化できます。", fallback: "通常ポイント付与のみで運用", recommend: "△", cost: 18.0, months: 0.6 },
  { id: "20", name: "テーブル移動履歴 専用画面", desc: "全プレイヤー横断のテーブル移動履歴を検索・分析", benefit: "プレイヤーの行動データが蓄積され、混雑予測や最適配置の分析が可能になります。", fallback: "移動履歴の横断分析は行わない", depends: { id: "F", label: "#F テーブル移動" }, recommend: "△", cost: 3.0, months: 0.1 },
  { id: "21", name: "多言語対応", desc: "全画面の言語切替と翻訳管理を実装", benefit: "海外プレイヤー・海外店舗をそのまま取り込め、対象市場が一気に広がります。", fallback: "日本語のみで運用", depends: { id: "D", label: "#D i18n基盤" }, recommend: "◎", cost: 15.0, months: 0.5 },
  { id: "22", name: "LINE Messaging API連携", desc: "公式アカウント連携・自動配信・リッチメニュー・Webhook", benefit: "開封率の高いLINEで再来店を自動で促し、リテンション（再訪率）を押し上げます。", fallback: "公式LINEへのリンク掲示のみ（手動）", recommend: "○", cost: 12.0, months: 0.4 },
  { id: "23", name: "SNS連携（X / Instagram）", desc: "OAuth連携・自動投稿・コンテンツ共有", benefit: "拡散による無料集客チャネルを獲得し、ブランド認知が広がります。", fallback: "SNSは手動運用", recommend: "△", cost: 6.0, months: 0.2 },
  { id: "24", name: "高度なポイント交換マーケットプレイス", desc: "商品カタログ・交換フロー・在庫管理を備えたEC的機能", benefit: "ポイントの使い道が増えるほど稼働意欲が高まり、レーキ収益が伸びる好循環を生みます。", fallback: "自由記述リクエスト＋管理者承認で運用", recommend: "△", cost: 30.0, months: 1.0 },
  { id: "25", name: "ネイティブアプリ化（iOS / Android）", desc: "React Native/Flutter でWeb版をアプリ化（審査・保守別途）", benefit: "プッシュ通知で能動的に再来店を促せ、アプリ常駐でエンゲージメントが最大化します。", fallback: "スマホブラウザからWeb版を利用", recommend: "△", cost: 90.0, months: 3.0 },
  { id: "26", name: "AI最適化・レコメンド", desc: "プレイヤー配置最適化・レコメンドエンジン（PoC含む）", benefit: "データに基づく最適配置とレコメンドで、収益と顧客満足を同時に引き上げます。", fallback: "配置・施策は人の判断で実施", recommend: "△", cost: 45.0, months: 1.5 },
  { id: "27", name: "本格広告プラットフォーム", desc: "広告枠管理・入稿・表示制御・レポート・広告主ロール・課金", benefit: "広告を収益事業化でき、プレイヤー基盤を活かした新たな収入の柱になります。", fallback: "管理者が広告を手動入稿", recommend: "△", cost: 60.0, months: 2.0 },
];

export const MVP = { features: 14, cost: 83.4, months: 2.78 };

export const ALL_FEATURES: Feature[] = [...PHASE2, ...EXTRA];

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface EstimateTotals {
  neededIds: string[];
  phase2Cost: number;
  extraCost: number;
  totalCount: number;
  totalCost: number;
  totalMonths: number;
}

/** 選択状態から合計を集計する（サーバー・クライアント共通の正となる計算）。 */
export function computeTotals(selections: Record<string, Status>): EstimateTotals {
  const sum = (list: Feature[]) =>
    list
      .filter((f) => selections[f.id] === "need")
      .reduce(
        (acc, f) => ({ count: acc.count + 1, cost: acc.cost + f.cost, months: acc.months + f.months }),
        { count: 0, cost: 0, months: 0 },
      );
  const p2 = sum(PHASE2);
  const ex = sum(EXTRA);
  const neededIds = ALL_FEATURES.filter((f) => selections[f.id] === "need").map((f) => f.id);
  return {
    neededIds,
    phase2Cost: round2(p2.cost),
    extraCost: round2(ex.cost),
    totalCount: MVP.features + p2.count + ex.count,
    totalCost: round2(MVP.cost + p2.cost + ex.cost),
    totalMonths: round2(MVP.months + p2.months + ex.months),
  };
}
