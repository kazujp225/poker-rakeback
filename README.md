# ポーカー稼働管理システム

海外ポーカールームでの稼働をポイント化し、店舗サービスをQRで直接購入できるシステム。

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
- qrcode + ZXing (決済QRの生成・カメラ読取)

NextAuth v5は安定版が利用可能になるまで、検証済みのbeta版を完全固定します。安定版への移行は、認証回帰テストと同時に行ってください。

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
- **店舗ポイント決済** -- 店舗商品 / 3分有効の一回限りQR / 即時残高反映
- **管理者・店舗からの手動ポイント付与**
- **プロモーション・広告CMS**
- **多通貨対応レート管理**
- **全ロール共通ログイン** -- ID/PW (Credentials provider)

## セットアップ

```bash
npm install

# .env を作成し、以下の環境変数を設定
# DATABASE_URL, DIRECT_DATABASE_URL, AUTH_SECRET, AUTH_URL

npm run db:generate

# 新規の空DBを初期化する場合（初回のみ）
npm run db:bootstrap:local

# 既存DBを更新する場合は、上のbootstrapではなく次を実行
# npm run db:migrate:deploy

npm run dev
```

`db:bootstrap:local` は空のローカルDBだけを許可し、Prisma migration履歴を先頭から
`migrate deploy` で適用します。誤って既存DBを初期化しないよう、`public` スキーマに
既存テーブルが1つでもある場合は中止します。以降のスキーマ更新や既存DBへの反映には
`npm run db:migrate:deploy` を使用してください。本番migration履歴をbaselineへ移行する
手順と停止条件は `docs/adr/0001-rebuild-prisma-migration-history.md` を参照してください。

## 環境変数

| 変数名 | 説明 |
|--------|------|
| `DATABASE_URL` | アプリ実行用PostgreSQL接続文字列（pooler可） |
| `DIRECT_DATABASE_URL` | migration専用のSupabase direct接続文字列（本番は明示credential付き `db.<project-ref>.supabase.co:5432` と `sslmode=require&sslaccept=strict` が必須） |
| `AUTH_SECRET` | Auth.js シークレットキー（`NEXTAUTH_SECRET` も利用可） |
| `AUTH_URL` | アプリURL (`http://localhost:3000`)。メール認証リンクの戻り先にも使用（`NEXTAUTH_URL` も利用可） |
| `AUTH_ALLOWED_ORIGINS` | 任意。追加でアクセスを許可するURLをカンマ区切りで指定。本番はHTTPSのみ、パス・ワイルドカード不可。ログインへの誘導とメールの戻り先は引き続き `AUTH_URL` を使用する。 |
| `ALLOW_DEMO_AUTH` | 非本番環境でのみ有効。`true` のときだけ固定デモアカウント（パスワード検証なし）でログインできる。本番（`NODE_ENV=production`）では値に関わらず常に無効 |
| `COMMUNITY_API_KEYS` | コミュニティ連携APIのAPIキー（32文字以上、カンマ区切りで複数可）。未設定ならAPIは503で閉じたまま。仕様は [docs/community-api.md](docs/community-api.md) |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase プロジェクトURL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase Service Role キー（メール認証・画像ストレージ用） |

新規登録のメール認証とパスワード再設定には Supabase Auth の Magic Link を使用します。
Supabase Dashboard の **Authentication > URL Configuration > Redirect URLs** に
`<AUTH_URL>/auth/email-verified` を登録してください。本番では `AUTH_URL` も本番URLに必ず変更します。

新旧ドメインを併用する場合は、RenderのEnvironmentで例えば
`AUTH_URL=https://poker-banana.com`、
`AUTH_ALLOWED_ORIGINS=https://poker-rakeback-jeuq.onrender.com` を設定して再デプロイします。
旧URLを正規URLとして残す場合は、この2つの値を逆にします。
Render SubdomainはEnabledを維持してください。Cookieはドメインごとで、ログイン状態は共有されません。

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

## ポイント決済（2026-07-18）

旧「交換申請 → 管理者承認 → チケット」の新規受付は終了し、次の即時決済へ移行しています。

1. 店舗が自店舗の商品（宿泊・食事・その他）と必要ポイント、任意の在庫数を登録
2. プレイヤーが `/player/pay` で決済QRまたは8桁受付コードを表示
3. 店舗が `/shop/checkout` で読取後、プレイヤー名・残高・商品・決済後残高を確認
4. 店舗の確定操作で購入・ポイント減算・在庫減算を同一DBトランザクションに記録

QRは3分で失効し、一度決済すると再利用できません。通信再送用の冪等キーと
Serializableトランザクションで、二重決済・残高超過・在庫超過を防止します。
旧交換データは参照用にDBへ保持し、旧画面URLは新画面へリダイレクトします。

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
