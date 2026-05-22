# ポーカー稼働管理システム

海外ポーカールームでの日本人プレイヤーの稼働時間をトラッキングし、円建てポイントに変換するシステム。

## 技術スタック

- Next.js 15 (App Router)
- React 19
- TypeScript 5
- Tailwind CSS v4 + tailwind-merge
- PostgreSQL (Supabase) + Prisma 7
- NextAuth v5 (Credentials provider, JWT strategy)
- Zod (validation)
- Playwright (E2E testing)
- nanoid (ID generation)

## アーキテクチャ

- **3ロール**: Player / Admin / Shop Staff
- **データ層**: PostgreSQL (Prisma) + クライアント側状態管理 (React Context + localStorage)
- **データ更新**: Server Actions
- **認証・認可**: Middleware によるルート保護 + ロール別アクセス制御

## ディレクトリ構成

```
src/
├── app/
│   ├── (admin)/        # 管理者ページ (dashboard, players, rooms, campaigns, etc.)
│   ├── (player)/       # プレイヤーページ (home, session, points, profile, etc.)
│   ├── (shop)/         # 店舗スタッフページ (dashboard, sessions, billing, etc.)
│   ├── promotions/     # 公開プロモーション詳細
│   ├── login/          # 統合ログイン
│   ├── signup/         # プレイヤー新規登録
│   └── page.tsx        # トップページ (LP)
├── components/
│   ├── ui/             # 共通UI (button, card, input, modal, seat-map, etc.)
│   ├── top/            # トップページ用コンポーネント
│   ├── app-frame.tsx   # 共通レイアウトフレーム
│   └── nav/            # ナビゲーション (role-switcher)
├── lib/
│   ├── actions/        # Server Actions (auth, sessions, points, master, staff)
│   ├── auth/           # 認証ユーティリティ
│   ├── hooks/          # カスタムフック
│   ├── mock-store/     # クライアント側状態管理
│   ├── points/         # ポイント計算エンジン
│   ├── types/          # 共通型定義 (Role)
│   ├── validations/    # Zod スキーマ
│   ├── theme.ts        # デザイントークン
│   └── cn.ts           # クラス名ユーティリティ (clsx + twMerge)
└── middleware.ts        # ルート保護
```

## 主要機能 (MVP)

- **3段階プレイヤー登録** -- 仮登録 / プロモ申込 / プレイヤーズカード登録
- **セッション管理** -- 開始 / 休憩 / 再開 / 席移動 / 終了
- **席マップ** -- タップ選択、リアルタイム可視化
- **レート選択** -- 店舗マスターから選択
- **ポイント2種類** -- 通常ポイント (稼働時間ベース) + 未承認ポイント (ミッション達成型)
- **ポイント承認ワークフロー**
- **ポイント交換**
- **プロモーション・広告CMS**
- **多通貨対応レート管理**
- **全ロール共通ログイン** -- ID/PW (Credentials provider)

## セットアップ

```bash
npm install

# .env を作成し、以下の環境変数を設定
# DATABASE_URL, NEXTAUTH_SECRET, NEXTAUTH_URL

npx prisma generate
npx prisma db push
npm run dev
```

## 環境変数

| 変数名 | 説明 |
|--------|------|
| `DATABASE_URL` | PostgreSQL 接続文字列 |
| `NEXTAUTH_SECRET` | NextAuth シークレットキー |
| `NEXTAUTH_URL` | アプリURL (`http://localhost:3000`) |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase プロジェクトURL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase Service Role キー（画像ストレージ用） |

## デザイン

- ダークテーマ (背景: `#0B0E11`)
- アクセントカラー: PINK (`#C75070`)
- モバイルファースト、ボトムタブナビゲーション
- セマンティックカラートークン (`SURFACE_MUTED`, `SURFACE_SECONDARY`, etc.)

## ビルド・チェック

```bash
npm run build      # 本番ビルド
npm run typecheck  # 型チェックのみ
```

## 実装ステータス（2026-05-22 時点）

### DB永続化完了（複数端末間でデータ共有可能）

| 機能 | プレイヤー | 管理者 | 店舗 | API |
|------|:--------:|:------:|:----:|-----|
| アカウント登録・ログイン | ✅ | ✅ | ✅ | NextAuth |
| 本人確認（KYC）提出・承認 | ✅ | ✅ | - | `/api/kyc/*` |
| プロモ申込（画像付き） | ✅ | ✅ | ✅ | `/api/promo/*` |
| プレイヤー一覧・詳細 | - | ✅ | ✅ | `/api/players/*` |
| セッション一覧 | - | ✅ | ✅ | `/api/sessions/*` |
| ポイント台帳（閲覧） | - | ✅ | - | `/api/points/*` |
| 管理者アカウント管理 | - | ✅ | - | Server Action |
| 店舗スタッフ管理 | - | ✅ | - | Server Action |
| 画像ストレージ | ✅ | ✅ | - | Supabase Storage |

### mock store 維持（localStorage、テスト運用はseedデータで動作）

| 機能 | 理由 |
|------|------|
| 国・ルーム管理 | CRUDがmock。seedデータで機能中 |
| キャンペーン・ポイントルール | CRUDがmock |
| 為替レート管理 | CRUDがmock |
| 交換メニュー / 交換申請 | Prismaモデル未作成 |
| プロモ・広告CMS | Prismaモデル未作成 |
| セッション操作（開始/休憩/終了） | CRUDがmock |
| 席マップ・テーブル管理 | CRUDがmock |
| ポイント承認ワークフロー | CRUDがmock |
| 支払金額計算 | セッションデータがmock |
| 稼働予定日 | Prismaモデル未作成 |

### 今後の実装予定

1. **セッション操作のDB永続化** -- 開始/休憩/終了/席移動をAPIルート化。リアルタイム席マップのDB対応
2. **ポイント承認ワークフローのDB永続化** -- 管理者・店舗のポイント承認/却下をDB経由に
3. **マスタデータ管理のDB永続化** -- 国・ルーム・テーブル・レートのCRUDをAPIルート化
4. **交換メニュー・交換申請のPrismaモデル追加** -- スキーマ定義とCRUDのDB化
5. **プロモ・広告CMSのDB永続化** -- Prismaモデル追加
6. **稼働予定日のDB永続化** -- Prismaモデル追加（現在はlocalStorage）
7. **稼働終了日の猶予期間ロジック強化** -- プロモ自動終了バッチ処理

## テストアカウント

### 管理者
| メール | 備考 |
|--------|------|
| `admin@example.com` | seedデータの初期管理者 |

### 店舗スタッフ（テスト用）
| メール | 店舗 |
|--------|------|
| `test-metro@poker-banana.com` | Metro Card Club |
| `test-solaire@poker-banana.com` | Solaire Poker Room |
| `test-rwm@poker-banana.com` | Resorts World Manila |
| `test-walkerhill@poker-banana.com` | Paradise Casino Walkerhill |

パスワードは管理者画面（`/admin/shop-staffs`）から再発行可能。

## ドキュメント

- [要件定義](docs/requirements.md)
- [システム設計](docs/system-design.md)
- [実装プラン](docs/implementation-plan.md)
- [デザインガイドライン](docs/DESIGN.md)
- [工数見積もり](docs/estimate.csv)
- [実機テストケース](docs/test-cases.md)
