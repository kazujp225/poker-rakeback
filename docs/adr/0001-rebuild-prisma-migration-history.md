# ADR 0001: Prisma migration履歴をbaselineから再建する

- 状態: Phase A採用、本番適用は停止中
- 日付: 2026-08-28
- 対象: I-05

## 決定

既存migrationを監査用に残し、その直前の正しいschemaをbaselineとして先頭へ追加する。
baselineはGit object
`ba0e1d6952fc27ef9380c6c6e0fd9a1d03822a49:prisma/schema.prisma`
からPrisma 7.10.0で生成した。

- source schema SHA-256: `e5e2ee38a35dd9483d9f87c0172cc47dd5a2e6e5a080dc70e34b8d40eb0fa48f`
- baseline SQL SHA-256: `67c7fce5233ded20e585997349a0357c71e234218b9ac20ae000bad532cf7277`
- baseline migration: `20260717000000_baseline`
- 最初の既存migration: `20260718000000_store_point_payments`

空DBの初期化は `prisma db push` と `_prisma_migrations` の直接操作を廃止し、
この履歴を先頭から `prisma migrate deploy` する。`DATABASE_URL` はアプリ実行用、
`DIRECT_DATABASE_URL` はmigration専用とし、本番では明示credential付きSupabase direct endpointの
5432と `sslmode=require&sslaccept=strict` だけを許す。pooler、証明書/hostnameを検証しないTLS mode、
endpoint override queryはfail-closeする。

activeな55 migrationのname/SHA-256は `scripts/migration-manifest.ts` に固定する。
`npm run db:migrate:deploy` は、local fileをmanifestへ照合し、DB-only name、checksum相違、
未解決failed row、既存DBのbaseline未解決をpreflightで停止する。deploy後も55件全ての
finished rowを再確認する。bootstrapも同じmanifestを検証し、中間migration欠落を許さない。

### TLS接続の実測根拠

Prisma 7.10の隔離TLS PostgreSQLに対する実接続では、`sslmode=verify-full` 単独は
自己署名CA未信頼とDNS hostname不一致をどちらも受け入れた。`sslaccept` の既定値が
`accept_invalid_certs` であるため、mode名だけではserver identityを保証できない。
`sslaccept=strict` を加えた `verify-full` / `require` は両方とも未信頼CAとhostname不一致を拒否した。
Prisma 7 adapterはcustom CA fileを未対応として拒否するため、local oracleでのtrusted positiveは
実行できない。公式に対応する最小契約として `sslmode=require&sslaccept=strict` を採用し、
Supabase system-trust CAでのpositive接続は本番前の外部gateとする。

Renderからdirect endpointへ到達できないIPv4環境では、Supabase公式のsession pooler 5432を
migration接続として許可する。transaction pooler 6543は許可しない。Supabase Root 2021 CAを
`config/certs/supabase-prod-ca-2021.crt` に固定し、node-postgresとPrisma CLIの両方で
certificate/hostnameを検証する。

strict deploy wrapperのnode-postgres接続は、隔離CAを明示したoracleでtrusted hostname成功、
未信頼CA失敗、DNS hostname不一致失敗を確認した。wrapperはPrismaへ渡すURLからTLS modeを除き、
`rejectUnauthorized: true` を明示する。

## all-branch履歴の採否

現行branchに欠落していた10 migrationをGit全branchから照合した。次の2件は現行schemaに必要で、
exact SQLをchecksumを変えずに復元する。

| migration | SHA-256 | 方針 |
| --- | --- | --- |
| `20260820120000_add_table_rates` | `b6e9c0cf4b99e996872e8ccd45bf1007e61393e515ff0cb6ee25a5765e1c55e6` | ADOPT。既存default rateのbackfillを含むexact SQLを復元 |
| `20260824120000_site_settings` | `25dc3b1eaf87da8f0d4bdb1ed5764397dac7441c1772f7061370d38e4f1782e2` | ADOPT。既存key/valueデータを保持し、`SiteSetting` modelを復元 |

残る8件はproduction inventoryと機能所有者の採否決定が終わるまで無条件に復元しない。

| migration | SHA-256 | 停止理由 |
| --- | --- | --- |
| `20260811190000_estimate_rate_limit` | `21148b5995f1c1d95ca38094966b873eb54a5b6472d4322f31bb5abd5b5991c3` | 現行schemaとの採否未決定 |
| `20260813090000_audit_flow_hardening` | `0f1ec14e03b6e3f07526ad3bc64b3b9da3a8c5a5797efcd2e7565b44bb5b8ba8` | 現行schemaとの採否未決定 |
| `20260813091000_account_email_uniqueness` | `a45e837ffb182c1c3716820f9357a7f07e51bae009a03cb1709794ce3970aa48` | production catalog/data監査が必要 |
| `20260813092000_lock_down_auth_tables` | `b66271ff9ac4ce9d651ea0c1723cf84cef7ab5bb4ffcbb364d0b96583e4bc0f1` | role/権限catalog監査が必要 |
| `20260813210000_room_live_status` | `707583a600784c68b317a5e885fadc16280d437a00501ea8fac9fdc1293015c5` | 次行とroom columnが重複。適用順とcatalogを確認するまで停止 |
| `20260813220000_add_public_live_status` | `e83a6a8c564b394bad0d462d87fea4610638bafee3223b1d98acf981a61bc1f1` | 前行と `jackpotAmountMinor` 等5列が重複し、SQLはIF NOT EXISTSでない |
| `20260820130000_add_dynamic_translations` | `6c52e307c9d040894db6085ad978a97990b503ad83b89127da125e61ed178eb9` | 13 tableのJSONB列採否未決定 |
| `20260827000000_news_and_tournaments` | 下記3版 | 同名で内容が異なるためchecksum inventory必須 |

`20260827000000_news_and_tournaments` は全branchに3 checksumがある。

- `0278a74bef1586b26ec6944b4c3bd52ecc786f0a62764bf5da2ce1ff01e54f78`: news/大会 + guide + 3 content sections
- `b20f0da8e3bc652ac3e5b1d984ad81e7a5ddf2b79c13f375adae9ac4f34813b2`: news/大会 + guide
- `0bfaec82f5fea4afb10f091158d2741fb18d30fc11b00b36b9c14ef1d5e66480`: news/大会のみ

2026-08-31のproduction inventoryで、active rowはnews/大会のみの
`0bfaec82f5fea4afb10f091158d2741fb18d30fc11b00b36b9c14ef1d5e66480`だった。
同時に `20260828170000_player_dob_date` も、SQLは同一でコメントだけが異なる本番checksum
`f0c50bb167feac73470ccbc678291314e2b7c4c57f0cb822233dccc656238ec2` がactiveだった。
既存履歴を直接変更せず、この2ファイルを本番適用済みGit objectへ固定する。
guideと3 content sectionは新規forward migration
`20260829010000_seed_news_navigation`（SHA-256:
`dbde42782b2517149f46fab5a021fdf79d2bb25d3b1621f9e883c85488cf99cb`）へ分離する。

同日のdata preflightでは、欠落country参照は0件だった一方、同一の欠落promotionを参照する
`unapproved_point_allocations` が12件あった。allocationを削除せず保持するため、FK追加直前の
`20260828189000_restore_orphan_promotions` で参照先をarchived contentとして復元する。
このforward migrationは既存allocationをUPDATE/DELETEしない。

## 末尾reconciliation

fresh replayと現行 `schema.prisma` の差分のうち、履歴採用で解消しない2件だけを
`20260828020000_reconcile_schema_history` で安全に合わせる。

1. `content_sections.updatedAt` のDB defaultをdropする。
2. `poker_rooms.imageUrl` を `IF NOT EXISTS` で追加する。

`_TableRates` と `site_settings` はexact migrationが所有するため、reconciliationで再生成しない。

`_TableRates` のexact migrationはglobal lockdownより後にtableを作るため、権限のdefault revokeは
適用されてもRLSは自動では有効にならない。exact checksumを維持したまま、後続の
`20260828030000_lock_down_recovered_table_rates` でRLSを有効化し、PUBLIC / anon /
authenticatedの権限を繰り返し適用可能な形で取り消す。

同じglobal lockdown後に作られた `favorite_promotions` も元migrationのchecksumを維持し、
`20260828040000_lock_down_favorite_promotions` でRLSとbrowser role遮断を補う。deploy wrapperは
個別復元catalogに加え、`_prisma_migrations` を含むpublic table全体のRLS/ACLをpost-checkする。

## DDL lock budgetと失敗時の扱い

本branchで新規作成したreconciliation/RLS hardeningの3 migrationは明示transaction内で
`lock_timeout=5s`、`statement_timeout=30s`を設定する。strict deploy wrapperのpre/post catalog queryにも
同じ上限を設定し、live trafficとの競合でmigrationや検証queryが無期限に待たないようにする。

checksumを維持するexact採用migration 2件はtimeout追加のために書き換えない。production cloneで
代表的なread/writeを継続したlock contention drillが成功し、必要なlock時間とアプリ影響を記録済みであることを
条件に、承認済みmaintenance window内だけで適用する。

lock timeoutまたはstatement timeoutでpreDeployが失敗した場合は自動retryしない。アプリは旧releaseのまま維持し、
`_prisma_migrations`の監査行とtable/column/index/FK/RLS catalogを保存して部分適用の有無を確認する。
既存migration SQLの書換えや履歴行の直接変更は行わず、再実行可能性をcloneで証明したforward remediationを作成する。
`migrate resolve --rolled-back`はtransaction rollbackとcatalog不変を確認できた場合だけ承認し、同じmaintenance window手順で再実行する。

例外（自動retry）: `scripts/migrate-database.ts`の`RETRYABLE_MIGRATIONS`に登録したmigrationだけは、preDeployが自動で
`migrate resolve --rolled-back`と再実行（最大3回）を行う。登録できるのは、SQL全体を1つの`BEGIN;`〜`COMMIT;`で包み
（失敗時はPostgreSQLが全体をrollbackする）、未適用であることを確かめるcatalog照会を持つmigrationに限る。
wrapperは実行時にもtransaction構造とcatalog照会（未適用=true）を確認し、どちらかを満たさなければ従来どおり止まる。
初例は`20261020090000_promo_application_ended_status`（申込tableのlock待ちで失敗し、未解決行が以後のdeployを全て止めた）。

## 本番適用前の必須runbook

2026-08-31に本番のmigration inventoryは取得済みだが、production cloneでの最終リハーサルは
引き続き必要である。以下を全て満たすまでRender `preDeployCommand`を本番の常設経路として有効化しない。

1. point-in-time backupを作成し、本番と同じPostgreSQL version/role/catalog/dataを持つproduction cloneを作る。
2. cloneと本番で `_prisma_migrations` をread-only取得し、`migration_name`, `checksum`,
   `started_at`, `finished_at`, `rolled_back_at`, `logs` を保存する。直接 `INSERT` / `DELETE` / `UPDATE` しない。
3. repo→DBとDB→repoの双方向で全name/checksumを比較する。`prisma migrate status` が0でも
   DB-only migrationは見落とすため、この比較を省略しない。
4. 欠落8件、news 3版、room column重複について、migration rowとtable/column/index/FK/RLS/data catalogを照合し採否を記録する。
5. baselineの全table/column/type/nullability/default/PK/index/FKをGit object由来の期待catalogと
   完全照合する。tableが一部あるだけでは不十分である。baseline後のraw security migrationまでを
   適用したcloneではRLS/default privilege/revokeも別途catalog照合する。完全一致したcloneでのみ
   `prisma migrate resolve --applied 20260717000000_baseline` を行い、本番も承認済み同一手順だけを行う。
6. exact復元した2 migrationは、次の4状態で分岐する。
   - exact row + exact checksumあり: catalog/backfill parityが一致すれば適用済みとして保持。
   - rowなし + catalogあり: table/column/type/PK/index/FK/RLS/revoke/backfillを完全照合後だけ `resolve --applied`。
   - rowなし + catalogなし: `migrate deploy` に適用させる。
   - checksum相違、failed/rolled-back row、catalog不一致: 変更せず停止し、個別remediationを作る。
7. `20260818000000_assign_rate_to_table` は過去のrolled_back/finished両監査行を削除・改変せず保持する。
   `finished_at IS NULL AND rolled_back_at IS NULL` の未解決failed rowだけは、column/index/FKの部分DDLを
   catalogで確認し、安全なrollback/remediationをcloneで実証してから `migrate resolve` の分岐を決める。
   既存行を消して再実行したり、部分DDL未確認で `resolve --applied` してはならない。
8. cloneで `npm run db:migrate:deploy`、`prisma migrate status`、schema diff `--exit-code`、
   representative row count/hash、RLS/privilegeを確認する。live相当read/writeとのlock contention drillで
   timeout、旧アプリ継続、forward remediationも確認する。diff 0かつdata不変でなければ本番へ進まない。
9. 承認済みmaintenance windowで本番へ同じ順序を適用後、Render pre-deployを有効化する。

baselineを `resolve --applied` する前に `migrate deploy` を実行すると、既存の
`countries` table作成時点で失敗し、後続のALTER/DROPやアプリ起動へ進まない。ただしfailed audit rowは
残り得るため、この失敗を通常手順として利用せず、上記inventoryとclone gateを先に完了する。
