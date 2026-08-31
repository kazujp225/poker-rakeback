# アプリのDB接続ロールを分離する（W-51）

## 背景

監査 §4 の実測で、アプリは `postgres` ロール（`rolbypassrls = t`）で
接続していた。全テーブルは RLS 有効・ポリシー0（全拒否）だが、
BYPASSRLS のロールで接続している限り RLS はアプリに対して無力で、
SQL インジェクションが1箇所でも入れば全DBが読み書きできる。

## 決定

1. アプリ用ロール `app_user`（`NOBYPASSRLS`）を作成し、必要なテーブルにだけ
   `SELECT / INSERT / UPDATE`（台帳の `DELETE` は付与しない）を GRANT する。
2. マイグレーション用の direct 接続は DDL 権限を持つ別ロール `migrator` に分離する。
3. RLS ポリシーの整備は長期施策とする。現状ポリシーは0件（全拒否）なので、
   NOBYPASSRLS 化と同時にポリシーを入れないとアプリが全拒否される。
   **本 ADR の適用範囲は GRANT の最小化と DDL 権限の剥奪まで**とし、
   NOBYPASSRLS への切替はポリシー整備とセットで別途行う。
4. 切替後に旧ロールのパスワードをローテートする。

## 適用手順（Supabase / direct connection から実行）

```sql
-- 1. ロール作成
CREATE ROLE app_user LOGIN PASSWORD '<generated>' NOBYPASSRLS;
CREATE ROLE migrator LOGIN PASSWORD '<generated>';

-- 2. アプリロールへ最小権限
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO app_user;
REVOKE DELETE ON ALL TABLES IN SCHEMA public FROM app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE ON TABLES TO app_user;

-- 3. DDL は migrator だけ
GRANT ALL ON SCHEMA public TO migrator;
GRANT ALL ON ALL TABLES IN SCHEMA public TO migrator;

-- 4. 台帳の物理削除はアプリロールから剥奪（M-13 のトリガと二重防御）
REVOKE DELETE ON point_ledger_entries FROM app_user;
```

## 確認方法

```sql
-- アプリ接続で実行する
SELECT rolname, rolbypassrls FROM pg_roles WHERE rolname = current_user;  -- f
ALTER TABLE players ADD COLUMN x int;                                     -- 権限エラー
```

全画面のスモーク（ログイン・稼働開始・ポイント承認）が従来どおり動くこと。

## 未了

- Render の `DATABASE_URL` / `DIRECT_DATABASE_URL` の切替（環境側の作業）
- 旧 `postgres` ロールのパスワードローテート
- RLS ポリシーの整備（NOBYPASSRLS 化の前提）
