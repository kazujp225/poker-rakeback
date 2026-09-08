# システム設計書: ポーカー稼働管理・ポイント報酬システム

> 当初のMVP設計を含む履歴文書です。SWR、Cloudflare R2、旧交換、モデル名・APIなどを現行実装と同一視しないでください。現在の構成は [handoff.md](./handoff.md)、[Prisma schema](../prisma/schema.prisma)、対象コードとテストで確認します。

本書はMVP（1人×6週間・AIコーディング活用前提）向けのシステム設計を記述する。UIビジュアルデザインは [DESIGN.md](./DESIGN.md)、要件は [requirements.md](./requirements.md)、工数は [estimate.csv](./estimate.csv)、実装計画は [implementation-plan.md](./implementation-plan.md) を参照。

---

## 0. 設計方針サマリー（ADRダイジェスト）

| ADR | 決定 | 主な理由 |
|-----|------|---------|
| ADR-001 | ポイントは台帳方式（`point_ledger_entries`）で表現 | ポイント1/2/失効/交換を統一、換算レートのスナップショット保存が容易 |
| ADR-002 | 換算レートは `tstzrange` + GIST排他制約で期間重複不可 | 物理的な整合性保証、アプリ層バグ耐性 |
| ADR-003 | セッションの同時アクティブ・席重複は部分ユニークインデックス | DBレベルで競合バグを撲滅 |
| ADR-004 | リアルタイム更新はSWRポーリング（5〜10秒） | 工数対効果、Render互換性 |
| ADR-005 | パスポート画像はS3互換（Cloudflare R2推奨）+プレゼンドURL | 個人情報保護、Renderディスク依存回避 |
| ADR-006 | タイムゾーンの集計基準は「店舗ローカル日付」 | 現場運用整合性 |
| ADR-007 | `point_rules.params` は jsonb + Zod検証で保持 | ルール種別の拡張性、MVPでの開発速度 |
| ADR-008 | アクター参照は `(actor_type, actor_id)` のみ（VIEWは使わず、表示時はTS側で都度fetch） | MVPでは表示コスト微増で許容、Prismaのポリモーフィック扱いを単純化 |
| ADR-009 | 1クール(30日)はアプリ層の日付計算で算出（`cools` テーブルは作らない） | シンプルさ優先。ポイント2導入時にテーブル化を再検討 |
| ADR-010 | Server Actions を第一選択、Route Handlers は外部連携・画像配信・Webhookのみ | App Router慣習、型安全・再検証の一貫性 |
| ADR-011 | プロモーションと広告枠は `promotions` 1テーブルに統合（`kind`, `sponsor_name?`, `placement` 列で区別） | MVP運用で別テーブルに分ける価値が薄い、将来の広告プラットフォーム化時に分離 |
| ADR-012 | shop_approvals に自動expire cron を持たず、管理者の手動操作で対応 | 運用規模10-20人/日では害なし、実装を省ける |

---

## 1. データモデル

### 1.1 ERD（テキスト表現）

```
countries ──┬── poker_rooms ──┬── tables
            │                  ├── rate_options (room_id, label, amount_minor)
            │                  └── shop_staffs (room_id, 1店舗専属)
            └── exchange_rates (country_id, tstzrange(effective_from, effective_to))

players ──┬── promo_applications ── shop_approvals (N:M, via application × room)
          ├── player_cards (room_id, card_number)
          ├── availabilities (country_id, date range, time_slot)
          ├── sessions ── session_events (event_type, スナップショット列)
          ├── point_ledger_entries (entry_type, delta, session_id?, rule_id?, exchange_id?, expires_at)
          └── point_exchange_requests ── exchange_menus (予約時スナップショット)

admins
shop_staffs (room_id FK)

campaigns ── point_rules (type, target_*, params jsonb)
exchange_menus
promotions (kind: promo/ad, placement, sponsor_name? などで両用途を1テーブルにまとめる)
```

### 1.2 主要テーブル定義

#### countries

| カラム | 型 | 備考 |
|---|---|---|
| id | uuid PK | |
| code | varchar(2) UQ | ISO 3166-1 alpha-2 |
| name | varchar | 日本語表示用（多言語化時は `i18n_translations` を追加予定） |
| timezone | varchar | IANA（例: `Asia/Manila`） |
| currency_code | varchar(3) | ISO 4217（例: `PHP`, `JPY`） |
| status | enum(active/archived) | |

#### poker_rooms

`id`, `country_id FK`, `name`, `timezone_override`(nullable), `address`, `status`, `created_at`, `updated_at`

#### tables

`id`, `room_id FK`, `name`, `seat_count`(default 9), `sort_order`, `status`
- インデックス: `(room_id, status)`

#### rate_options

`id`, `room_id FK`, `label`(varchar, e.g. "1/2 NL"), `amount_minor`(bigint), `currency_code`(varchar(3)), `sort_order`, `status`(active/archived)

- UQ: `(room_id, label)`
- INDEX: `(room_id, status)`
- 店舗マスタとして管理。プレイヤーはここから選択（自由入力廃止）

#### players

`id`, `email UQ`, `password_hash`, `real_name_alpha`, `screen_name`, `phone?`, `locale?`, `last_active_at?`, `status`(active/suspended/deleted), `registration_stage`(tier1/tier2_applied/tier2_approved/tier3), `created_at`, `updated_at`

- `registration_stage` を直書きする理由: プロフィール画面のセクション出し分けが1カラムで判定でき、Prisma computed field なしでも素直に扱える
- `last_active_at` はポイント有効期限の再計算基準

#### promo_applications

`id`, `player_id FK`, `country_id FK`, `passport_image_key`, `flight_ticket_image_key`, `visit_start_date`, `visit_end_date`, `admin_status`(pending/approved/rejected), `admin_reviewed_at?`, `admin_reviewed_by_admin_id FK?`, `admin_reject_reason?`, `created_at`, `updated_at`

- 画像は **オブジェクトキー** で保存。URLは都度プレゼンドで発行
- 1プレイヤー同時アクティブ申込: `(player_id, admin_status IN (pending, approved))` の部分ユニーク

#### shop_approvals

`id`, `promo_application_id FK`, `room_id FK`, `shop_status`(pending/approved/rejected), `shop_reviewed_at?`, `shop_reviewed_by_staff_id FK?`, `reject_reason?`, `created_at`, `updated_at`

- UQ: `(promo_application_id, room_id)`
- INDEX: `(room_id, shop_status)` — 店舗側「承認待ち」一覧で利用
- 管理者承認時にトランザクション内で対象国の全 active room へ一括INSERT
- 自動expireは設けない（pending放置可、管理者が必要に応じて手動でreject or 再送）

#### player_cards

`id`, `player_id FK`, `room_id FK`, `card_number`, `registered_by_actor_type`, `registered_by_actor_id`, `created_at`, `updated_at`

- UQ: `(player_id, room_id)`、`(room_id, card_number)`

#### availabilities

`id`, `player_id FK`, `country_id FK`, `start_date`, `end_date`, `time_slot`(morning/afternoon/evening/night), `created_at`

- 1日複数時間帯は複数レコードで表現
- INDEX: `(country_id, start_date, end_date)`

#### 1クール(30日)の算出（テーブル化しない）

- 基準: `promo_applications.admin_reviewed_at`（承認された最新のもの）
- クール境界: `[admin_reviewed_at, admin_reviewed_at + 30日)`
- アプリ層ヘルパ `getCurrentCool(playerId): { start, end }` で算出
- 達成報酬型の通算時間集計はこの期間内の `session_events` を対象にクエリ

#### sessions

`id`, `player_id FK`, `room_id FK`, `status`(active/on_break/completed/force_closed), `started_at timestamptz`, `ended_at timestamptz?`, `total_play_minutes int?`, `total_break_minutes int?`, `ended_by_actor_type?`, `ended_by_actor_id?`, `current_table_id FK?`, `current_rate_label varchar?`, `current_rate_amount_minor bigint?`, `current_currency_code varchar(3)?`, `current_seat_no int?`, `created_at`, `updated_at`

**部分ユニーク制約**

```sql
CREATE UNIQUE INDEX one_active_session_per_player
  ON sessions(player_id)
  WHERE status IN ('active','on_break');

CREATE UNIQUE INDEX one_player_per_seat
  ON sessions(current_table_id, current_seat_no)
  WHERE status IN ('active','on_break');
```

- 金額は `*_amount_minor`（最小通貨単位の整数）で保持し浮動小数誤差を回避
- `total_*` はキャッシュ。編集時は `session_events` から再計算して上書き

#### session_events

`id`, `session_id FK`, `event_type`(start/break/resume/seat_change/transfer/end/force_end), `occurred_at timestamptz`, `table_id FK?`, `rate_label?`, `rate_amount_minor?`, `currency_code?`, `seat_no?`, `performed_by_actor_type`, `performed_by_actor_id`, `edited_by_actor_type?`, `edited_by_actor_id?`, `edited_at?`, `note?`, `created_at`

- INDEX: `(session_id, occurred_at)`
- 編集履歴は「最後の編集者」のみ保持（監査ログ不要の方針に整合）

#### exchange_rates

`id`, `country_id FK`, `currency_code varchar(3)`, `points_per_currency_unit numeric(18,8)`, `effective_from timestamptz`, `effective_to timestamptz?`, `created_by_admin_id FK`, `created_at`

**期間重複排他**

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE exchange_rates
  ADD CONSTRAINT exchange_rates_no_overlap
  EXCLUDE USING gist (
    country_id WITH =,
    tstzrange(effective_from, effective_to, '[)') WITH &&
  );
```

- 新レート作成時は古い行の `effective_to` を同一トランザクション内でクローズ
- ヘルパ関数 `get_rate(country_id, at_time) → rate` を用意

#### campaigns / point_rules

**campaigns**: `id`, `name`, `description?`, `start_date`, `end_date`, `status`(draft/active/ended), `created_at`

**point_rules**: `id`, `campaign_id FK`, `type`(continuous/achievement), `target_room_id FK?`, `target_rate_label?`, `params jsonb`, `status`, `created_at`
- `params` 例: continuous=`{ minutes_per_point: 10, points_per_unit: 1 }`（デフォルト1pt/10分）、achievement=`{ threshold_minutes: 3000, bonus_points: 500 }`
- 型別に Zod スキーマを用意して入出力検証
- ポイント計算ロジックは `src/lib/points/calculate.ts` の `calculateSessionPointsV2` を参照

#### point_ledger_entries（台帳、重要）

| カラム | 型 | 備考 |
|---|---|---|
| id | uuid PK | |
| player_id | FK | |
| entry_type | enum | grant / grant_bonus / expire / exchange_reserve / exchange_confirm / exchange_cancel / adjust / point2_preload / point2_activate |
| points_delta | bigint | 正負両方 |
| balance_after | bigint | 追記時点スナップショット |
| cool_start_at | timestamptz? | 付与時点のクール開始日時（スナップショット、後からクール境界を追えるように） |
| related_session_id | FK? | |
| related_rule_id | FK? | |
| related_exchange_id | FK? | |
| status | enum | pending / approved / rejected / applied |
| approved_by_actor_type? | | |
| approved_by_actor_id? | | |
| approved_at | timestamptz? | |
| effective_at | timestamptz | |
| expires_at | timestamptz? | 最終稼働日+1年、追加付与で延長 |
| source_currency_code? | varchar(3) | 地域通貨スナップショット |
| source_amount_minor? | bigint | |
| applied_exchange_rate? | numeric(18,8) | 換算レートスナップショット |
| note? | text | |
| created_at | timestamptz | |

- INDEX: `(player_id, created_at DESC)`、`(status, entry_type)`
- 残高は `ORDER BY created_at DESC LIMIT 1` の `balance_after`
- 既承認分を守るため、換算レート変更の影響は発生しない（スナップショット）

#### point_exchange_requests

`id`, `player_id FK`, `menu_id FK`, `points_used bigint`, `status`(requested/approved/rejected/completed/cancelled), `requested_at`, `processed_at?`, `processed_by_admin_id FK?`, `note?`

- 承認時に `point_ledger_entries(entry_type=exchange_reserve, points_delta=-N)` を追記

#### exchange_menus

`id`, `name`, `description?`, `price_points bigint`, `category`(lodging/meal/other), `status`, `sort_order`, `updated_at`

#### admins / shop_staffs

- **admins**: `id`, `email UQ`, `password_hash`, `name`, `status`
- **shop_staffs**: `id`, `email UQ`, `password_hash`, `name`, `room_id FK`(NOT NULL), `must_change_password bool`, `status`

#### promotions（プロモ+広告枠を統合）

`id`, `kind`(promo/ad), `title`, `body?`, `image_key?`, `link_url?`, `sponsor_name?`(ad時に使用), `placement`(top_hero/inline/sidebar), `display_start`, `display_end`, `sort_order`, `status`(draft/active/archived), `created_at`, `updated_at`

- MVPでは自社プロモも他社広告も同じCMS的CRUDで扱う
- 将来、広告プラットフォーム化（広告主ロール・課金・レポート）が具体化した時点で `ad_campaigns` 系を分離

#### アクター参照（VIEWは作らない）

- `session_events.performed_by_actor_type` (enum: admin/shop_staff/player) + `performed_by_actor_id` (uuid) を素直に保持
- 表示が必要な箇所では、Server Action 内で `actor_type` に応じて `admins` / `shop_staffs` / `players` を個別に fetch
- 1画面内で複数アクターを表示する場合は、まとめて `findMany({ id: { in: ids } })` 3本打つ程度で十分

### 1.3 既存たたき台からの主要な差分

| 項目 | 旧 | 新 |
|------|-----|-----|
| ポイント履歴 | `point_histories` 単一 | **台帳 `point_ledger_entries`** |
| 金額保持 | `rate_amount` 単一数値 | `*_amount_minor` (bigint) + `currency_code` に分解 |
| アクター参照 | `performed_by_*`（参照先不明） | enum+uuidを素直に保持、表示時はTS側で都度fetch |
| 同時アクティブ防止 | アプリ層チェック | **部分ユニークインデックス** |
| レート期間管理 | `effective_to` のみ | **GIST排他制約** |
| クール | 日付計算で都度算出 | アプリ層ヘルパで算出（MVPはテーブル化せず） |
| プロモ/広告 | 2テーブル | `promotions` 1テーブルに統合（`kind` で区別） |
| 画像 | URL直持ち | オブジェクトキー + プレゼンドURL |

---

## 2. 状態遷移

### 2.1 セッション

```
    (create)
       │
       ▼
    [active] ◀──── resume ──── [on_break]
      │ ▲ ▲                       │
      │ │ │                       │
      │ └── seat_change ──────────┤  （status維持）
      │ └── transfer ─────────────┤  （table/rate/seat更新）
      │                           │
      ├── break ──────────────────┤
      │                           │
      ├── end ─────▶ [completed]  │
      └── force_end ▶ [force_closed] ─ force_end ◀──────┘
```

- `seat_change` / `transfer` は `status` を変えない
- `on_break` 中の `seat_change` / `transfer` は拒否（アプリ層）
- `completed` / `force_closed` からは遷移不可。ログ編集でのみ改変。編集後は `total_*` を再計算

### 2.2 プロモ申込

```
[draft] ── submit ──▶ [submitted] ─┬── rejected（終端）
                                    └── approved ──▶ 対象国の全roomに shop_approvals 生成
                                                            │
                                                      ┌─────┼──────┐
                                                 approved  pending  rejected
                                                      │
                                                  着席時の店舗選択肢に出現
```

- pending の自動expireは実装しない（放置可）
- 却下された行を管理者が再度 `pending` にする操作はMVPで管理画面1ボタンで対応

### 2.3 ポイント付与

```
  セッション終了 → 計算エンジン実行
       │
       ▼
  grant(status=pending) を複数件 INSERT（换算レートスナップ保存）
       │
       ├── shop承認 or admin承認 ──▶ approved & applied → 残高反映
       └── 却下 ─────────────────▶ rejected（台帳に残す、delta=0扱い）

  有効期限到達 → expire を追記（負のdeltaで失効額を相殺）
```

### 2.4 ポイント交換

```
[requested] ─┬── approved ──▶ ledgerに exchange_reserve(-N) ──▶ completed（LINE対応完了報告後）
             ├── rejected ──▶ 終端
             └── cancelled ──▶ exchange_cancel(+N) で戻し
```

### 2.5 未承認ポイント（ミッション達成型）

```
[preloaded] ── プレイヤーが商品を選択 ──▶ [mission_active]
                                               │
                                         稼働時間を消化（FIFO順）
                                               │
                                    ┌──────────┼──────────┐
                                 完了          期限切れ    キャンセル
                              [completed]    [expired]   [cancelled]
```

- 未承認ポイントは `UnapprovedPointAllocation` 経由で事前配布（プロモーション紐付き）
- プレイヤーは商品（ホテル等）を先に選び、稼働時間でミッションをクリア
- 商品ごとに1時間あたりのポイント消化量が異なる（管理者設定）
- **FIFO消化**: 複数ミッションがある場合、古い割当から順に稼働時間を消化
- **ミッション消化中は通常ポイント（continuous）の蓄積が停止**
- 全ミッション消化完了後に通常ポイント蓄積が再開
- 計算ロジック: `calculateSessionPointsV2`（`src/lib/points/calculate.ts`）が通常ポイントとミッションポイントの両方を統合計算

---

## 3. 権限モデル

凡例: O=全件可 / S=自分のスコープのみ / R=自店舗のみ / ×=不可

| リソース・操作 | プレイヤー | 店舗スタッフ | 管理者 |
|---|---|---|---|
| 自プロフィール閲覧・編集 | O | × | × |
| 他プレイヤー閲覧 | × | R（自店舗関連） | O |
| プロモ申込 作成 | S | × | × |
| プロモ申込 管理者承認 | × | × | O |
| 店舗承認 | × | R | O（代行） |
| プレイヤーズカード 登録・編集 | S | R | O |
| 稼働可能日 作成 | S | × | O |
| 稼働可能日 閲覧 | S | R（承認済プレイヤー） | O |
| セッション 開始 | S | R（代理可） | O |
| セッションイベント 追加 | S（自セッション） | R | O |
| セッション 強制終了 | × | R | O |
| セッションログ 編集 | × | R | O |
| 国・ルーム CRUD | × | × | O |
| テーブル CRUD | × | R（自店舗） | O |
| 店舗スタッフ CRUD | × | × | O |
| キャンペーン・ポイントルール CRUD | × | × | O |
| 換算レート CRUD | × | × | O |
| ポイント付与承認 | × | R（自店舗セッション） | O |
| ポイント残高・履歴 | S（円建てのみ） | R（地域通貨、プレイヤー別） | O |
| 店舗支払サマリ | × | R | O |
| ポイント交換 申請 | S | × | × |
| ポイント交換 承認 | × | × | O |
| 交換メニュー CRUD | × | × | O |
| プロモ・広告枠 CRUD | × | × | O |

### 実装方針

- NextAuth v5 Credentials プロバイダー、JWT ストラテジー。ログインは統一フォーム（email + password）1つで、ロールはサーバー側で自動判定（admin → shop_staff → player の優先順で検索）
- セッション JWT に `role`, `scope_id`（shop の場合 roomId / player の場合 playerId）を格納
- 共通ヘルパ: `requireRole(roles[])`, `requireShopContext()`, `requirePlayerOwnership(ownerId)`
- Prisma アクセスは `db.shopScoped(ctx)` 経由で `roomId = ctx.roomId` を自動注入

---

## 4. トランザクション境界

### 4.1 セッション終了 → ポイント計算 → 台帳追記

```
BEGIN
  1) sessions.status=completed, ended_at, totals を更新
  2) session_events に end イベント追記
  3) ポイント計算（純粋関数 calculatePoints(session, rules, rates, cool)）
  4) point_ledger_entries を status=pending で INSERT（applied_exchange_rate をスナップ）
  5) players.last_active_at 更新
COMMIT
```

- 冪等性: `(session_id, rule_id)` にユニーク制約。再計算時は削除→再INSERT
- 計算エンジンは外部I/Oなしの純粋関数。Vitest でテーブル駆動テスト20ケース以上

### 4.2 交換リクエスト → 残高減算

```
# リクエスト送信（仮押さえなし）
BEGIN
  1) 最新残高を取得 (FOR UPDATE で行ロック)
  2) balance >= menu.price_points を検証
  3) point_exchange_requests INSERT (status=requested)
COMMIT

# 管理者承認
BEGIN
  1) 最新残高を再取得 (FOR UPDATE)
  2) point_exchange_requests.status=approved
  3) point_ledger_entries(exchange_reserve, -price) INSERT
COMMIT
```

### 4.3 換算レート変更

- 既存の `point_ledger_entries` は `applied_exchange_rate` にスナップ済み → **影響なし**
- 新規セッションのみ新レート適用
- 「仮に最新レートだと」を見たい管理画面は別クエリで対応。スナップは上書きしない

---

## 5. タイムゾーン戦略

| 項目 | 方針 |
|------|------|
| DB 保存 | すべて `timestamptz`（UTC） |
| プレイヤー表示 | JST 固定（日本人向け、生活圏一致） |
| 店舗スタッフ表示 | 店舗ローカルタイム固定 |
| 管理者表示 | UTC / 店舗ローカル / JST をバッジで並列表示 |
| 1クール境界 | プロモ申込承認日時（UTC基準、表示時にTZ変換） |
| ポイント有効期限 | 最終稼働日の**店舗ローカル日付**基準で +1年 |
| 日次集計・支払サマリ | 店舗ローカル日付基準 |

- TZ変換ユーティリティは `src/lib/time/` に集約
- `<Time value={utcInstant} tz="Asia/Tokyo" />` 1コンポーネントで統一

---

## 6. リアルタイム更新戦略

**MVP: SWR ポーリング固定（5〜10秒）**

- 1店舗同時接続はスタッフ数人、同時アクティブ約20席
- Render Web Service 互換・ステートレス・実装最速
- 席タップ操作は即時 POST → `mutate()` で楽観更新
- 将来100席超・SLAが厳しくなった時点で SSE に切替（APIインターフェースは変えない設計）

---

## 7. 画像ストレージ戦略

| 用途 | 機密度 | 保存先 | アクセス |
|------|--------|--------|----------|
| パスポート・フライトチケット | **最高** | S3互換（Cloudflare R2推奨）private | 署名付きURL（15分有効） |
| プロモバナー・広告バナー | 公開 | S3 public prefix or CDN | 直リンク可 |

### アップロードフロー

1. クライアント → サーバー: `POST /api/uploads/sign { kind, mime, size }`
2. サーバー: ロール・Content-Type・サイズ検証、プレゼンドPUT URL を返す
3. クライアント → S3: 直接 PUT
4. クライアント → サーバー: 当該アクション（`submitPromoApplication` 等）で `key` を渡す
5. サーバー: DBに key のみ保存

### 閲覧フロー

- `/api/images/[key]` プロキシ経由。ロール・対象IDチェック → S3プレゼンドGET URL生成 → 302 or JSON返却

### 削除ポリシー

- プロモ申込却下 → 30日後に物理削除
- 承認済 → 訪問終了日+1年で削除
- 退会 → 即時削除

---

## 8. 主要ユーザージャーニー

### A. 新規プレイヤー初稼働〜ポイント付与

```
signUpPlayer ─▶ submitPromoApplication ─▶ admin.approvePromoApplication
                                            │
                                            └─ shop_approvals 一斉生成
                                               （クール境界は admin_reviewed_at から算出）
shop.approvePromoRequest ─▶ registerPlayerCard ─▶ player.startSession
                                                     │
                                                     └─ イベント追記 …
                                                          endSession
                                                           │
                                                           └─ point_ledger_entries(pending)
shop.approvePoints / admin.approvePoints ─▶ 残高反映 ─▶ /player/points で確認
```

### B. 店舗スタッフの1日

- 出勤 → /shop/dashboard（5秒ポーリング）
- プロモ認証（バッジ件数）
- 席タップ操作（休憩・席移動・テーブル移動・強制終了）
- 稼働ログ編集（時間・レート修正）
- /shop/billing で個人別・合計の支払金額確認
- /shop/point-approvals で自店舗分のpendingを一括承認

### C. 管理者の運用ルーチン

- /admin/dashboard
- /admin/promo-applications 承認/却下
- /admin/exchange-rates レート調整
- /admin/point-approvals 承認
- /admin/point-exchanges 承認 → LINE誘導

### D. ポイント交換

- プレイヤー: /points 確認 → /exchange メニュー選択 → requestExchange
- 管理者: 承認 → 残高差引（ledger追記）
- 完了画面でLINE QR・URL提示

### E. 稼働中の席/テーブル移動

- seat_change → session_eventsに追記、current_seat_noのみ更新
- transfer → table/rate/seat 変更、レートスナップ保存
- endSession → レート別に実稼働分を分割集計 → ポイント計算

---

## 9. API（Server Actions / Route Handlers）

### 9.1 規約

- `"use server"` を頭に付与、配置は `src/lib/actions/<role>/<resource>.ts`
- 認可は冒頭で `requireRole(...)` → 失敗時 `ActionError`
- 入力は Zod `parse()`
- 成功: `{ ok: true, data }` / 失敗: `{ ok: false, error: {code, message, field?} }`
- ミューテーション後に `revalidatePath()` / `revalidateTag()`

### 9.2 認証（`actions/auth`）

| アクション | 権限 | 入力 |
|---|---|---|
| `signUpPlayer` | 未認証 | email/password/realNameAlpha/screenName |
| `signIn` | 未認証 | email/password（統一ログインフォーム、ロールはサーバー側で自動判定） |
| `requestPasswordReset` | 未認証 | email |
| `changePassword` | 全 | currentPw/newPw（shop_staff は `must_change_password` を下ろす） |

### 9.3 プレイヤー（`actions/player`）

`updateProfile` / `submitPromoApplication` / `getMyApplicationStatus` / `registerPlayerCard` / `upsertAvailability` / `deleteAvailability` / `startSession` / `recordBreak` / `recordResume` / `recordSeatChange` / `transferTable` / `endSession` / `getActiveSession` / `listMySessions` / `getSessionDetail` / `getMyPoints` / `requestExchange` / `listMyExchanges`

### 9.4 店舗スタッフ（`actions/shop`）

`getFloorSnapshot` / `approvePromoRequest` / `rejectPromoRequest` / `listShopApprovals` / `forceBreak` / `forceResume` / `forceSeatChange` / `forceTransfer` / `forceEndSession` / `updateSessionEvent` / `deleteSessionEvent` / `listSessions` / `registerPlayerCardForPlayer` / `upsertTable` / `archiveTable` / `listPointApprovals` / `approvePoints` / `rejectPoints` / `getBilling` / `listPlayersInShop`

### 9.5 管理者（`actions/admin`）

`getDashboard` / `listPromoApplications` / `approvePromoApplication` / `rejectPromoApplication` / `reopenShopApproval`(却下→pending戻し) / `listPlayers` / `getPlayerDetail` / `upsertCountry` / `upsertRoom` / `archiveRoom` / `upsertTable` / `createShopStaff` / `resetShopStaffPassword` / `upsertCampaign` / `upsertPointRule` / `upsertExchangeRate` / `listExchangeRateHistory` / `listPointApprovals` / `approvePoints` / `rejectPoints` / `listAllSessions` / `updateSessionEvent` / `forceEndSession` / `listExchangeRequests` / `approveExchange` / `rejectExchange` / `upsertExchangeMenu` / `upsertPromotion`(kind=promo/adを1APIで扱う)

### 9.6 Route Handlers（外部連携・配信のみ）

| パス | メソッド | 権限 | 用途 |
|------|---------|------|------|
| `/api/auth/[...nextauth]` | GET/POST | 公開 | NextAuth v5 |
| `/api/uploads/sign` | POST | 認証済 | S3 署名付きURL発行 |
| `/api/images/[key]` | GET | 認証済（パスポート/フライトは本人or管理者のみ） | 画像配信プロキシ |
| `/api/health` | GET | 公開 | Renderヘルスチェック |
| `/api/cron/point-expiry` | POST | 内部シークレット | 日次: ポイント失効 |
| `/api/cron/availability-cleanup` | POST | 内部シークレット | 古い稼働可能日のアーカイブ |

---

## 10. UI詳細設計

### 10.1 席ステータス可視化UI（`/shop/dashboard`）

**基本**: `SeatMap` コンポーネント（`src/components/ui/seat-map.tsx`）によるビジュアル席マップ。テーブルごとに席をタップで選択し、ボトムシート（モバイル/縦）またはポップオーバー（PC）でアクションメニューを表示。

**色**（DESIGN.md準拠）
- アクティブ: `#2864f0` 背景・白文字
- 休憩中: `#ffb91e` 背景・`#323232` 文字、☕ アイコン
- 空席: `#f0f4fa` 背景・`#8c8989` 文字、破線ボーダー
- 選択中: 2px `#1e46aa` リング

**タップメニュー**
```
[アクティブ] 休憩にする / 席を変更 / テーブル移動 / 退出（強制終了） / 詳細
[休憩中]     復帰 / テーブル移動 / 退出
[空席]       プレイヤー検索して着席（補助）
```

**レイアウト（スマホファースト）**
- スマホ（基本）: テーブル水平スクロールタブ + 席グリッド縦2列。現場で片手操作できるサイズ感
- タブレット・PC: 同じ縦レイアウトをそのまま広めに表示（max-width制約で中央寄せ）

**更新**: SWR 5秒ポーリング、操作は即時POST → `mutate()`

### 10.2 3段階登録フォーム（`/player/profile`）

「進捗バー ① → ② → ③」+ 段階別カードを同一画面に縦並び。

| カード | 表示条件 | 内容 |
|--------|---------|------|
| ①仮登録 | 常時 | 本名アルファベット・スクリーンネーム・メール（ロック） |
| ②プロモ申込 | ①完了 | 国・訪問日・パスポート画像・フライト画像 + ステータス + 店舗別認証リスト |
| ③プレイヤーズカード | ②承認済のみ活性 | 対象ルーム（承認済のみ選択肢）・カード番号 |

段階別に disabled / グレー表示で出し分け。

### 10.3 プロモ申込の進捗可視化（軽量版）

- 上部にテキスト1行: 「管理者承認: ✅ / 店舗認証: 2/3店舗 完了」
- 下部に店舗別の簡易リスト（アイコン + 店舗名 + ステータスタグ）

```
管理者承認: 完了  /  店舗認証: 2/3店舗

PH Manila A   [承認]  2026-04-10
PH Manila B   [認証待ち]
PH Manila C   [却下] 満席予約
```

- タグ色は StatusTag の既定色（Success/Warning/Error）をそのまま使用
- ステッパーUIやパルスアニメは作らない（凝ったグラフィックは後続）

### 10.4 稼働中画面（`/player/session/active`）

モバイル最適化、縦1カラム、タイマー大型（56px tabular-nums）。

```
ヘッダー: 戻る | 席#3 | 店舗/テーブル
タイマー: 02:34:15  プレイ時間
補助:    休憩合計 / レート表示
ボタン:  [休憩にする]（Primary全幅）
         [席を移動]（Secondary）
         [テーブル移動]（Secondary）
         [終了する]（Danger全幅、stickyフッター）
イベント履歴（折りたたみ）
```

- タイマーはサーバー `started_at` ベース、ロード時にサーバー時刻オフセットを取得
- 休憩中は背景を `#fff8e6` に切替、[復帰する] が Primary に昇格
- 画面離脱・再訪時は `getActiveSession` で自動復元
- モーダル背景はブラックアウト（`bg-black/70`）を使用

### 10.5 トップページ（`/`）

縦スクロール型（水平カルーセルなし）。**ニュース・トピックスを最優先表示**:

```
ニュース・トピックス（最優先、最新順リスト）
────────
Hero Slot（promotions.kind=ad, placement=top_hero）
────────
注目プロモーション（promotions.kind=promo、カード縦並び）
────────
Inline広告（promotions.kind=ad, placement=inline）
────────
大型トーナメント情報（画像左＋テキスト右 / モバイル縦）
────────
CTA（未ログイン時「新規登録」Primary）
────────
Footer（公式LINE含む）
```

- ダークテーマ + セマンティックカラートークンで統一
- Promotion Accent `#06c755` はプロモCTAのみに使用
- `next/image` + `priority` はHeroのみ

### 10.6 その他要点

- **プレイヤーホーム**: 上部「次の行動カード」（段階別CTA）、中段ポイント残高＋有効期限、下段 最近稼働3件＋プロモ2件
- **稼働開始**: 国→ルーム（承認済のみ）→テーブル→席（SeatMapコンポーネントによるビジュアルタップ選択、テキスト入力ではない `src/components/ui/seat-map.tsx`）→レート（`rate_options` 店舗マスターからの選択式、自由入力不可）、直前値を localStorage で復元
- **店舗支払サマリ**: 期間フィルタ + プレイヤー別表 + 合計行固定
- **管理者ポイント承認**: 一括チェック + 「選択項目を承認」

---

## 11. バリデーション戦略

- Zodスキーマは `src/lib/validations/<resource>.ts`、`zInput*` / `zOutput*` で分離
- 共通原子型は `validations/common.ts`: `zEmail`, `zPassword`, `zAlphaUpper`, `zCurrencyCode`, `zIsoDate`, `zPositiveInt`, `zImageKey`
- クライアントは React Hook Form + `@hookform/resolvers/zod`、送信ボタンは invalid で disabled
- サーバーは Server Action 冒頭で `parse()`、失敗は `ActionError(VALIDATION, fieldErrors)`
- 画像: 署名URL発行時に `content-length` 制約（パスポート/フライト最大10MB、プロモ/広告5MB）、MIME は `image/jpeg|png|webp` のみ、HEICは `heic2any` でJPEGに変換
- 本人性チェックはMVPでは **管理者目視のみ**（将来 Rekognition 等と連携可能に抽象化）

---

## 12. 権限チェックの実装レイヤ

3層防御。いずれも deny by default。

### 12.1 Middleware（`src/middleware.ts`）

- URLプレフィックスで一次分岐: `/admin/**` → admin / `/shop/**` → shop / `/player/**` → player
- 未認証は `/login` へリダイレクト

### 12.2 Layout（`app/(role)/layout.tsx`）

- `auth()` でセッション取得、ロール不一致は `notFound()` または `redirect('/')`
- サイドナビ等のUI要素をロール別に出し分け

### 12.3 Server Action

```ts
"use server";
export async function updateSessionEvent(input: Input) {
  const ctx = await requireRole(["shop","admin"]);
  const parsed = zUpdateSessionEventInput.parse(input);
  const ev = await db.sessionEvent.findUnique({
    where: { id: parsed.eventId },
    include: { session: true },
  });
  if (!ev) throw new ActionError("NOT_FOUND");
  if (ctx.role === "shop" && ev.session.roomId !== ctx.roomId) {
    throw new ActionError("FORBIDDEN");
  }
  // ...
}
```

- 共通ヘルパ: `requireRole`, `requireShopContext`, `requirePlayerOwnership`
- Prisma は `db.shopScoped(ctx)` で `roomId` 自動注入

---

## 13. エラーハンドリング・フィードバック

| 種類 | 用途 |
|------|------|
| インラインエラー | フォームフィールド検証 |
| トースト（sonner） | 成功通知・軽い失敗 |
| モーダル確認 | 破壊的操作（終了・強制終了・削除・承認） |
| バナー | 未処理の申込待ち・承認待ち・初期PW未変更 |
| エラーページ | 404/403/500 |

### 楽観的更新

| 使う | 休憩/復帰、ポイント承認チェック、プロモ/広告の並べ替え |
| 使わない | 稼働開始/終了、テーブル移動、席可視化UI全体、交換リクエスト送信、プロモ承認 |

---

## 14. ナビゲーション

- **全ロール共通: スマートフォンファースト設計**。共通 `AppFrame` コンポーネント（`src/components/app-frame.tsx`）でボトムタブナビゲーションを提供。ロール別に `player-frame.tsx` / `shop-frame.tsx` / `admin-frame.tsx` でラップ
- **プレイヤー**: ボトムタブ4項目（ホーム / 稼働 / ポイント / マイページ）
- **店舗スタッフ**: ボトムタブ3項目（席ダッシュボード / プロモ認証 / その他）。「その他」内にプレイヤー / 稼働履歴 / ポイント承認 / 支払金額 / テーブル を集約
- **管理者**: ボトムタブ4項目（ダッシュボード / 運用 / マスタ / その他）。「運用」内にプロモ承認 / ポイント承認 / 交換承認。「その他」内にポイント設計 / コンテンツ。pending件数バッジ

### プレイヤーホームの「次の行動カード」

| 状態 | 見出し | CTA |
|------|--------|-----|
| ①のみ | プロモ申込でポイント獲得の準備をしよう | プロモを申し込む |
| ②承認待ち | 管理者が書類を確認中（通常1〜2営業日） | （表示のみ） |
| ②承認・店舗待機 | 対象店舗の認証待ち（X/Y店舗認証済） | 認証状況を見る |
| ②承認1店舗以上 | 現地でプレイヤーズカード番号を登録しよう | カード番号を登録 |
| ③完了 | 稼働開始できます | 稼働を開始する |
| 稼働中 | 稼働中: 02:15 経過 | 稼働画面へ |

---

## 15. 拡張性評価

| 機能 | 耐性 | 備考 |
|------|------|------|
| ポイント2（事前配布型） | 高 | 台帳 enum と `ad_point2_allocations` 追加のみ、既存スキーマ不変 |
| 多言語対応 | 中 | マスタ名を `name_ja` にせず `name` で保持、将来 `i18n_translations` を追加 |
| LINE Messaging API | 高 | `players.line_user_id` 追加＋Webhook Route Handler |
| 広告プラットフォーム化 | 低〜中 | 広告主ロール / impressions / clicks / 課金の大改修が必要（MVPは手動入稿で割り切る） |
| 都市粒度の地域管理 | 中 | `regions` 中間エンティティ追加で対応可 |

---

## 16. リスクと懸念点

| # | 優先度 | 項目 | 対策 |
|---|--------|------|------|
| 1 | 高 | ポイント計算のテスト網羅 | 純粋関数化 + テーブル駆動テスト20ケース+、編集時再計算は冪等 |
| 2 | 高 | 席UIのレースコンディション | 部分ユニークインデックス + 楽観ロック + ボタン即 disabled |
| 3 | 中 | タイムゾーン境界バグ | TZ変換を1箇所集約、深夜・月またぎ・1クール境界のE2E |
| 4 | 中 | プロモ店舗承認の再オープン | 管理画面1ボタンで `pending` 戻し、ログは `audit_edits` に残す |
| 5 | 中 | パスポート画像の権限漏れ | 画像URL発行を1関数集約、ロール+対象IDの二重チェック、直叩きE2E |
| 6 | 中 | 残高取得の競合 | `(player_id, created_at DESC)` インデックス + FOR UPDATE |
| 7 | 低 | E2Eカバレッジ不足 | クリティカルパス1本（登録→申込→承認→稼働→付与→交換）を必須化 |

---

## 17. 実装前に要相談・確認の項目

| # | 項目 | 推奨初期案 |
|---|------|-----------|
| 1 | 画像ストレージ選定 | Cloudflare R2（S3互換・egress無料） |
| 2 | パスポート画像の保持期間 | 却下30日・承認済1年・退会即時 |
| 3 | プロモ対象地域の粒度 | 初期は国単位、将来 `regions` |
| 4 | TZ切替UI | プロフィール1箇所、Cookie保存 |
| 5 | 換算レート変更の遡及適用 | 遡及なし、スナップショット厳守 |
| 6 | ポイント2関連の前倒し | データモデルのフラグ枠のみ用意、ロジックはMVP外 |
| 7 | 稼働可能日の店舗通知 | 店舗ダッシュボードのパネル表示のみ（プッシュ/メールは後続） |
| 8 | プロモ却下後の再申込 | 同一レコードを editable に戻す「修正再提出」 |
| 9 | セッション中のタブ閉じ | サーバー時刻ベースで復元 |
| 10 | 店舗スタッフ複数同時ログイン | 最終書き込み勝ち（MVP）、将来 `updated_at` ベースロック |
| 11 | ログ編集時のポイント再計算 | `pending` のみ自動再計算、承認済は固定 |
| 12 | LINE公式URLの管理 | MVPはグローバル1件、将来 `country.line_url` |
| 13 | 同一プレイヤーの複数国同時申込 | 1アクティブ申込、前を `closed` にして再申込 |
| 14 | 店舗認証の期限 | 自動expireは設けない（MVPは手動運用） |
| 15 | 法律対応（オンライン宣伝） | フィリピン法人の合法カジノ宣伝という建付け、法律調査継続 |

---

## 18. ディレクトリ構成（想定）

```
poker-rakeback/
├── docs/
├── prisma/schema.prisma             # PostgreSQL（Prisma ORM）
├── src/
│   ├── app/
│   │   ├── (public)/               # 未ログイン含む: トップ・プロモ詳細・ログイン・登録
│   │   ├── (player)/
│   │   ├── (admin)/
│   │   ├── (shop)/
│   │   ├── api/
│   │   │   ├── auth/[...nextauth]/
│   │   │   ├── uploads/sign/
│   │   │   ├── images/[key]/
│   │   │   ├── cron/{point-expiry,availability-cleanup}/
│   │   │   └── health/
│   │   └── layout.tsx
│   ├── components/                 # UI primitives（DESIGN.md準拠）
│   ├── lib/
│   │   ├── actions/                # Server Actions（ミューテーション第一選択）
│   │   │   ├── types.ts            # ActionResult<T> 共通型
│   │   │   └── {auth,player,shop,admin}/<resource>.ts
│   │   ├── auth/
│   │   ├── db/                     # Prisma client + shopScoped ヘルパ
│   │   ├── time/                   # TZ ユーティリティ
│   │   ├── points/                 # 計算エンジン（純粋関数、calculateSessionPointsV2）
│   │   ├── types/
│   │   │   └── role.ts             # Role 型定義（共有）
│   │   ├── fx/                     # 換算レート取得
│   │   ├── images/                 # プレゼンドURL発行
│   │   └── validations/{common,<resource>}.ts
│   └── types/
├── tests/
│   ├── unit/                       # Vitest
│   └── e2e/                        # Playwright
├── public/
└── ...
```

### 18.1 データ層の実装方針

- **DB**: PostgreSQL + Prisma ORM（実DBアクセス、Mockではない）
- **ミューテーション**: Server Actions パターンを第一選択（ADR-010）
- **共通型**: `ActionResult<T>`（`src/lib/actions/types.ts`）、`Role`（`src/lib/types/role.ts`）
- **クライアント状態**: React Context + localStorage でUI状態を管理（セッション選択値の復元等）
