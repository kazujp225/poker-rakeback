# 引き継ぎガイド

最終更新: 2026-09-08（作業フォルダの実装を確認。本番への反映状況は未確認）

## このプロジェクトについて

海外ポーカールームで稼働する日本人プレイヤーの**稼働時間をトラッキングし、円建てポイントに変換して報酬管理する**Webシステム。トップページを広告・タイアップ収益化の基盤として活用する構想もある。

- サービスURL: https://poker-rakeback.onrender.com
- 技術スタック: Next.js 15 / React 19 / TypeScript / Tailwind CSS v4 / PostgreSQL (Supabase) + Prisma 7 / NextAuth v5

詳細は [README.md](../README.md) を参照。

---

## ドキュメント構成

| ファイル | 内容 |
|----------|------|
| [README.md](../README.md) | 技術スタック・ディレクトリ構成・実装ステータス・セットアップ手順・テストアカウント |
| [docs/requirements.md](./requirements.md) | 要件定義（MVPスコープ、ロール、全機能要件、画面一覧） |
| [docs/system-design.md](./system-design.md) | 当初のシステム設計。現在の実装との差分がある |
| [docs/implementation-plan.md](./implementation-plan.md) | 当初のPhase 0〜15の計画・工数見積もり。現在の残作業一覧ではない |
| [docs/screen-map.md](./screen-map.md) | 全34画面の画面遷移・階層図（ビジネスサイド向け） |
| [docs/DESIGN.md](./DESIGN.md) | デザイントークン・UIガイドライン |
| [docs/estimate.csv](./estimate.csv) | 工数見積もり（CSV） |
| [docs/test-cases.md](./test-cases.md) | 実機テストケース（TC-1〜TC-13） |
| [docs/test-cases.csv](./test-cases.csv) | テストケースCSV版（結果・備考記入欄付き） |

---

## 3つのロール

| ロール | 概要 | ルートプレフィックス |
|--------|------|---------------------|
| **Player** | ポーカープレイヤー。登録・稼働記録・ポイント閲覧 | `/player/` |
| **Admin** | 全店舗横断の運営管理者。承認・マスタ管理・ポイント管理 | `/admin/` |
| **Shop Staff** | 店舗ごとの担当者（1店舗専属）。席管理・自店舗のみ操作 | `/shop/` |

---

## 実装で確認できる状態（2026-09-08時点）

### DBを使用する機能

以下にはPostgreSQLへの保存・取得処理がある。実装の所在を示すもので、全機能の受入試験や本番稼働の完了を意味しない。モデルの正本は [prisma/schema.prisma](../prisma/schema.prisma)、業務処理は [src/lib/actions/](../src/lib/actions/) を参照。

- アカウント登録・ログイン（3ロール）
- 本人確認（KYC）提出・承認
- プロモ申込（画像付き）・管理者承認・店舗認証
- プレイヤー一覧・詳細（管理者・店舗）
- セッション一覧（管理者・店舗）
- ポイント台帳閲覧（管理者）
- 管理者アカウント管理
- 店舗スタッフ管理
- 画像ストレージ（Supabase Storage）
- ダッシュボード統計（管理者・店舗）

以前の引き継ぎでは次の機能を「DB未移行」としていたが、現在はDB操作を実装している。

| 機能 | 根拠 |
|------|------|
| 国・ルーム・テーブル・レート管理 | [actions/master.ts](../src/lib/actions/master.ts) |
| キャンペーン・ポイントルール | [actions/campaigns.ts](../src/lib/actions/campaigns.ts) |
| 為替レート管理 | [actions/exchange-rates.ts](../src/lib/actions/exchange-rates.ts) |
| セッション操作、席移動、店舗請求集計 | [actions/sessions.ts](../src/lib/actions/sessions.ts) |
| ポイント承認・却下、残高計算 | [actions/points.ts](../src/lib/actions/points.ts)、[points/balance.ts](../src/lib/points/balance.ts) |
| プロモ・広告CMS、記事 | [actions/content.ts](../src/lib/actions/content.ts)、[actions/news.ts](../src/lib/actions/news.ts) |
| 稼働予定日 | [actions/availability.ts](../src/lib/actions/availability.ts) |
| QR・8桁受付コードによる即時ポイント決済 | [actions/point-payments.ts](../src/lib/actions/point-payments.ts) |

`ExchangeMenu` / `PointExchangeRequest`、`ContentItem`、`PlayerAvailability` もPrismaモデルに存在する。旧交換申請の新規受付は終了し、旧データは参照用に保持、旧画面URLは新画面へリダイレクトする。現行の購入フローは [READMEのポイント決済](../README.md#ポイント決済2026-07-18) を参照。

### mock storeに残る役割

[mock-store/provider.tsx](../src/lib/mock-store/provider.tsx) は、認証利用者に紐づくlocalStorage v3とDB取得結果の同期を担当する。初期化・resetでは [seed.ts](../src/lib/mock-store/seed.ts) のサンプルデータも使う。名前だけで不要と判断せず、利用者切替時の世代管理、保存互換性、旧交換読込を維持する。ブラウザの部分履歴をサーバー側の正規残高として扱わない。

---

## 次の担当者が確認すること

まず作業ブランチと未コミット変更を確認する。当初計画のDB移行を再実装せず、変更対象のAction・API・テストを照合する。今回の小規模整理と残る設計提案は [refactor-instructions.md](../refactor-instructions.md) に区別している。新しい仕様や運用作業は依頼範囲を確認してから扱う。

---

## 5/12 会議の記録（当時の方針）

以下は当時の記録であり、現在の実装完了状況や残作業を示さない。

- UIの改善（入力フォームの視認性向上、テーブルのホバー色修正など）→ 対応済み
- **ポイント2種類（通常ポイント + 未承認ポイント）をMVPに昇格** → 要件に反映済み、実装はこれから
- **CMS機能の導入**（管理者が記事・ニュースを直接投稿）→ 要件に反映済み
- **VIPプレイヤー向け個別ポイント設定はMVP外**（後付け対応）
- **スタッフ6名による実機テストプレイを予定**（Phase 15）

---

## セットアップ手順

Nodeは [package.json](../package.json) の `>=22.13 <23` に合わせる。[CI](../.github/workflows/ci.yml) は22.17.0と `npm ci` を使用する。環境変数と開発起動は [READMEのセットアップ](../README.md#セットアップ) を参照する。

`npm run db:bootstrap:local` は空のローカルDB専用であり、既存DBの更新にはstrict wrapper経由の `npm run db:migrate:deploy` を使う。ローカルの検証用データが必要な場合は `npm run db:seed:local` を使う。seed・resetを通常の起動手順として実行しない。実行許可と接続先を確認する。

### テストアカウント

| ロール | メール | 備考 |
|--------|--------|------|
| 管理者 | `admin@example.com` | seedデータの初期管理者 |
| 店舗スタッフ | `test-metro@poker-banana.com` | Metro Card Club |
| 店舗スタッフ | `test-solaire@poker-banana.com` | Solaire Poker Room |
| 店舗スタッフ | `test-rwm@poker-banana.com` | Resorts World Manila |
| 店舗スタッフ | `test-walkerhill@poker-banana.com` | Paradise Casino Walkerhill |

パスワードは管理者画面（`/admin/shop-staffs`）から再発行可能。

---

## コードベースの構造

```
src/
├── app/
│   ├── (admin)/        # 管理者ページ
│   ├── (player)/       # プレイヤーページ
│   ├── (shop)/         # 店舗スタッフページ
│   ├── promotions/     # 公開プロモーション詳細
│   ├── login/          # 統合ログイン
│   ├── signup/         # プレイヤー新規登録
│   └── page.tsx        # 公開ニュース・トーナメント等のトップページ
├── components/
│   ├── ui/             # 共通UI (button, card, input, modal等)
│   └── nav/            # ナビゲーション
├── lib/
│   ├── actions/        # Server Actions (auth, sessions, points等)
│   ├── mock-store/     # ブラウザ状態、DB同期、localStorage、初期seed
│   ├── points/         # ポイント計算エンジン
│   ├── validations/    # Zod スキーマ
│   └── theme.ts        # デザイントークン
└── middleware.ts        # ルート保護（ロール別アクセス制御）
```

**重要**: DB上の業務処理とブラウザ上の表示用状態は責務が異なる。`mock-store` を全面置換する前提で作業しない。

---

## 注意事項・既知の制約

- **認証**: Auth.js v5 Credentials provider + JWT。ロール（`player`/`admin`/`shop_staff`）と `scopeId` を保持。メール確認・再設定にはSupabase Authを使用。API/Action内のliveアカウント検証も維持する
- **画像**: 通常はSupabase Storageに保存し、DBには用途に応じてオブジェクトキーや画像取得APIのURLを格納する。公開用コンテンツ画像には、開発環境でSupabase設定が不足している場合の [ローカル保存経路](../src/lib/storage/local-content-images.ts) もある
- **更新**: 画面ごとにポーリングを実装。例はプレイヤー稼働状態30秒、稼働サマリー60秒、店舗floor30秒。SWR依存は現在のmanifestにない
- **タイムゾーン**: JST表示と店舗ローカル日付の計算が併存する。[time/zoned-date.ts](../src/lib/time/zoned-date.ts) と用途別の処理を確認する。公開期間の判定にはプロセスTZに依存する箇所もあり、一律に置換しない
- **デプロイ**: [render.yaml](../render.yaml) はmainのcommitを自動デプロイ対象とし、[server.ts](../server.ts) で起動する。実際の管理画面設定・DB接続先・本番反映状況は別途確認が必要
- **検証**: `npm test` はVitest、PlaywrightはE2E。`lint:hooks` は店舗3ページだけ、`typecheck:qa` は指定QAスクリプトだけ。DB並行性テストには専用環境変数が必要で、未設定のskipを成功に数えない。具体的な範囲は [CI](../.github/workflows/ci.yml) を参照

## お試しアカウント（/guide 掲載分）の用意

使い方ガイド `/guide` に掲載している3アカウントを、対象DBに作成・修復するスクリプト。
既存データの削除は行わず、upsert のみ。

```bash
CONFIRM_DEMO_ACCOUNTS=yes npm run accounts:demo
```

- 本番の環境変数が入った場所（Render のシェル等）で実行する
- `CONFIRM_DEMO_ACCOUNTS=yes` が無いと実行されない（誤爆防止）
- 店舗スタッフは `mustChangePassword` を false にするため、初回からそのまま操作できる
- 所属店舗は既定で最古のポーカールーム。`DEMO_SHOP_ROOM="店舗名"` で指定可能
- 認証情報は `DEMO_ADMIN_EMAIL` / `DEMO_ADMIN_PASSWORD` などで上書きできる
- 対象を絞る場合は `DEMO_TARGETS=admin,shop`
