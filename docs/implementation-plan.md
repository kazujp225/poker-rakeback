# 実装プラン

## 技術スタック

| レイヤー | 技術 | 選定理由 |
|---------|------|---------|
| フレームワーク | Next.js 15 (App Router) | SSR/API Routes 内蔵 |
| 言語 | TypeScript | 型安全性、リファクタ耐性 |
| スタイリング | Tailwind CSS v4 | DESIGN.md のトークンをCSS変数で管理 |
| DB | PostgreSQL (Render) | Render の Managed PostgreSQL を利用 |
| ORM | Prisma | 型安全なクエリ、マイグレーション管理 |
| 認証 | NextAuth.js v5 | Credentials Provider + セッション管理 |
| バリデーション | Zod | フォーム・API 双方で型安全なバリデーション |
| UIコンポーネント | 自前（DESIGN.md 準拠） | デザインシステムに完全準拠 |
| テスト | Vitest + Playwright | ユニット + E2E |
| デプロイ | Render | Web Service + Managed PostgreSQL。Git push で自動デプロイ |

---

## データベース設計

### エンティティ一覧

```
countries          国マスタ
├── poker_rooms    ポーカールーム（店舗）
│   ├── tables     テーブル
│   └── rates      レート（店舗自由入力）
│
players            プレイヤー（店舗フリー）
├── availabilities 稼働可能日（複数範囲）
├── sessions       稼働セッション
│   └── session_events  セッションイベント（開始/休憩/復帰/移動/終了）
├── point_histories     ポイント付与履歴
└── point_exchanges     ポイント交換履歴

admins             管理者
shop_staffs        店舗スタッフ（複数店舗所属可）
├── shop_staff_rooms    店舗スタッフ↔ルーム中間テーブル

campaigns          キャンペーン
└── point_rules    ポイントルール（継続付与型/達成報酬型）

promotions         プロモーション
```

### 主要テーブル定義

#### countries

| カラム | 型 | 説明 |
|--------|------|------|
| id | UUID | PK |
| name | VARCHAR | 国名 |
| code | VARCHAR | 国コード（JP, PH, KR 等） |
| status | ENUM | active / archived |
| created_at | TIMESTAMP | 作成日時 |

#### poker_rooms

| カラム | 型 | 説明 |
|--------|------|------|
| id | UUID | PK |
| country_id | UUID | FK → countries |
| name | VARCHAR | ルーム名 |
| description | TEXT | 説明 |
| status | ENUM | active / archived |
| created_at | TIMESTAMP | 作成日時 |

#### tables

| カラム | 型 | 説明 |
|--------|------|------|
| id | UUID | PK |
| room_id | UUID | FK → poker_rooms |
| name | VARCHAR | テーブル名/番号 |
| status | ENUM | active / archived |

#### rates

| カラム | 型 | 説明 |
|--------|------|------|
| id | UUID | PK |
| room_id | UUID | FK → poker_rooms |
| label | VARCHAR | レート表示名（例: "1/2 NLH", "5/10 PLO"） |
| description | TEXT | 補足説明 |
| sort_order | INT | 表示順 |
| status | ENUM | active / archived |

#### players

| カラム | 型 | 説明 |
|--------|------|------|
| id | UUID | PK |
| email | VARCHAR | メールアドレス（ログインID） |
| password_hash | VARCHAR | パスワードハッシュ |
| display_name | VARCHAR | 表示名 |
| phone | VARCHAR | 電話番号 |
| status | ENUM | active / suspended |
| created_at | TIMESTAMP | 作成日時 |
| updated_at | TIMESTAMP | 更新日時 |

#### availabilities

| カラム | 型 | 説明 |
|--------|------|------|
| id | UUID | PK |
| player_id | UUID | FK → players |
| start_date | DATE | 開始日 |
| end_date | DATE | 終了日 |
| created_at | TIMESTAMP | 作成日時 |

#### sessions

| カラム | 型 | 説明 |
|--------|------|------|
| id | UUID | PK |
| player_id | UUID | FK → players |
| room_id | UUID | FK → poker_rooms |
| initial_table_id | UUID | FK → tables（開始時テーブル） |
| initial_rate_id | UUID | FK → rates（開始時レート） |
| current_table_id | UUID | FK → tables（現在テーブル） |
| current_rate_id | UUID | FK → rates（現在レート） |
| status | ENUM | active / on_break / completed / force_closed |
| started_at | TIMESTAMP | 開始日時 |
| ended_at | TIMESTAMP | 終了日時 |
| total_play_minutes | INT | 実稼働時間（分）、休憩除外 |
| total_break_minutes | INT | 休憩時間（分） |
| ended_by | ENUM | player / admin / shop_staff |
| created_at | TIMESTAMP | 作成日時 |

#### session_events

| カラム | 型 | 説明 |
|--------|------|------|
| id | UUID | PK |
| session_id | UUID | FK → sessions |
| event_type | ENUM | start / break / resume / transfer / end |
| table_id | UUID | FK → tables（移動先、移動時のみ） |
| rate_id | UUID | FK → rates（変更後、移動時のみ） |
| performed_by_type | ENUM | player / admin / shop_staff |
| performed_by_id | UUID | 操作者のID |
| timestamp | TIMESTAMP | イベント発生日時 |
| note | TEXT | 備考 |

#### campaigns

| カラム | 型 | 説明 |
|--------|------|------|
| id | UUID | PK |
| name | VARCHAR | キャンペーン名 |
| description | TEXT | 説明 |
| start_date | DATE | 開始日 |
| end_date | DATE | 終了日 |
| status | ENUM | active / ended / draft |
| created_at | TIMESTAMP | 作成日時 |

#### point_rules

| カラム | 型 | 説明 |
|--------|------|------|
| id | UUID | PK |
| campaign_id | UUID | FK → campaigns |
| type | ENUM | continuous（継続付与型） / achievement（達成報酬型） |
| rate_id | UUID | FK → rates（対象レート、null でレート不問） |
| room_id | UUID | FK → poker_rooms（対象ルーム、null でルーム不問） |
| points | INT | 付与ポイント数 |
| threshold_minutes | INT | 継続付与: X分ごと / 達成: 閾値（分） |
| description | TEXT | ルール説明 |
| status | ENUM | active / inactive |

#### point_histories

| カラム | 型 | 説明 |
|--------|------|------|
| id | UUID | PK |
| player_id | UUID | FK → players |
| rule_id | UUID | FK → point_rules |
| session_id | UUID | FK → sessions（紐づくセッション） |
| points | INT | 付与ポイント数 |
| balance_after | INT | 付与後の残高 |
| granted_at | TIMESTAMP | 付与日時 |

#### point_exchanges

| カラム | 型 | 説明 |
|--------|------|------|
| id | UUID | PK |
| player_id | UUID | FK → players |
| points_used | INT | 使用ポイント数 |
| balance_after | INT | 交換後の残高 |
| description | TEXT | 交換内容 |
| status | ENUM | pending / approved / rejected / completed |
| requested_at | TIMESTAMP | 申請日時 |
| processed_at | TIMESTAMP | 処理日時 |

#### admins

| カラム | 型 | 説明 |
|--------|------|------|
| id | UUID | PK |
| email | VARCHAR | メールアドレス |
| password_hash | VARCHAR | パスワードハッシュ |
| name | VARCHAR | 管理者名 |
| created_at | TIMESTAMP | 作成日時 |

#### shop_staffs

| カラム | 型 | 説明 |
|--------|------|------|
| id | UUID | PK |
| email | VARCHAR | メールアドレス |
| password_hash | VARCHAR | パスワードハッシュ |
| name | VARCHAR | スタッフ名 |
| status | ENUM | active / suspended |
| created_at | TIMESTAMP | 作成日時 |

#### shop_staff_rooms（中間テーブル）

| カラム | 型 | 説明 |
|--------|------|------|
| shop_staff_id | UUID | FK → shop_staffs |
| room_id | UUID | FK → poker_rooms |

#### promotions

| カラム | 型 | 説明 |
|--------|------|------|
| id | UUID | PK |
| title | VARCHAR | タイトル |
| body | TEXT | 本文 |
| image_url | VARCHAR | バナー画像URL |
| room_id | UUID | FK → poker_rooms（関連ルーム、任意） |
| display_start | DATE | 表示開始日 |
| display_end | DATE | 表示終了日 |
| sort_order | INT | 表示順 |
| status | ENUM | active / draft / archived |
| created_at | TIMESTAMP | 作成日時 |

---

## フェーズ別実装計画

### Phase 0: プロジェクト基盤

**ゴール**: 開発を始められる状態にする

- [ ] Next.js 15 + TypeScript プロジェクトの初期化
- [ ] Tailwind CSS v4 セットアップ、DESIGN.md のトークンをCSS変数に定義
- [ ] Prisma セットアップ、全テーブルのスキーマ定義
- [ ] DB マイグレーション実行
- [ ] 共通UIコンポーネントの実装（Button, Input, Card, Table, StatusTag, Layout）
- [ ] NextAuth.js v5 セットアップ（プレイヤー / 管理者 / 店舗スタッフの3種認証）
- [ ] ロールベースのミドルウェア（権限チェック基盤）
- [ ] Vitest / Playwright の設定

**前提条件**: なし

---

### Phase 1: 認証・プロフィール

**ゴール**: 3種のユーザーがログイン・操作できる状態にする

#### プレイヤー側
- [ ] 新規登録画面（メール + パスワード + 表示名）
- [ ] ログイン画面
- [ ] プロフィール編集画面
- [ ] ホーム画面のスケルトン（ログイン後のランディング）

#### 管理者側
- [ ] 管理者ログイン画面
- [ ] 管理者ダッシュボードのスケルトン
- [ ] プレイヤー一覧画面
- [ ] プレイヤー詳細画面

#### 店舗スタッフ側
- [ ] 店舗スタッフログイン画面
- [ ] 店舗ダッシュボードのスケルトン

**前提条件**: Phase 0 完了

---

### Phase 2: マスタデータ管理

**ゴール**: 稼働セッションの前提となるマスタデータを管理できる状態にする

#### 管理者側
- [ ] 国マスタ管理画面（CRUD）
- [ ] ポーカールーム管理画面（国の配下にルームを作成、CRUD + アーカイブ）
- [ ] テーブル管理画面（ルーム配下のテーブル CRUD）
- [ ] レート管理画面（ルーム単位でレート CRUD）

#### 店舗スタッフ側
- [ ] 自店舗テーブル管理画面（テーブルの追加・編集）
- [ ] 自店舗レート管理画面（レートの自由入力・編集）

#### API
- [ ] 国・ルーム・テーブル・レートの REST API（店舗スコープのフィルタリング含む）

**前提条件**: Phase 1 完了

---

### Phase 3: 稼働可能日の登録

**ゴール**: プレイヤーがプレイ可能な期間を登録し、管理者が把握できる状態にする

#### プレイヤー側
- [ ] 稼働可能日の登録画面（日付範囲ピッカー、複数範囲登録可）
- [ ] 登録済み稼働可能日の一覧・削除

#### 管理者側
- [ ] プレイヤー詳細画面に稼働可能日の表示を追加

#### API
- [ ] 稼働可能日の CRUD API

**前提条件**: Phase 1 完了（Phase 2 と並行可能）

---

### Phase 4: 稼働セッション管理（コア機能）

**ゴール**: プレイヤーが稼働を記録し、管理者・店舗スタッフが状況を把握できる状態にする

#### プレイヤー側
- [ ] 稼働開始画面（ルーム選択 → テーブル選択 → レート選択 → 開始）
- [ ] 稼働中画面
  - 経過時間のリアルタイム表示
  - 現在のルーム・テーブル・レート表示
  - 休憩ボタン（状態変更 → 休憩中表示に切替）
  - 復帰ボタン
  - テーブル移動ボタン（移動先テーブル・レート選択）
  - 終了ボタン（確認ダイアログ付き）
- [ ] ホーム画面にアクティブセッション表示を追加

#### 管理者側
- [ ] 稼働履歴管理画面（全セッション一覧、フィルタ、検索）
- [ ] セッション詳細画面（イベントタイムライン表示）
- [ ] セッション強制終了機能

#### 店舗スタッフ側
- [ ] 店舗ダッシュボードに稼働中プレイヤー一覧表示
- [ ] プレイヤー検索 → 離席カウント代行操作（休憩/復帰の記録）
- [ ] 自店舗のセッション強制終了機能
- [ ] 自店舗の稼働履歴画面

#### セッションイベントのロジック
- [ ] 状態遷移の整合性チェック（active→break→active、active→transferなど）
- [ ] 同時アクティブセッションの制限（1プレイヤー1セッション）
- [ ] イベントごとのタイムスタンプ記録
- [ ] 操作者（プレイヤー/管理者/店舗スタッフ）の記録

**前提条件**: Phase 2 完了（マスタデータが必要）

---

### Phase 5: 稼働時間集計

**ゴール**: セッション終了時に正確な稼働時間が自動算出される状態にする

- [ ] 稼働時間集計ロジックの実装
  - 全イベントのタイムスタンプから実プレイ時間を算出
  - 休憩時間を除外
  - テーブル移動ごとのレート別プレイ時間を算出
- [ ] セッション終了時の自動集計トリガー
- [ ] 集計結果のセッションレコードへの保存
- [ ] 休憩上限時間の超過チェック（ルール適用）
- [ ] 集計ロジックのユニットテスト

**前提条件**: Phase 4 完了

---

### Phase 6: ポイントルールエンジン

**ゴール**: 稼働実績に基づいてポイントが自動付与される状態にする

#### 管理者側
- [ ] キャンペーン管理画面（CRUD）
- [ ] ポイントルール管理画面
  - 継続付与型ルールの作成（対象レート、X分ごとにYポイント）
  - 達成報酬型ルールの作成（対象レート、通算X時間で Yポイント）
  - ルールの有効/無効切替

#### ポイント計算エンジン
- [ ] セッション終了時にアクティブなルールを評価
- [ ] 継続付与型: レート別の稼働時間からポイントを計算
- [ ] 達成報酬型: 通算稼働時間が閾値を超えたか判定
- [ ] ポイント付与履歴の記録（残高の整合性維持）
- [ ] ポイント計算ロジックのユニットテスト

**前提条件**: Phase 5 完了（稼働時間集計が必要）

---

### Phase 7: 履歴・ポイント閲覧画面

**ゴール**: プレイヤーと管理者が過去の稼働とポイント状況を確認できる状態にする

#### プレイヤー側
- [ ] 稼働履歴画面（セッション一覧、日付フィルタ、合計時間表示）
- [ ] セッション詳細画面（イベントタイムライン、テーブル移動履歴）
- [ ] ポイント残高・履歴画面（現在残高、付与履歴一覧、キャンペーン別表示）

#### 管理者側
- [ ] ポイント履歴管理画面（全プレイヤー横断、フィルタ・検索）
- [ ] プレイヤー詳細にポイントサマリーを追加

**前提条件**: Phase 6 完了

---

### Phase 8: ポイント交換

**ゴール**: プレイヤーがポイントを利用できる状態にする

> 交換先・レート・承認フローは未確定。確定次第、詳細設計を追加する。

#### プレイヤー側
- [ ] ポイント交換申請画面（使用ポイント・交換内容の入力）
- [ ] 交換履歴画面（ステータス表示: 申請中/承認/拒否/完了）

#### 管理者側
- [ ] ポイント交換申請一覧画面
- [ ] 承認/拒否操作

#### ロジック
- [ ] 残高チェック（使用ポイント ≤ 現在残高）
- [ ] 交換処理（残高減算、履歴記録）

**前提条件**: Phase 7 完了、交換仕様の確定

---

### Phase 9: プロモーション

**ゴール**: トップページにプロモーションコンテンツが表示される状態にする

#### 管理者側
- [ ] プロモーション管理画面（CRUD、画像アップロード、表示期間設定）

#### 公開側
- [ ] トップページ（未ログインでもアクセス可能）にプロモーションバナー・コンテンツ表示
- [ ] プレイヤーのホーム画面にもプロモーションセクションを追加

**前提条件**: Phase 1 完了（他フェーズと並行可能）

---

### Phase 10: 仕上げ・品質保証

**ゴール**: 本番リリース可能な品質にする

- [ ] レスポンシブ対応の最終調整（プレイヤー: モバイルファースト、管理者/店舗: デスクトップ最適化）
- [ ] エラーハンドリング・バリデーションの網羅的チェック
- [ ] E2E テスト（主要フロー: 登録→稼働開始→休憩→移動→終了→ポイント確認）
- [ ] パフォーマンス確認（セッション一覧のページネーション等）
- [ ] Render デプロイ設定（Web Service + Managed PostgreSQL）
- [ ] 環境変数・シークレット管理
- [ ] 本番DB セットアップ

**前提条件**: Phase 1〜9 完了

---

## フェーズ依存関係

```
Phase 0 ─── Phase 1 ─┬─ Phase 2 ─── Phase 4 ─── Phase 5 ─── Phase 6 ─── Phase 7 ─── Phase 8
                      │
                      ├─ Phase 3（Phase 2 と並行可）
                      │
                      └─ Phase 9（他と並行可）

Phase 10 は全フェーズ完了後
```

並行可能な組み合わせ:
- Phase 2 + Phase 3（マスタデータ管理 + 稼働可能日）
- Phase 9 は Phase 1 完了後いつでも着手可能

---

## 工数見積もり（AIコーディング前提）

> **前提**: Claude Code 等のAIコーディングツールを活用し、1人のエンジニアが開発する想定。
> 見積もりは「AIに指示を出し、レビュー・修正・動作確認を行う」までを含む実作業日数。
> 1日 = 実作業6〜8時間とする。

### フェーズ別見積もり

| Phase | 内容 | 見積もり | 根拠 |
|-------|------|---------|------|
| 0 | プロジェクト基盤 | **1日** | スキャフォールド・設定系はAI生成が最も得意な領域。Prisma スキーマ約15テーブルの定義、Tailwind トークン設定、共通コンポーネント6種を一括生成可能。手動調整は認証ミドルウェア（3ロール分岐）のみ |
| 1 | 認証・プロフィール | **1.5日** | ログイン/登録/プロフィール編集は定型パターン。ただし3種のユーザー（プレイヤー/管理者/店舗スタッフ）の認証分岐とルーティング保護の設計・検証に時間がかかる |
| 2 | マスタデータ管理 | **2日** | CRUD画面が5種（国/ルーム/テーブル/レート + 店舗スタッフ用）。1画面あたりの生成は速いが、国→ルーム→テーブルの親子UIと店舗スコープのフィルタリングの組み合わせ検証が必要 |
| 3 | 稼働可能日 | **0.5日** | シンプルな日付範囲CRUD。プレイヤー1画面 + 管理者への表示追加のみ。AIで一括生成できる範囲 |
| 4 | 稼働セッション管理 | **3日** | MVP最大の複雑度。状態遷移（active/on_break/completed）の整合性チェック、リアルタイム経過時間表示、テーブル移動+レート変更の記録、離席カウント代行UI（店舗スタッフのプレイヤー検索→操作）、強制終了。3ロール分のUIと状態管理ロジックの組み合わせテストが工数の主因 |
| 5 | 稼働時間集計 | **1日** | イベントベースの時間計算ロジック自体はシンプルだが、レート別の分割集計と休憩除外のエッジケース（休憩中に終了、移動直後に休憩等）のテストに慎重さが必要。ロジック中心でUI少なめのためAI向き |
| 6 | ポイントルールエンジン | **2日** | キャンペーン管理UI + 2種のルール（継続付与型/達成報酬型）の設定画面 + セッション終了時の自動評価ロジック。ルール評価エンジンの正確性検証（レート別の通算時間計算、閾値判定）にテスト工数がかかる |
| 7 | 履歴・ポイント閲覧 | **1.5日** | 一覧+詳細の参照系画面が5つ。フィルタ・ページネーション・イベントタイムライン表示。AIでの画面生成は速いが、データ量が増えた場合のクエリ最適化の確認が必要 |
| 8 | ポイント交換 | **1.5日** | 申請/承認ワークフロー。残高チェック+減算のトランザクション処理、ステータス管理（pending→approved→completed）。仕様未確定部分があるため、暫定実装+後日調整を想定 |
| 9 | プロモーション | **0.5日** | バナー画像+テキストのCRUDと表示。画像アップロード以外は定型パターン。最もシンプルなフェーズ |
| 10 | 仕上げ・品質保証 | **2日** | レスポンシブ調整（プレイヤーモバイル/管理者デスクトップ）、E2Eテスト（主要フロー3〜5シナリオ）、バリデーション網羅確認、デプロイ設定。AIが生成したコードの品質レビューと手動テストが中心 |

### サマリー

| 区分 | 日数 |
|------|------|
| 全フェーズ合計 | **16.5日** |
| 並行実行による短縮（Phase 2+3, Phase 9） | **-1日** |
| **クリティカルパス所要日数** | **15.5日（約3週間）** |
| バッファ（未確定仕様の確認待ち・手戻り 20%） | **+3日** |
| **現実的な見込み** | **18.5日（約4週間）** |

### 見積もりの前提と注意点

**AIコーディングで速くなる部分:**
- CRUD画面の生成（1画面あたり手動2〜3時間 → AI 30分〜1時間）
- Prisma スキーマ・API Route・Zodバリデーションの定型コード生成
- テストコードの雛形生成
- DESIGN.md に基づくUIコンポーネントのスタイリング

**AIコーディングでも速くならない部分:**
- 3ロールの権限分岐の設計判断と検証
- セッション状態遷移のエッジケーステスト
- ポイント計算の正確性検証（お金に近い領域のため慎重さが必要）
- レスポンシブ対応の実機確認
- 未確定仕様の確認待ち時間

**リスク要因:**
- 未確定事項が12件残っており、特に「ポイント承認フロー」「ポイント交換仕様」が確定しないと Phase 6, 8 の手戻りが発生する可能性がある
- タイムゾーン方針が未決定のまま実装すると、稼働時間集計の全面修正リスクがある

---

## ディレクトリ構成（想定）

```
poker-rakeback/
├── docs/                          # ドキュメント
│   ├── requirements.md
│   ├── implementation-plan.md
│   ├── open-questions.csv
│   └── DESIGN.md
├── prisma/
│   └── schema.prisma              # DBスキーマ
├── src/
│   ├── app/                       # Next.js App Router
│   │   ├── (public)/              # 未ログインでもアクセス可
│   │   │   ├── login/
│   │   │   ├── register/
│   │   │   └── page.tsx           # トップページ（プロモーション表示）
│   │   ├── (player)/              # プレイヤー画面
│   │   │   ├── home/
│   │   │   ├── profile/
│   │   │   ├── availability/
│   │   │   ├── session/
│   │   │   │   ├── start/
│   │   │   │   └── active/
│   │   │   ├── history/
│   │   │   ├── points/
│   │   │   └── exchange/
│   │   ├── (admin)/               # 管理者画面
│   │   │   ├── dashboard/
│   │   │   ├── players/
│   │   │   ├── rooms/
│   │   │   ├── campaigns/
│   │   │   ├── point-rules/
│   │   │   ├── sessions/
│   │   │   ├── points/
│   │   │   ├── exchanges/
│   │   │   └── promotions/
│   │   ├── (shop)/                # 店舗スタッフ画面
│   │   │   ├── dashboard/
│   │   │   ├── players/
│   │   │   ├── sessions/
│   │   │   ├── tables/
│   │   │   └── rates/
│   │   ├── api/                   # API Routes
│   │   │   └── ...
│   │   └── layout.tsx
│   ├── components/                # 共通UIコンポーネント
│   │   ├── ui/                    # Button, Input, Card, Table 等
│   │   ├── layout/                # Header, Sidebar, Navigation
│   │   └── domain/                # ドメイン固有コンポーネント
│   ├── lib/                       # ユーティリティ・ビジネスロジック
│   │   ├── auth/                  # 認証関連
│   │   ├── db/                    # Prisma クライアント
│   │   ├── session/               # セッション管理ロジック
│   │   ├── points/                # ポイント計算エンジン
│   │   └── validations/           # Zod スキーマ
│   └── types/                     # 型定義
├── tests/
│   ├── unit/                      # Vitest ユニットテスト
│   └── e2e/                       # Playwright E2E テスト
├── public/                        # 静的ファイル
├── tailwind.config.ts
├── next.config.ts
├── package.json
└── tsconfig.json
```
