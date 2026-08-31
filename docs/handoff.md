# 引き継ぎガイド

最終更新: 2026-05-27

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
| [docs/system-design.md](./system-design.md) | システム設計（テーブル定義、状態遷移、権限、API設計） |
| [docs/implementation-plan.md](./implementation-plan.md) | Phase 0〜15のフェーズ別実装計画・工数見積もり |
| [docs/screen-map.md](./screen-map.md) | 全34画面の画面遷移・階層図（ビジネスサイド向け） |
| [docs/DESIGN.md](./DESIGN.md) | デザイントークン・UIガイドライン |
| [docs/estimate.csv](./estimate.csv) | 工数見積もり（CSV） |
| [docs/test-cases.md](./test-cases.md) | 実機テストケース（TC-1〜TC-13） |
| [docs/test-cases.csv](./test-cases.csv) | テストケースCSV版（結果・備考記入欄付き） |

---

## 3つのロール

| ロール | 概要 | ルートプレフィックス |
|--------|------|---------------------|
| **Player** | ポーカープレイヤー。登録・稼働記録・ポイント閲覧 | `/(player)/` |
| **Admin** | 全店舗横断の運営管理者。承認・マスタ管理・ポイント管理 | `/(admin)/` |
| **Shop Staff** | 店舗ごとの担当者（1店舗専属）。席管理・自店舗のみ操作 | `/(shop)/` |

---

## 現在の進捗（2026-05-27時点）

### DB永続化が完了している機能

以下の機能はPostgreSQL（Supabase）に接続済みで、複数端末間でデータ共有が可能。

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

### mock store で動作中（DB未移行）

以下の機能はlocalStorage（mock store）で動作しており、**DB永続化が必要**。seedデータで一応動くが、端末間のデータ共有はできない。

| 機能 | 状態 |
|------|------|
| 国・ルーム・テーブル管理 | CRUDがmock。seedデータで機能中 |
| キャンペーン・ポイントルール | CRUDがmock |
| 為替レート管理 | CRUDがmock |
| セッション操作（開始/休憩/終了） | CRUDがmock |
| 席マップ・テーブル管理 | CRUDがmock |
| ポイント承認ワークフロー | CRUDがmock |
| 支払金額計算 | セッションデータがmock |

### Prismaモデル自体が未作成

| 機能 |
|------|
| 交換メニュー / 交換申請 |
| プロモ・広告CMS |
| 稼働予定日 |

---

## 今後の実装優先順位

README.mdの「今後の実装予定」セクションに記載。要約すると：

1. **セッション操作のDB永続化** -- 最重要。開始/休憩/終了/席移動をAPIルート化。リアルタイム席マップのDB対応
2. **ポイント承認ワークフローのDB永続化** -- 管理者・店舗のポイント承認/却下をDB経由に
3. **マスタデータ管理のDB永続化** -- 国・ルーム・テーブル・レートのCRUDをAPIルート化
4. **交換メニュー・交換申請のPrismaモデル追加**
5. **プロモ・広告CMSのDB永続化**
6. **稼働予定日のDB永続化**
7. **稼働終了日の猶予期間ロジック強化**

各フェーズの詳細な設計・工数は [implementation-plan.md](./implementation-plan.md) のPhase 5以降を参照。

---

## 5/12 会議で決まった追加方針

- UIの改善（入力フォームの視認性向上、テーブルのホバー色修正など）→ 対応済み
- **ポイント2種類（通常ポイント + 未承認ポイント）をMVPに昇格** → 要件に反映済み、実装はこれから
- **CMS機能の導入**（管理者が記事・ニュースを直接投稿）→ 要件に反映済み
- **VIPプレイヤー向け個別ポイント設定はMVP外**（後付け対応）
- **スタッフ6名による実機テストプレイを予定**（Phase 15）

---

## セットアップ手順

```bash
# 依存インストール
npm install

# .env に以下を設定
# DATABASE_URL, NEXTAUTH_SECRET, NEXTAUTH_URL
# NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

# Prisma セットアップ（空のローカルDBへmigration履歴を適用）
npm run db:generate
npm run db:bootstrap:local

# seed データ投入
npm run db:seed:local

# 開発サーバー起動
npm run dev
```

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
│   └── page.tsx        # トップページ (LP)
├── components/
│   ├── ui/             # 共通UI (button, card, input, modal等)
│   └── nav/            # ナビゲーション
├── lib/
│   ├── actions/        # Server Actions (auth, sessions, points等)
│   ├── mock-store/     # ← DB未移行の機能はここに残っている
│   ├── points/         # ポイント計算エンジン
│   ├── validations/    # Zod スキーマ
│   └── theme.ts        # デザイントークン
└── middleware.ts        # ルート保護（ロール別アクセス制御）
```

**重要**: `lib/mock-store/` 配下がDB未移行機能の中心。ここを順次APIルート + Prismaに置き換えていくのがメインの残作業。

---

## 注意事項・既知の制約

- **認証**: NextAuth v5 Credentials provider + JWT。ロール（`player`/`admin`/`shop_staff`）とスコープ（`room_id`）をJWTに格納
- **画像**: Supabase Storageに保存。DBにはオブジェクトキーのみ格納し、表示時にURLを都度生成
- **リアルタイム**: MVPではSWR（5〜10秒ポーリング）。WebSocket/SSEは採用していない
- **タイムゾーン**: 現状はJST固定。多通貨・TZ切替はMVP後（Phase 2拡張）の予定
- **デプロイ**: Render（Web Service + Managed PostgreSQL）。Git pushで自動デプロイ
- **テスト**: Playwright（E2E）が設定済み。`tests/` ディレクトリにテストとスクリーンショットあり
