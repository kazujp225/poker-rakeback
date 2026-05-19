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

## ドキュメント

- [要件定義](docs/requirements.md)
- [システム設計](docs/system-design.md)
- [実装プラン](docs/implementation-plan.md)
- [デザインガイドライン](docs/DESIGN.md)
- [工数見積もり](docs/estimate.csv)
