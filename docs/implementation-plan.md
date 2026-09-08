# 実装プラン

> 当初の計画・見積もりを残した履歴文書です。SWR、画像ストレージ、旧交換など、現在の実装と異なる記述があります。残作業の判断には [handoff.md](./handoff.md)、[README](../README.md)、対象コードとテストを確認してください。

本書は実装フェーズ分割と工数見積もりを扱う。データモデル・状態遷移・権限・API・UI詳細などの**システム設計**は [system-design.md](./system-design.md) を参照。デザイントークンは [DESIGN.md](./DESIGN.md)、要件は [requirements.md](./requirements.md) を参照。

---

## 技術スタック

| レイヤー | 技術 | 選定理由 |
|---------|------|---------|
| フレームワーク | Next.js 15 (App Router, Server Actions 優先) | SSR/API Routes 内蔵、型安全 |
| 言語 | TypeScript | 型安全性、リファクタ耐性 |
| スタイリング | Tailwind CSS v4 | DESIGN.md のトークンをCSS変数で管理 |
| DB | PostgreSQL (Render Managed) + btree_gist拡張 | GIST排他制約・部分ユニークを活用 |
| ORM | Prisma | 型安全なクエリ、マイグレーション管理 |
| 認証 | NextAuth.js v5 | Credentials Provider + JWT で role/scope_id 保持 |
| バリデーション | Zod | Server Action と RHF の両側で同一スキーマ |
| 画像ストレージ | **Cloudflare R2（S3互換）** | 個人情報画像のセキュアな保管、egress無料 |
| リアルタイム | SWR（5〜10秒ポーリング） | MVPは割り切ってSSE/WSは採用しない |
| UIコンポーネント | 自前（DESIGN.md 準拠） | デザインシステムに完全準拠 |
| テスト | Vitest + Playwright | ユニット + E2E |
| デプロイ | Render | Web Service + Managed PostgreSQL。Git push で自動デプロイ |

---

## データベース設計のハイライト

詳細テーブル定義は [system-design.md §1](./system-design.md) を参照。実装時に押さえるべき物理設計ポイント：

- **ポイントは台帳方式** (`point_ledger_entries`): grant/expire/exchange_reserve/adjust/point2_* を統一
- **金額は `*_amount_minor` (bigint)** と `currency_code` に分離（浮動小数誤差回避）
- **部分ユニークインデックス**
  - `sessions(player_id) WHERE status IN ('active','on_break')` — 同時アクティブセッション1つ
  - `sessions(current_table_id, current_seat_no) WHERE status IN ('active','on_break')` — 席重複禁止
- **GIST排他制約** (`exchange_rates`): `(country_id, tstzrange(effective_from, effective_to))` で期間重複物理禁止
- **アクター参照**: `(actor_type, actor_id)` を素直に保持（VIEWは作らない）
- **1クール(30日)**: テーブル化せず、`promo_applications.admin_reviewed_at` 基準にアプリ層で算出
- **プロモ/広告は統合**: `promotions` 1テーブル + `kind` (promo/ad) + `sponsor_name?` + `placement` で両用途
- **画像はオブジェクトキー**: DBにはkeyのみ、URLは都度プレゼンドで発行

### エンティティ一覧

```
countries ── poker_rooms ── tables
                └── shop_staffs (room_id, 1店舗専属)
countries ── exchange_rates (GIST排他)

players ──┬── promo_applications ── shop_approvals (N:M)
          ├── player_cards (room_id × card_number)
          ├── availabilities (country, date range, time_slot)
          ├── sessions ── session_events (スナップショット列)
          ├── point_ledger_entries (台帳)
          └── point_exchange_requests ── exchange_menus

admins / shop_staffs
campaigns ── point_rules (type, params jsonb)
promotions (kind: promo/ad で統合、placement列)
```

---

## フェーズ別実装計画

### Phase 0: プロジェクト基盤（1.5日）

- Next.js 15 + TypeScript + Tailwind v4 初期化
- PostgreSQL `btree_gist` 拡張の有効化
- Prisma スキーマ定義（約18テーブル）
- 共通UIコンポーネント（Button/Input/Card/Table/StatusTag/Modal/Toast/Layout/ProgressStepper）
- NextAuth v5（JWT に role / scope_id を格納）
- ロール別 middleware + layout 守り
- 共通ヘルパ: `requireRole`, `requireShopContext`, `requirePlayerOwnership`, `db.shopScoped`
- Zod 共通プリミティブ（`zEmail`, `zPassword`, `zAlphaUpper` 等）
- TZ ユーティリティ (`src/lib/time/`)
- Cloudflare R2 クライアント + `/api/uploads/sign` + `/api/images/[key]` プロキシ
- Vitest / Playwright の設定

---

### Phase 1: 認証・3段階登録・プロフィール（2日）

- ①仮登録（`signUpPlayer`）: 本名アルファベット+スクリーンネーム+メール+パスワード
- ログイン（3ロール分岐、NextAuth v5 Credentials）
- プロフィール画面（段階別カードの出し分け）
- `registration_stage` 列の更新ロジック
- 初期 admin アカウントの seed スクリプト
- shop_staff の `must_change_password` フロー

---

### Phase 2: マスタデータ・店舗スタッフ管理（2日）

**管理者**
- 国マスタ CRUD（タイムゾーン・通貨コード必須）
- ポーカールーム CRUD（国→店舗の親子）
- テーブルマスタ CRUD
- 店舗スタッフアカウント作成（1店舗専属、初期PW発行）

**店舗スタッフ**
- 自店舗テーブル編集
- 初期パスワード変更

---

### Phase 3: 稼働可能日登録（1日）

- プレイヤー: 日付範囲 + 時間帯区分（4区分、同日複数OK）、対象国
- 管理者・店舗スタッフ: 承認済プレイヤーの稼働可能日を閲覧

---

### Phase 4: プロモ申込 + 店舗認証フロー（2日）

**プレイヤー**
- `/api/uploads/sign` 経由でパスポート・フライト画像アップロード
- 進捗表示（軽量版: 「管理者承認:済 / 店舗認証: 2/3店舗」テキスト + 店舗別ステータスタグリスト）
- ③プレイヤーズカード番号入力（本人 or スタッフ代行）

**管理者**
- プロモ申込一覧 → 承認/却下
- 承認時トランザクション: 対象国 active room 全件に `shop_approvals(pending)` 一括INSERT
- 却下された `shop_approvals` を `pending` に戻す `reopenShopApproval` ボタン

**店舗スタッフ**
- 自店舗宛 `shop_approvals` 一覧 → 承認/却下

**補足**
- shop_approvals の自動expireは実装しない（pendingの放置可、管理者の手動操作で対応）

---

### Phase 5: 稼働セッション管理（コア機能）（3日）

**プレイヤー**
- 稼働開始（承認済店舗のみ選択肢、テーブル→レート（店舗マスターから選択）→席（タップ選択）→開始時刻）
- 稼働中画面（リアルタイム経過時間、休憩/復帰/席移動/テーブル移動/終了）
- `getActiveSession` による再訪時復元

**DB制約**
- 部分ユニークインデックス2本を有効化
- `session_events` のイベント追記は必ずトランザクションで sessions.current_* も更新

**管理者・店舗スタッフ**
- 全/自店舗セッション一覧・詳細（タイムライン）
- 強制終了

**ロジック**
- 状態遷移整合性チェック（on_break 中の seat_change/transfer を拒否）

---

### Phase 6: 席ステータス可視化UI（1.5日）

- `/shop/dashboard` 席グリッド（スマホ縦2列を基本、タブレット・PCでも同じ縦レイアウトを中央寄せ）
- 色分け（青/黄/グレー + 選択リング）
- タップでボトムシート or ポップオーバー（`forceBreak`/`forceResume`/`forceSeatChange`/`forceTransfer`/`forceEndSession`）
- SWR 5秒ポーリング（`getFloorSnapshot`）
- 楽観更新は**使わない**（整合性優先）、操作後サーバー確定を待って再描画
- 操作ボタンは送信中 disabled で二重送信防止

---

### Phase 7: 稼働ログ編集（1日）

- 管理者・店舗スタッフが `session_events` の時間・レート・席・テーブル・イベント種別を編集
- 編集者を `edited_by_actor_*` + `edited_at` に記録
- 編集後は `total_*` を再計算して `sessions` に上書き
- `point_ledger_entries` の `status=pending` 分は削除→再計算、`approved` 分は保持（要警告メッセージ）

---

### Phase 8: 稼働時間集計・多通貨換算（1.5日）

- イベントベース実稼働時間算出（純粋関数 `calculatePlayMinutes(events)`）
- レート別分割集計（`calculateRateSplits(events)`）
- タイムゾーン変換ユーティリティの整備（DB=UTC、表示=店舗ローカル or JST切替）
- 換算レート管理画面（管理者）: 新規作成時に既存行の `effective_to` をクローズ、GIST制約で期間重複物理禁止
- `get_rate(country_id, at_time)` ヘルパ関数（PostgreSQL関数 or TSヘルパ）

---

### Phase 9: ポイントルールエンジン（2.5日）

**管理者**
- キャンペーン CRUD
- ポイントルール CRUD（`type` + `params jsonb` を型別 Zod で検証）
- 1クール=30日（`promo_applications.admin_reviewed_at` 基準でアプリ層ヘルパ `getCurrentCool(playerId)` を用意）
- 有効期限1年（最終稼働日起算、追加付与で延長）

**計算エンジン**
- `calculatePoints(session, rules, cool, rates) → LedgerEntry[]`（純粋関数）
- 冪等性: `UQ (session_id, rule_id)` で重複付与防止
- セッション終了時にトランザクション内で `point_ledger_entries(status=pending)` を複数件INSERT
- Vitest でテーブル駆動テスト20ケース以上（継続/達成/レート切替/換算レート変更境界/編集後再計算）
- 未承認ポイント（ミッション達成型）: MVPに昇格。プロモーションごとの付与ポイント設定、ミッション進捗追跡、消化中の通常ポイント停止ロジックを実装

**Cron**
- `/api/cron/point-expiry`: 日次、`expires_at < now` の残高に対して `expire` エントリを追記

---

### Phase 10: ポイント付与承認 + 店舗支払金額サマリ（1.5日）

**承認ワークフロー**
- 一覧 → 一括選択 → 承認/却下（店舗 or 管理者のOR承認）
- 承認時に `status=approved` → `applied` に遷移、`balance_after` を更新

**店舗支払金額サマリ**
- 期間フィルタ付き、プレイヤー別+合計（地域通貨）
- `session_events.rate_amount_minor` を元に集計（換算レート変更の影響を受けない）

---

### Phase 11: 履歴・ポイント閲覧（1.5日）

- プレイヤー: 稼働履歴 + セッション詳細（タイムライン+移動履歴）+ ポイント残高・履歴（円建て、有効期限）
- 店舗スタッフ: 自店舗プレイヤーの稼働履歴
- 管理者: 全プレイヤー横断のポイント履歴管理、プレイヤー詳細のポイントサマリ

---

### Phase 12: ポイント交換（1.5日）

- 宿泊メニュー CRUD（管理者）
- プレイヤー: メニュー選択 → `requestExchange`（残高 FOR UPDATE、balance チェック）
- 管理者: 一覧 → 承認（`exchange_reserve` ledger追記、トランザクション）/ 却下
- 承認後画面に公式LINE QR + URL

---

### Phase 13: プロモーション + トップページ（1.5日）

- トップページ（縦スクロール型、BLUFF&Catch参考）
  - Hero（`promotions.kind=ad, placement=top_hero`）
  - 注目プロモ（`kind=promo`）・トーナメント情報・ニュース・Inline広告（`kind=ad, placement=inline`）
- プロモーションCRUD（`kind`/`placement`/`sponsor_name?`/表示期間・順を1つの管理画面で扱う）
- プレイヤーホーム上部の「次の行動カード」

---

### Phase 14: 仕上げ・品質保証（2.5日）

- スマホファースト最終調整（全ロール共通: モバイル縦1カラム / ボトムタブ / max-width 560px）
- E2E クリティカルパス1本: 登録→プロモ申込→管理者承認→店舗認証→カード登録→稼働開始→休憩→テーブル移動→終了→ポイント承認→残高→交換リクエスト→承認
- E2E 副次: パスポート画像の他プレイヤー直叩き→403
- ポイント計算・多通貨換算のバリデーション
- 席UIの実機確認（スマホ実機を最優先）
- TZ境界テスト（深夜稼働・月またぎ・1クール境界）
- Render デプロイ + R2 環境変数 + 本番DB + `btree_gist` 有効化

### Phase 15: 実機テストプレイ（5/12会議決定）

- スタッフ6名による実機テストプレイを実施
- テスト対象: プレイヤー登録→セッション開始→休憩/再開→席移動→終了→ポイント確認の一連フロー
- 店舗スタッフ側: 席マップ操作、セッション管理、ポイント承認の実運用確認
- スマートフォン実機（iOS / Android）でのUI・操作性検証
- 発見した不具合・改善要望を収集し、リリース前に対応

---

## フェーズ依存関係

```
Phase 0 ── Phase 1 ── Phase 2 ── Phase 3 ── Phase 4 ── Phase 5 ── Phase 6
                                                                     │
                                              Phase 7 ── Phase 8 ── Phase 9
                                                                     │
                                              Phase 10（Phase 1後いつでも）
                                                                     │
                                                           Phase 11（全完了後）
                                                                     │
                                                           Phase 14: 品質保証
                                                                     │
                                                           Phase 15: 実機テストプレイ
```

---

## 工数見積もり（AIコーディング前提）

> **前提**: Claude Code 等のAIコーディングツール活用、1人のエンジニアが開発。
> 1日 = 実作業6〜8時間。

| Phase | 内容 | 見積もり |
|-------|------|---------|
| 0 | プロジェクト基盤（簡易版: GIST不要・約12テーブル・Vercel Blob） | **1日** |
| 1 | 認証・3段階登録・プロフィール | **2日** |
| 2 | マスタデータ・店舗スタッフ管理 | **2日** |
| 3 | プロモ申込 + 店舗認証（簡易版: 管理者直接割当） | **1日** |
| 4 | 稼働セッション管理（簡易版: 開始/休憩/復帰/終了の4状態のみ） | **2日** |
| 5 | 稼働時間集計（簡易版: JST固定・レート別分割なし） | **0.5日** |
| 6 | ポイントルールエンジン（継続付与型・達成報酬型） | **2.5日** |
| 7 | ポイント付与承認 | **1日** |
| 8 | 履歴・ポイント閲覧（簡易版: リスト表示のみ） | **0.5日** |
| 9 | ポイント交換（簡易版: 自由記述+LINE誘導） | **0.5日** |
| 10 | プロモ（広告統合） + トップページ（シンプル版） + 詳細ページ（簡易版） | **1日** |
| 11 | 仕上げ・品質保証（E2E 1パス + ポイント計算テスト + デプロイ） | **1.2日** |

### サマリー

| 区分 | 日数 |
|------|------|
| 全フェーズ合計 | **15.2日** |
| **クリティカルパス所要日数** | **15.2日（約3週間）** |
| バッファ（未確定仕様・手戻り 20%） | **+3日** |
| **現実的な見込み** | **18.2日（約3.5〜4週間）** |

### 人月ベース

人月単価30万円で算出:

| 項目 | 値 |
|------|---|
| MVP人月換算 | **約2.78人月** |
| お見積もり（30万/人月） | **約83万円** |
| 市場価格（フリーランス） | 149〜300万円 |
| 市場価格（中小Web制作） | 222〜452万円 |
| 市場価格（大手SIer） | 452〜913万円 |

### Phase2（MVP後の追加開発: 約1.97人月 / 10.7日）

MVP簡素化で削った機能をフル仕様に引き上げるフェーズ。MVP + Phase2 = 4.75人月（旧MVP見積相当）。

| Phase | 内容 | 見積もり |
|-------|------|---------|
| P2-1 | 稼働可能日登録 | **1日** |
| P2-2 | 席ステータス可視化UI（色分け + タップ操作） | **1.5日** |
| P2-3 | 稼働ログ編集 + 再計算ロジック | **1日** |
| P2-4 | 多通貨・換算レート管理（GIST排他・btree_gist） | **1日** |
| P2-5 | 店舗支払金額サマリ | **1日** |
| P2-6 | TopページUI刷新（エディトリアル・カルーセル・レスポンシブナビ） | **1日** |
| P2-7 | 管理者ダッシュボード（KPIサマリ） | **0.5日** |
| P2-8 | i18n文字列管理基盤 | **1日** |
| P2-9 | 集約ナビゲーションページ | **0.3日** |
| P2-10 | MVP機能強化（テーブル移動/メニューCRUD/一斉配信/TZ切替等） | **2.8日** |

### MVP最小化で削減した主要項目

| 箇所 | 削減 | 代替手段 |
|------|------|---------|
| 稼働可能日登録 | -0.2人月 | LINEで口頭連絡 |
| 席ステータス可視化UI | -0.3人月 | 稼働中プレイヤー一覧リスト |
| 稼働ログ編集 | -0.15人月 | 管理者がDB直接修正 |
| 多通貨・換算レート | -0.2人月 | 円建て固定（単一国運用） |
| 店舗支払金額サマリ | -0.15人月 | スプレッドシート |
| テーブル移動・席移動 | -0.2人月 | 終了→再開始で運用 |
| ~~達成報酬型ポイント~~ | ~~-0.15人月~~ | **MVPに復帰** |
| 交換メニューCRUD | -0.15人月 | 自由記述リクエスト |
| 店舗認証一斉配信 | -0.07人月 | 管理者が手動割当 |
| TZ切替・レート別集計 | -0.1人月 | JST固定 |
| TopページUI刷新 | -0.15人月 | シンプルなカードリスト |
| 管理者ダッシュボード | -0.1人月 | 各画面へ直接遷移 |
| i18n基盤 | -0.15人月 | 日本語ハードコードで開始 |
| 基盤簡素化(GIST/R2) | -0.15人月 | 単一通貨なら不要 |
| テスト簡素化 | -0.15人月 | E2E 1パス+ポイント計算のみ |

---

## MVP外にした項目（後続フェーズ）

| 項目 | 理由 |
|------|------|
| ポイント2（事前配布型） | 初期運用ではポイント1のみで成立。切替ロジックは複雑度が高いため後続 |
| テーブル移動履歴専用画面 | セッション詳細内の表示でカバー可 |
| LINE Messaging API本格連携 | MVPは公式LINE URL 掲示のみ |
| 本格広告プラットフォーム | MVPは管理者手動入稿で対応 |

## リスク要因

詳細は [system-design.md §16](./system-design.md) を参照。主な懸念:

- 席UIのレースコンディション（→ 部分ユニーク + 楽観ロック）
- ポイント計算のテスト網羅（→ 純粋関数 + テーブル駆動20ケース以上）
- TZ境界のバグ（→ TZ変換1箇所集約 + 境界E2E）
- パスポート画像の権限漏れ（→ URL発行を1関数集約 + 直叩きE2E）
- 法律調査の結果次第で広告コピー・コンテンツ運用が変わる可能性

---

## ディレクトリ構成

[system-design.md §18](./system-design.md) を参照。
