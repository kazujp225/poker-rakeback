# 既存挙動を維持するためのリファクタリング指示書

調査日: 2026-09-08。依頼元: `a.md`。この文書の作成時点ではアプリケーションの実装を変更していない。

この文書を `/goal refactor-instructions.md に書かれたことを完遂しろ` の入力として利用する場合も、以下の実装範囲と停止条件を守る。「Debt Map の全項目を実装する」という意味ではない。

## 実装前に確認すべき質問

### 着手条件に関する質問

1. **実装基準**: 現在の未コミット変更を含む作業フォルダを基準とするか、最新 `main` を基準とするか。分析は前者を基準にした。後者を選ぶ場合、既存変更を残す方法を合意してから対象差分を再調査する。回答前に更新・統合・破棄しない。
2. **検証の実行範囲**: `AGENTS.md` が明示依頼を要求しているテスト・ビルド・lintと、必要な隔離ローカルDBの準備・テスト実行を、この実装作業で実行してよいか。依存関係の導入が必要なら、その導入も対象か。セッション内で既に具体的に許可されているものは再確認しない。許可がない検証は未実行として扱い、別コマンドで禁止を迂回しない。

### 該当する設計変更を希望する場合だけ確認する質問

3. **日付と表示範囲**: コンテンツの掲載開始・終了日はJST、店舗の現地日付、UTCのどれを基準とするか。また、稼働サマリーは直近90日・最大50セッション等の上限付き表示を維持するか、期間内の全件集計が必要か。コードから現在の計算方法は分かるが、変更後に期待される仕様は確定できない。回答前は現状を維持する。
4. **旧機能とブラウザ状態**: 旧交換データ・旧URL・mock seed・localStorage v3 の互換性をいつまで維持するか。初期表示や通信失敗時にseedを使用する方針も維持するか。未使用に見える関数や設定の削除は、利用先と保存データの扱いが確定したものだけを別途対象にする。
5. **運用境界**: DBロール/RLS、接続・TLS、運用スクリプト、認証メール、KYC画像保存、ポイント決済の変更も希望する場合、許可対象と検証環境を特定できるか。DBロールADR内の切替手順には不整合があり、現在の本番ロール・ポリシー・デプロイ先は今回実環境で確認していない。文書から推測して適用しない。

質問3〜5は今回の小規模実装の着手条件ではない。対象を広げなければ回答を待つ必要はない。質問1〜2も、最新のユーザー指示で回答済みならその回答を記録して進む。

## Objective

既存の認可、稼働計算、ポイント台帳、決済、公開画面の挙動を維持しながら、次の限定した作業を完了する。

- **D01**: 現在の実装と食い違う引き継ぎ文書の説明を、確認できた範囲で更新する。
- **D02**: APIエラーのステータス判定を管理画面用モジュールから共通の純粋関数へ移し、応答と旧exportの互換性を保つ。
- **D03**: 既存の日時整形関数の移動を分析基準に含める場合、その変更を引き継いだ事実と検証結果を記録する。既に移動済みのコードを再実装しない。
- **D04**: mock store 内のセッション2経路の重複DTO変換だけを、型の明確な純粋関数に分離する。

完了条件は、上記の実施・必要な検証・既存変更の保全・最終報告が揃い、D05〜D15の提案が勝手に実装されていないこと。基準変更によって既に解消済みの項目は、根拠を示して「対応済み」とする。検証を実行できない状態を「完了」「全テスト成功」と報告しない。

## Project Understanding

### 分析の基準と確認範囲

- 対象: `/Users/koukikaida/Desktop/zettai/poker-rakeback` の作業フォルダ。
- 分析時HEAD: `655bcb3a84d7327887157377d2634078b15750b3`。
- 文書作成ブランチ: `feature/refactor-instructions-audit-20260908`。
- ローカルに記録された `origin/main`: `54e48c32f08c486921954c9e95bfc15501ce0980`。この作業ではfetchしていない。HEADとの比較はローカル側のみ2コミット、main側のみ16コミット。最新mainや別のリモートブランチと同一の実装だと扱わない。
- 作業開始時点で19個の追跡済みファイルに変更、6個の未追跡ファイルがあった。特に `scripts/repair-production-data.ts`、`scripts/audit-ledger.ts`、管理・店舗画面、`src/lib/mock-store/selectors.ts`、未追跡の `src/lib/time/format.ts` は既存作業である。HTMLの監査資料と `a.md` も既存ファイルである。
- 指示ファイル、README、依存・実行設定、CI、docsの設計・要件・運用記録、主要ルート・Server Actions、認証、台帳・決済、ストレージ、DB schema/migration、テストとスクリプトを静的に調査した。生成コードと画像等は役割を確認し、手編集候補から外した。
- 調査時の配置はPrismaモデル37、migration SQL 55、`src/**/*.test.ts` 75、`tests/**/*.spec.ts` 35ファイル。これはファイル数であり、テストケース数・網羅率・成功数ではない。
- `.env` の実値、本番DB、本番ストレージ、メール送信先、実際のデプロイ設定は確認していない。以下の環境説明はリポジトリ内の設定に基づく。

### 目的と利用者

海外ポーカールームでのプレイ時間を記録し、ポイント付与・承認・店舗商品の即時ポイント決済まで扱うWebアプリケーション。公開側にはニュース、トーナメント、プロモーション等のコンテンツがある。

| 利用者 | 主な体験 | 主な入口 |
| --- | --- | --- |
| 未ログイン利用者 | 公開記事・特典・プロモーション閲覧、登録・ログイン | `src/app/page.tsx`、`src/app/benefits/`、`src/app/promotions/[id]/page.tsx`、認証画面 |
| プレイヤー | メール認証、プロフィール・渡航申込、稼働開始/休憩/再開/終了、履歴・残高閲覧、QR/受付コード決済 | `src/app/(player)/player/` |
| 店舗スタッフ | 自店舗の申込承認、席・稼働管理、ポイント承認、商品決済、請求集計 | `src/app/(shop)/shop/` |
| 管理者 | プレイヤー・店舗管理、申込/KYC・ポイント・訂正申請の審査、キャンペーン・レート・公開コンテンツ管理 | `src/app/(admin)/admin/` |

### 構成と責務

| 層・依存 | 根拠 | 責務と注意点 |
| --- | --- | --- |
| Next.js 15.5.24 / React 19 / TypeScript | `package.json`、`src/app/layout.tsx`、`server.ts` | App Router、Server Actions、API。カスタムHTTPサーバーで起動・終了処理を管理 |
| 認証・認可 | `src/middleware.ts`、`src/lib/auth.ts`、`src/lib/auth.config.ts`、`src/lib/auth/require-role.ts` | Auth.js、JWT、ロール・本人・店舗スコープ、稼働中アカウントの再確認 |
| データ処理 | `src/lib/actions/`、`src/app/api/` | 検証、認可、DB操作、ActionResult/JSONへの変換 |
| PostgreSQL / Prisma 7.10 | `src/lib/db.ts`、`prisma/schema.prisma`、`prisma/migrations/` | 永続化、トランザクション、ロック、Prisma外のSQL制約 |
| 稼働とポイント | `src/lib/actions/sessions.ts`、`src/lib/actions/points.ts`、`src/lib/points/`、`src/lib/sessions/` | イベントからの時間計算、ルール評価、承認、残高、期限・配分・訂正 |
| 店舗決済 | `src/lib/actions/point-payments.ts` | QR/受付コード、再送の冪等性、在庫、台帳、取消補償と監査 |
| ブラウザ状態 | `src/lib/mock-store/provider.tsx`、`types.ts`、`seed.ts`、`selectors.ts` | 認証に紐づくlocalStorage v3、DB取得結果の同期、seedによる初期状態 |
| Supabase | `src/lib/supabase-storage.ts`、`src/lib/actions/auth.ts`、アップロードAPI | 認証メールと画像保存。service roleを使うサーバー側クライアントとタイムアウト処理 |
| UI / 翻訳 | `src/components/`、`src/lib/i18n.tsx`、`src/components/global-i18n-bridge.tsx`、`src/lib/translations/` | Tailwind 4、テーマ、辞書とDOM翻訳補完。外観変更は対象外 |
| 運用・検証 | `scripts/`、`.github/workflows/ci.yml`、`render.yaml`、`build.sh` | strict migration、監査・修復、隔離テスト、Render向け起動 |

補足: `types.ts`・`seed.ts`・`selectors.ts` はこの表では `src/lib/mock-store/` 配下を指す。`package.json` の名前に `mock` が残っていても、DB永続化済みの業務処理をモック実装と判断しない。

### 主なデータフロー

1. **認証**: 認証画面 → Auth.js CredentialsまたはSupabase認証情報の検証 → DB上の利用者 → JWT/session → middlewareとServer Action/API内の認可。メールリンクの戻り先は信頼するorigin/pathに制限する。
2. **稼働・ポイント**: 画面 → 稼働Action → 本人/店舗の検証 → player/sessionのロックとトランザクション → Session/SessionEvent → 実プレイ時間・レート区間 → 台帳/割当 → サーバー側残高計算 → 画面。訂正時は確定済み付与との差額を追記する経路がある。
3. **購入**: プレイヤーが短命トークンを発行 → 店舗が読み取り・確認 → 冪等キーと店舗・商品・残高の検証 → 同一トランザクションでトークン消費、在庫、購入、台帳を更新 → 再送は同一結果へ。取消は補償・在庫復元・監査を記録する。
4. **申込・画像**: 認可・本文サイズ検証 → 画像の検証/変換 → Supabase保存 → DBに画像キーを関連付ける。DB保存失敗時にはアップロード済み画像の補償削除を行う経路がある。公開画像と本人確認書類の取得権限は異なる。
5. **状態同期**: Auth.js session → principal判定 → 同一principalのキャッシュ読込 → DB取得の並行実行 → 世代番号とprincipalを再確認してcommit → localStorage保存。DB台帳とブラウザ側の部分的な履歴を同一の残高ソースにしない。

DBの主なまとまりは、国/店舗/席/レート、利用者、稼働/イベント、キャンペーン/ルール/台帳/割当、申込/店舗承認/KYC、コンテンツ、商品/トークン/購入/取消監査。旧 `ExchangeMenu` / `PointExchangeRequest` も残っている。

外部カード決済サービスを使う経路は今回確認していない。ここでの決済は店舗商品のポイント購入である。確認した依存・ルート・設定では専用のジョブキューや定期実行ワーカーは見当たらず、画面ポーリングと手動運用スクリプトが存在する。古い設計書に記載されたcronやSWRを実装済みとして扱わない。

## Behaviors To Preserve

| 境界 | 維持する挙動 | 主な根拠・安全網 |
| --- | --- | --- |
| 認可 | 未認証・権限不足を適切に拒否。本人、店舗、承認範囲、アカウント/店舗のactive状態、初回パスワード変更制限を維持。`requireAuth` とlive検証付き `requireRole` を同じものとして置換しない | `src/lib/auth/require-role.ts`、同 `.test.ts`、`src/middleware.ts` |
| 認証・メール | 本番でdemo認証を有効化しない。メール確認、試行回数制限、同一originのcallback、secret必須を維持 | `src/lib/auth.ts`、`src/lib/auth.config.ts`、`src/lib/auth/password-attempt*`、`src/lib/actions/auth-email-origin.test.ts` |
| 稼働 | 二重開始、同一席の競合、不正遷移を拒否。休憩を除外。時間の丸め位置とレート変更イベントの順序を維持 | `src/lib/actions/sessions.ts`、`src/lib/sessions/session-minutes.ts`、`src/lib/points/rate-segments.ts`、DBの部分unique制約 |
| 台帳・残高 | 有効日時・状態・期限・消費配分を考慮する。部分履歴の合計や最後の `balanceAfter` に置換しない。承認済み稼働付与の訂正は差分追記の契約を維持 | `src/lib/points/balance.ts`、`balance-calculation.ts`、`src/lib/actions/sessions.append-only-ledger.test.ts`、同 `.postgres.test.ts` |
| 台帳のDB保護 | DELETE禁止triggerを維持。すべてのUPDATEが禁止されているとは解釈しない。状態・期限等の既存更新と、確定付与額を差分で補償する処理を区別 | `prisma/migrations/20260828120000_append_only_ledger_guard/migration.sql`、台帳Action群 |
| 数値 | Decimalと整数の最小単位、通貨、端数処理、時間単位を維持。分・時間・ポイントを混同しない | `prisma/schema.prisma`、`src/lib/points/`、`src/lib/actions/sessions.ts` |
| 決済 | 3分の有効期限、一回限りのトークン、8桁受付コードの試行制限、冪等キーの内容一致、残高・在庫・購入の原子性、取消時の補償と監査 | `src/lib/actions/point-payments.ts`、`tests/point-payment.spec.ts`、`tests/load/race.spec.ts` |
| 申込・KYC | 自店舗・承認済み申込のスコープ、二重承認の防止、登録段階を不正に戻さない処理、書類の取得権限 | `src/lib/promo/approve-application.ts`、`src/lib/promo/shop-scope.ts`、申込・KYC API |
| 画像・外部通信 | upload制限、画像変換、画像キーの所有範囲、公開/非公開の差、補償削除、Supabaseの15秒タイムアウトと呼出元AbortSignal | `src/lib/supabase-storage.ts`、`src/lib/storage-timeout-route-responses.test.ts`、upload API |
| ブラウザ状態 | logout・利用者/ロール/店舗切替後に以前の取得結果を反映しない。localStorage v3の読込互換性を維持。並行取得を不用意に直列化しない | `src/lib/mock-store/provider.tsx`、同 `.test.ts` |
| API・表示 | URL、redirect、HTTP status、レスポンスの配列/オブジェクト形、カーソル・上限、エラー文言、日付文字列・null/undefined、順序を維持 | `src/lib/api/`、`src/app/api/`、`src/lib/time/`、対象画面 |
| 稼働基盤 | 接続pool、TLS検証、strict migration、HTTP/DBの終了処理を維持。履歴SQLを書き換えない | `src/lib/db.ts`、`server.ts`、`scripts/migrate-database.ts`、`scripts/migration-manifest.ts` |

既存テストを仕様の重要な証拠として使う。ただし、古い文書・実装・テストが矛盾する場合に、テストが通るよう期待値を変更して仕様決定を代行しない。

## Non-Negotiables

1. 最初に `git status`、ブランチ、HEAD、既存差分を確認する。`main` / `develop` 上で編集しない。必要な作業ブランチを作り、`git config --local core.hooksPath .githooks` を設定する。
2. 既存変更の一覧・内容を保存してから作業する。既存変更を自分の変更として報告しない。`reset`、`clean`、無断のstash/checkoutによる退避・上書き・破棄をしない。複数人が触るファイルで重なる変更があれば、その部分を止めて確認する。
3. 実装前にbaselineのコマンド、環境、終了コード、成功/失敗/skip/未実行を記録する。既存不具合を見つけても、今回の整理に混ぜて直さない。
4. 実装前に `karpathy-guidelines` を参照する。既存の純粋関数、認可helper、トランザクション、テストを利用し、新しい大規模なservice/repository層を導入しない。
5. 変更は一つの責務・少数ファイル単位にする。見た目、文言、レスポンス、保存データ、依存バージョンを変更しない。無関係な整形・改名をしない。
6. `"use server"` のexport境界を保つ。純粋関数を分離するために新たな呼出可能Server Actionを公開しない。クライアントからPrismaやservice roleへの実行時依存を作らない。
7. `src/generated/`、過去のmigration、lockfileを手編集しない。`.env`や実データ、画像、資格情報を成果物・ログに含めない。
8. 本文にある検証コマンドの列挙は実行許可ではない。最新の明示依頼とリポジトリルールに従う。依存導入、DB更新、メール送信、運用スクリプトのdry-runも、接続先と副作用を確認する。
9. 各フェーズの検証後に次へ進む。既知の失敗は同条件で前後比較し、新規失敗を消すためにテストを削除・skip化しない。
10. commit・push・PR・merge・ブランチ削除・デプロイは、今回の実装指示だけでは対象にしない。別途明示された操作のみ実行する。push/mergeが許可された場合は、毎回直前にbaseをfetchし `git merge-tree --write-tree origin/<base> HEAD` を実行する。競合時は停止し、baseのSHAが変化したら再実行する。force pushとhook回避は禁止。

## Stop And Ask Conditions

- 実装基準が確定せず、既存の未コミット変更を編集・統合する必要がある。
- 必須の検証を実行する許可・環境がなく、対象変更の正しさを確認できない。
- API形状、公開exportの削除、保存済みlocalStorage、旧URL、DB schema、migration、既存データへの変更が必要になった。
- 認可、メール、決済、画像の所有権、外部接続、トランザクション範囲・ロック順・リトライ意味論が変わる。
- 正しい日付境界、端数処理、サマリー範囲、エラー文言が分からない。コードとテストに矛盾が見つかった。
- 削除候補に動的import、外部利用、運用用途、保存データとの互換性が残る可能性がある。
- 数件の移動のはずが複数の業務領域に変更を広げる必要が生じた。

停止は該当項目とそれに依存する作業に限定する。根拠・選択肢・推奨案を短く提示し、回答不要な独立作業は続ける。D05〜D15を対象外として記録するためだけに追加承認を求めない。

## Baseline Commands

### この調査で確認済みの結果

| 確認 | 結果 | 限界 |
| --- | --- | --- |
| `git status --short --branch` | 既存19変更・6未追跡を確認 | 実装開始時に再取得する |
| `git diff --check` | exit 0 | untrackedの内容や実装動作の検証ではない |
| `node --version` / `npm --version` | v26.7.0 / 12.0.2 | Nodeはmanifestの `>=22.13 <23` と不一致。CIは22.17.0 |
| `node scripts/check-migration-sql.mjs` | exit 0、RLS coverage / CONCURRENTLY isolationの静的検査成功 | DBへの適用・schema drift・実ロールは検証していない |
| テスト、typecheck、build、lint | 今回は未実行 | 他ブランチのCI成功をこの作業フォルダの成功として流用しない |

### 実装開始時の読み取り中心の確認

```sh
git status --short --branch
git branch --show-current
git rev-parse HEAD
git diff --stat
git diff --cached --stat
git diff --check
node --version
npm --version
node scripts/check-migration-sql.mjs
```

差分の中身は対象ファイルを指定して読む。資格情報を含む可能性がある設定を無制限に表示しない。baseline記録は、機密を含まない要約を `docs/refactor-report.md`（新規作成候補）に残してよい。

### 許可と環境が揃った後の検証

| コマンド | 用途・実際の範囲 | 実行条件 |
| --- | --- | --- |
| `npm ci` | lockfile準拠の導入。postinstallでPrisma生成 | 導入が必要で許可済みの場合だけ。Node 22.17.0等の適合環境 |
| `npm run typecheck` | アプリ側のstrict型検査 | Node・依存が適合。tsbuildinfo等の生成差分も確認 |
| `npm run typecheck:qa` | `tsconfig.qa-scripts.json` に指定されたQAスクリプト | 運用スクリプト全体の型検査ではない |
| `npm run lint:hooks` | 店舗のpoint-approvals / players / billingの3ページのみ | lintの明示許可が必要。全体lint成功とは報告しない |
| `npm test -- src/lib/api/error-response.test.ts` | D02の応答契約 | テストの明示許可、外部サービスを使わないfixture |
| `npm test -- src/lib/mock-store/provider.test.ts` | D04のprincipal・キャッシュ・非同期保護 | 同上。新規mapperテストも追加で指定 |
| `npm test` | `src/**/*.test.ts` | テストの明示許可。DB用env未指定のsuiteはskipされる |
| `npm run build` | `build.sh` → Next production build | ビルドの明示許可。CI同様のダミーAUTH設定と、既存ファイルを失わない隔離環境 |
| `npm run test:qa-data-safety` | QAデータ操作のガード検証 | テスト許可と設定が要求する隔離環境 |
| `npm run e2e:smoke` | 主要導線のスモーク | テスト許可、Chromium、隔離PostgreSQL、専用server設定 |

`build.sh` は成功後に `git checkout -- next-env.d.ts tsconfig.json` を実行する。これらに未コミット変更がある作業フォルダでそのまま実行しない。隔離先にも評価対象の変更が揃っていることを確認し、HEADだけを検証して作業フォルダを検証済みとしない。D05の修正は今回の必須実装とは分ける。

PostgreSQLの並行性検証を実施する場合、`.github/workflows/ci.yml` と各テストのガードを読み、専用DBを明示する。

```sh
npm test -- src/lib/auth/password-attempt.postgres.test.ts src/lib/actions/sessions.append-only-ledger.postgres.test.ts
```

必要な環境名は `I07_TEST_DATABASE_URL` / `I08_TEST_DATABASE_URL`。localhost:5433、専用名・ユーザー等の検証がある。未設定では `describe.runIf` によりskipされるので、実行ログで非skipを確認する。`DATABASE_URL` を本番へ向けて代用しない。

`npm run db:migrate:deploy` と `npm run db:schema:check` は接続先を伴う別の作業。前者はstrict wrapper経由で、後者はDBとschemaの差分を検査する。隔離DBの準備が必要な場合のみ、許可を確認して使う。bootstrap/reset/seed/repairを一括で実行する手順を作らない。

## Debt Map

「限定実装」はObjectiveに含む。「引継ぎ確認」は既存変更の保全と検証が中心。「提案のみ」は今回コードを変更しない。ファイルの長さだけを負債の根拠にしない。

### D01 — 引き継ぎ資料と現在の実装の乖離【限定実装・低リスク】

- **根拠**: `docs/handoff.md:59` 以降は稼働・ポイント承認等をDB未移行と記載し、同176行付近はSWR・JST固定とする。一方、`src/lib/actions/sessions.ts`、`points.ts`、`prisma/schema.prisma` に永続化があり、`package.json` にSWR依存はない。`README.md:126` は旧交換から即時決済への移行を記載する。
- **負債・影響**: 後続担当が完成済み機能を再実装したり、旧設計を復活させる恐れがある。実装計画・システム設計にも過去の予定が混在する。
- **改善**: `docs/handoff.md` の確認済み事実と「当時の計画」を区別し、現在の根拠へリンクする。必要なら `docs/implementation-plan.md` / `docs/system-design.md` の冒頭に履歴文書である注記を加える。要件の改定や完了済み扱いの捏造はしない。
- **検証**: 記載した入口、依存、DBモデル、コマンドを現ファイルと照合。リンク切れ確認。動作変更がない文書修正のために新しいテストは作らない。

### D02 — 共通APIが管理画面のhelperに依存【限定実装・低〜中リスク】

- **根拠**: `src/lib/api/error-response.ts:2` が `src/lib/admin/dashboard-data.ts:46` の `dashboardApiErrorStatus` をimportする。判定自体は `AuthError` というnameと401/403のstatusCodeを構造的に確認する純粋処理。
- **負債・影響**: API共通層の変更理由が管理ダッシュボードの配置に結び付いており、依存方向と名前が責務に合わない。
- **改善**: 新規候補 `src/lib/api/error-status.ts` へ現在の判定をそのまま移す。`dashboard-data.ts` の旧exportは互換用re-exportで維持し、`error-response.ts` だけを新しい共通依存へ向ける。`instanceof` への変更、全APIへの一括適用、認可の変更は行わない。
- **検証**: `src/lib/api/error-response.test.ts` と新規の純粋関数テストで401/403/500、構造が似た無効値、レスポンス文言、500時だけのログを確認。ダッシュボードの既存importと型検査も確認。外部認証接続は不要。

### D03 — 日時表示がmock selectorに依存していた状態【引継ぎ確認・低リスク】

- **根拠**: 既存差分で `src/lib/mock-store/selectors.ts` から4関数が未追跡の `src/lib/time/format.ts` へ移り、管理/店舗画面等のimportも変更済み。
- **負債・影響**: 汎用の表示処理をmock状態管理に置く依存は不適切だったが、今回の分析時点で解消作業が進んでいる。これを再移動すると他者の差分と混ざる。
- **改善**: 質問1の回答に従い既存差分を保持。移動元の全import・re-export・動的参照を確認する。不足がなければコード編集不要。JST表示、時間計算、locale対応を同時に変更しない。
- **検証**: 移動前後の関数本体と対象import、型検査で同等性を確認。検証上必要な場合だけ、日付跨ぎ、空/不正なISO、ゼロ、ミリ秒切捨ての特性をテストする。意味のない実装の写しのテストは増やさない。

### D04 — mock storeの重複変換と広い型【限定実装・中リスク】

- **根拠**: `src/lib/mock-store/provider.tsx:373` 付近でactive sessionとhistory sessionの同じフィールド群を2回変換し、`dbSessions: any[]` を使う。provider全体にはデータ取得、永続化、認証世代管理も同居する。
- **負債・影響**: セッション項目の追加時に片方だけ更新される恐れがあり、型で検出しにくい。provider全体を分解すると認証・非同期の安全策へ影響する。
- **改善**: 新規候補 `src/lib/mock-store/session-mapper.ts` に変換だけを抽出する。入力は両取得結果が満たす必要最小限の型、出力は既存状態に適合する型にする。取得順、履歴30件、activeの先頭配置、id重複排除、他プレイヤー分の保持、commit処理は元の場所に残す。Prismaは実行時importしない。
- **検証**: 新規候補 `src/lib/mock-store/session-mapper.test.ts` で日時とnullable項目を含む実データ相当の入力を確認。既存providerテストでlogout、role/room変更、遅延レスポンス、storage破損・旧形式を維持。型付けで既存のデータ形が表現できなければ、castで隠さず契約変更として止める。

### D05 — ビルド後の復元が既存編集を消す【提案のみ・データ保全に注意】

- **根拠**: `build.sh:29` の `restore_generated_declarations` は成功後にGitから2設定ファイルをcheckoutし、エラーも抑制する。ビルド前のファイル内容を記録していない。
- **負債・影響**: 利用者が編集した `next-env.d.ts` / `tsconfig.json` もGitの状態に戻り得る。失敗時の復元方針も成功時と異なる。
- **改善案**: ビルド前の正確な内容・存在状態を保存して復元する方式、または隔離出力方式を比較する。Renderキャッシュ動作とCIの生成差分検査は維持する。無条件checkoutを別の無条件restoreへ置き換えない。
- **検証**: 実Nextビルドを使う前に、一時リポジトリと偽ビルドコマンドで既存編集、未追跡、ファイル不在、成功/失敗、復元失敗を検証する。今回のbaselineでは危険な環境でのbuildを避ける。

### D06 — 稼働Actionと大型画面の責務混在【提案のみ・高リスク】

- **根拠**: `src/lib/actions/sessions.ts` に開始/休憩/終了、ポイント計算、訂正承認、席・レート管理、店舗請求が同居する。代表箇所は `applySessionPoints:663`、`updateSessionLog:2349`、`getShopBillingSummary:2802`。管理コンテンツ等の大きなpageにも取得・フォーム・表・モーダルが同居する。
- **負債・影響**: 関係の薄い変更が同じファイルに集まり、認可・トランザクションの抜けや競合が起きやすい。ただしファイル分割だけでは改善しない。
- **改善案**: まずexportと呼出元、認可、ロック、DB更新、純粋計算を図にする。既存の `session-minutes.ts` / `rate-segments.ts` を活かし、将来は読み取りqueryや表示専用変換から分ける。書込み経路の分割、巨大pageの全面分割は今回しない。
- **検証**: 稼働遷移、同席/同プレイヤー競合、訂正時の追記、店舗請求の既存テストと隔離PostgreSQL。UIを分ける場合は対象操作のE2Eと表示比較が必要。

### D07 — リトライ処理の重複に意味の差がある【提案のみ・高リスク】

- **根拠**: `src/lib/db/serializable-retry.ts` はP2034/40001/40P01を扱う。一方 `src/lib/actions/point-payments.ts:84`、`:331`、`:593` 等は用途に応じてP2002も扱い、試行回数が異なる。
- **負債・影響**: 共通化漏れに見えるが、unique衝突時の再生成・冪等性確認と直列化失敗は同じではない。機械的な共通化は二重決済や再送不能につながる。
- **改善案**: 経路別に再試行対象、上限、失敗時応答、トランザクション境界、ロック順を整理する。共通化はこの表と決済仕様が承認された後だけ。再試行可能エラーの範囲をついでに広げない。
- **検証**: 期限切れ/使用済み、同じキーと異なる内容、在庫競合、台帳失敗時rollback、取消の二重実行、リトライ上限を隔離環境で確認。

### D08 — DTO・ページング・エラー契約が経路ごとに異なる【提案のみ・中〜高リスク】

- **根拠**: `src/lib/api/fetch-json.ts` はJSONをジェネリック型として扱い、実行時schema検証をしない。`src/lib/api/pagination.ts` は既定50/最大100件だが、APIには配列と `items/nextCursor` 等のオブジェクトが混在する。`src/lib/errors.ts`、`src/lib/actions/types.ts`、個別routeのエラー表現も異なる。
- **負債・影響**: 呼出元の思い込みで部分データを全件と扱ったり、形式変更に気付かない可能性がある。ただし、形式の差だけで現在のバグとは断定しない。
- **改善案**: 変更したい経路一つでproducer/consumer/公開範囲を列挙し、現形式の型と契約テストを先に作る。JSONやstatusの統一、runtime validationの拒否条件追加は互換性の承認後。D02以外のエラー一括変更はしない。
- **検証**: 0件/境界件数/次ページ、null・不足項目、401/403/500、通信失敗。エラーを空配列成功に変えず、内部例外文字列の公開範囲も広げない。

### D09 — 日付境界と集計範囲の仕様が一か所にまとまっていない【提案のみ・仕様確認】

- **根拠**: `src/lib/actions/content.ts:183`、`src/lib/actions/news.ts:208`、`src/app/api/content/published/route.ts:14` の公開判定はプロセスのローカル時刻で `setHours` を行う。別にJST表示と `src/lib/time/zoned-date.ts` の店舗TZ処理が存在。`src/app/api/players/play-time-summary/route.ts:8` は90日/50セッション/200イベントに制限する。
- **負債・影響**: 公開境界が環境TZに依存する可能性と、集計上限を見落とす可能性がある。すべてをUTC/JSTに統一したり上限を外すことは仕様変更になる。
- **改善案**: 質問3を確定後、公開期間の純粋判定と用途別の表示/集計契約を整理する。DOBの `@db.Date` と瞬間を表すDateTime、訪問日文字列は別概念として維持する。
- **検証**: TZを変えた日付跨ぎ、開始/終了当日、月境界、DOBのずれ、上限超過データ。期待値はプロダクトの回答で確定し、実装に合わせて捏造しない。

### D10 — 翻訳辞書とDOM書換えの所有範囲【提案のみ・中リスク】

- **根拠**: `src/lib/i18n.tsx`、`src/lib/dynamic-i18n.ts`、`src/lib/ui-translation-overrides.ts`、`src/components/global-i18n-bridge.tsx:233` のMutationObserver、複数JSON辞書が併存する。
- **負債・影響**: Reactの表示内容と後処理の翻訳が複数箇所で管理される。同じ文言の更新先や動的追加時の挙動が分かりにくい。
- **改善案**: 一つの画面で翻訳の入口と優先順位を記録し、今後の追加先を明示する。fallback・overrideを死コードとして削除したり、全画面を新i18n方式へ移行しない。
- **検証**: `tests/player-language-integrity.spec.ts`、`tests/email-auth.spec.ts`、対象モーダル・動的エラー・言語切替。金額、固有名詞、入力値が翻訳されないことも確認。

### D11 — 運用スクリプトの副作用と検査範囲【提案のみ・高リスク】

- **根拠**: `scripts/repair-production-data.ts:650` はimport時にもmainへ進み、独自の環境読込・TLS分岐を持つ。`scripts/preflight-production-data.ts`、`scripts/audit-ledger.ts` にも運用向けDB処理がある。アプリtsconfigはscriptsを除外し、QA用tsconfigの対象は一部である。
- **負債・影響**: テストのためのimportがDB接続へ進む危険があり、アプリの型検査成功だけでは運用コードを検査できない。repair/auditには利用者の未コミット作業がある。
- **改善案**: 現変更を保全した上で、将来は計画生成の純粋処理とCLI実行を分け、entrypoint guardを付ける。既存のdry-run、backup、権限制限、stale plan検知、トランザクションを維持する。独自TLS設定の廃止・統一は運用確認後。
- **検証**: fake DBによる計画/適用対象のテスト、importだけでは接続しないテスト、隔離DBで差分・rollback確認。dry-runでも本番接続を伴うため今回実行しない。

### D12 — 環境・DB権限・デプロイ説明の不整合【提案のみ・高リスク】

- **根拠**: manifest/CIはNode 22系、今回のローカルは26系。`render.yaml` と `server.ts` がある一方、`wrangler.jsonc` は `.open-next` を指すが対応build scriptはmanifestにない。`docs/adr/0002-database-roles.md:12` のNOBYPASSRLS方針と15行以降の段階移行説明、25行のSQLに整合しない部分がある。
- **負債・影響**: 再現環境が揃いにくく、未完成のDB権限切替を実施すると全アクセス拒否になり得る。設定の存在だけでは実稼働先や不要設定を判断できない。
- **改善案**: まず検証をNode 22.17.0へ合わせる。DB/TLS設定の正本、実ロールとRLSポリシー、運用先を担当者に確認し、ADRを修正する案を出す。設定削除、ロール作成、TLS緩和、インフラ切替は行わない。
- **検証**: 設定名と用途の静的照合。実権限検証は許可されたステージング等で別途実施。READMEやCIから本番反映済みとは推測しない。

### D13 — ポイントサマリーで台帳読込が重なる【提案のみ・計測先行】

- **根拠**: `src/lib/actions/points.ts:462` の `getPlayerPointsSummary` は `getPlayerBalance` を呼び、同536行で `calculatePlayerBalanceDetail` を再度呼ぶ。残高計算は `src/lib/points/balance.ts` で対象台帳を取得する。
- **負債・影響**: 同じ要求内で類似の台帳走査が重なり、履歴増加時に負荷になる可能性がある。今回、件数・クエリ時間・実障害は測定していない。
- **改善案**: 許可されたfixtureでquery数と時間を測定後、一回の計算結果を共有する案を比較する。認可、as-of時刻、一貫性、負債・期限計算を維持。末尾N件、キャッシュ残高、`balanceAfter` への置換はしない。
- **検証**: 大量台帳、期限切れ、未来の有効日時、取消、負残高補償を含む `balance-calculation.test.ts` / `balance.test.ts` の結果一致と計測値を提示する。

### D14 — 旧機能・seed・未使用候補の名前と実態【提案のみ・削除禁止】

- **根拠**: READMEは旧交換の新規受付終了と履歴保持を明記するが、providerには旧交換の読込が残る。`src/lib/mock-store/selectors.ts` の残高helperは検索上利用が限定的。`src/lib/mock-store/seed.ts` は空状態ではなくサンプルデータを作り、providerの初期化とresetから使われる。
- **負債・影響**: 「mock」「旧」という名前で不要と判断しやすい一方、保存互換性や初期表示に影響する。サーバーの正規残高と単純なブラウザselectorを混同する危険もある。
- **改善案**: 静的import・再export・動的import・route・テスト・運用利用を調べ、候補一覧と維持理由だけを作る。質問4への回答と証拠が揃うまで関数、モデル、seed、旧URLを削除しない。
- **検証**: キャッシュなし/旧キャッシュ/通信失敗/ログアウト、旧URL、過去の交換データ。検索結果ゼロだけを削除の根拠にしない。

### D15 — 検証範囲がコマンド名から分かりにくい【提案のみ・低〜中リスク】

- **根拠**: `package.json` のlintは3ページ限定。`vitest.config.ts` はnode環境で `.test.ts` のみ。DB並行性suiteにはenv条件があり、providerは独自のhookテスト基盤を使う。`src/components/mock-reset-button.test.ts` 等にはソース文字列検査がある。
- **負債・影響**: 全体lint、ブラウザ操作、DB競合まで検証済みだと誤認しやすい。一方、ソース検査や既存の限定lintには回帰防止の目的があり、単に削除すべきではない。
- **改善案**: 最終報告で範囲とskipを明記し、今回触る変換・応答について不足する挙動検証だけを補う。全体lint導入、テスト基盤刷新、全体カバレッジ目標の新設は今回しない。
- **検証**: 対象テストが実際に収集・実行されたログを確認。型検査・ユニット・DB・E2Eの結果を別々に記録し、相互に代用しない。

## Implementation Phases

### Phase 0 — 基準と検証条件を確定する

質問1〜2の回答または既存の明示許可を記録する。Git状態、既存差分、Node、対象ファイル、baselineを確認する。main基準へ変更する場合はこの文書の該当箇所を再検証し、既に直っている負債を除外する。

**終了条件**: 編集してよい基準とファイル、保護する既存差分、実行可能な検証が明確。baseline未実行は理由付きで識別されている。必要な安全網が実行できなければ依存するコード変更へ進まない。

### Phase 1 — 変わってはいけない結果を固定する

D02のHTTP status・本文・ログと旧exportを既存テストで確認する。D04は既存providerテストを読み、日時・nullableフィールド、active/historyの順序・重複、利用者切替の保護を確認する。不足があれば最小限のfixtureとテストを先に追加する。D03は既存変更の同等性を調べ、必要な検証だけを選ぶ。

**終了条件**: 変更対象の意味を示す検証がbaselineで通る。既存不具合を見つけた場合は別件として記録し、正しい仕様が不明な箇所は止める。

### Phase 2 — 文書と既存の小さな整理を扱う

D01の確認済み記述を更新する。D03の移動を引き継ぐ場合、利用者の変更として記録し、不要な再編集を避ける。既存のHTML監査資料や `a.md` は変更しない。

**終了条件**: 文書の各更新に根拠があり、日時関数の参照が解決する。既存差分が保全され、無関係な画面変更が増えていない。

### Phase 3 — 小さな責務分離を一件ずつ行う

先にD02を実装・検証する。完了後、D04のセッション変換だけを抽出・型付けする。providerのeffect、依存配列、世代管理、認証・storage、非同期取得の構成はこの抽出に含めない。D02とD04を同時に大きく編集しない。

**終了条件**: 対象テストと型検査が通り、旧export/JSON/localStorage/配列順序が維持される。コード移動以外の仕様差分がない。

### Phase 4 — 境界と検証結果を確認する

共通APIが管理画面moduleに依存しなくなったこと、mapperがDB・認証・永続化の副作用を持たないこと、クライアントにサーバー依存が入らないことを確認する。許可された範囲で全ユニット、対象E2E、ビルドを実行する。対象変更と無関係なDB/決済経路へ新たな実装を広げない。

**終了条件**: 新規失敗ゼロ、既存失敗は前後比較付き。ビルドの復元処理を含め既存ファイルの内容を確認し、意図しない生成差分がない。

### Phase 5 — 大きな変更は提案として完結させる

D05〜D15について、現在も成立するか、追加証拠、推奨する次の一手、必要な仕様回答・検証を短く報告する。未使用候補や設定不整合を理由に削除・migration・運用処理へ進まない。

**終了条件**: Objectiveの限定範囲と検証結果を報告し、提案のみの項目を実装済みと数えていない。今後の追加作業は具体的な別タスクとして渡せる。

## Verification Requirements

- まず狭い検証を実行し、関係するテストと型検査へ広げる。成功後に新しい変更・失敗・懸念がなければ同じ検証を何度も繰り返さない。
- D01は事実・参照先の確認。D02は純粋判定と実際のHTTP応答の契約。D03は移動前後の同等性とimport解決。D04は変換契約とproviderの認証・非同期回帰検証を必須とする。
- エラーを検証する場合は、statusだけでなく空配列成功にならないこと、ユーザー向け文言、ログの発生条件も確認する。
- DB並行性を検証したと報告するには専用envを設定し、非skipで実DBテストが実行されている必要がある。モックの成功はロック・constraintの証拠にならない。
- E2Eは `playwright.config.ts` と `scripts/start-e2e-server.ts` の隔離条件を維持する。本番アカウント、実メール、実画像をfixtureにしない。
- テスト結果はコマンド・対象SHA/作業差分・Node・終了コード・pass/fail/skipを記録する。未実行と失敗を分ける。カバレッジを測っていなければ数字を推定しない。
- 最終的に `git diff --check` と開始時との差分比較を行う。未追跡ファイルも別途確認し、利用者の既存編集、`package-lock.json`、設定ファイル、生成物が無断変更されていないことを確認する。

## Reporting Format

実装担当は、日本語で次の内容を簡潔に報告する。詳細が長い場合は `docs/refactor-report.md` にまとめる。

```text
ブランチ・分析/実装基準:
  HEAD、既存変更を含めたか、commit/pushしたか
今回変更したファイル:
  ファイル / 目的 / 対応するD番号
実施結果:
  D01、D02、D03、D04それぞれの実施・対応済み・保留と根拠
維持を確認した挙動:
  認可、応答、日時、キャッシュ、非同期処理の該当部分
検証:
  コマンド / 環境 / 終了コード / pass・fail・skip / baselineとの差
未実行:
  コマンドと理由、完了判断への影響
既存作業の保全:
  自分の差分と元から存在した差分、想定外の変更の有無
残る提案・必要な次の作業:
  D05〜D15のうち根拠があるもの、必要な回答、影響範囲
```

件数の多さやファイルの短さを成果にしない。危険な変更を見送り、互換性を保つ小さな改善を検証できたことを示す。

## Out-of-scope Items

- 新機能、UI再設計、文言・料金・ポイント条件・公開期間・集計範囲の仕様変更。
- Auth.js/Supabase認証の移行、JWT/ロール/認可ルールの変更、メール送信フロー変更。
- DB schema/過去migration/RLS/ロール変更、保存済みデータの修復・削除、seed・reset・本番監査の実行。
- 決済・稼働訂正のトランザクション、ロック、再試行、金額・丸め・有効期限の再設計。
- mock store廃止、localStorageの互換性破棄、旧交換モデル/URL/関数の一括削除。
- 新しいデータ取得・i18n・テスト・状態管理ライブラリ、ORM変更、依存一括更新、全体lint/整形。
- Cloudflare/Render等の移行、TLS検証の緩和、デプロイ、外部サービスへの書込み。
- この文書で実装対象としていないリモートブランチの取込み・マージ・削除。

対象外の作業が必要だと判明した場合、原因、変更案、対象ファイル、検証方法を提案し、現在の限定範囲から自動的に拡大しない。
