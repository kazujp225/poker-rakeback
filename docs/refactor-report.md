# リファクタリング実施記録

対象指示書: [refactor-instructions.md](../refactor-instructions.md)。実施日: 2026-09-08。

## 基準と範囲（実装完了時点）

- ブランチ: `feature/refactor-core-boundaries-20260908`。
- HEAD: `655bcb3a84d7327887157377d2634078b15750b3`。commit・push・merge・デプロイは実施していない。
- 最新の完遂依頼に基づき、現在の作業フォルダと既存の未コミット変更を基準に、指示書にあるローカル検証を実施する方針を作業開始時に通知した。mainの取込みは行っていない。
- 開始時の既存変更は追跡済み19ファイルと未追跡7ファイル。元から存在した26ファイルのSHA-256を保存し、今回の変更と区別している。
- 実装範囲はD01〜D04。D05〜D15は提案の再確認だけであり、実装しない。
- D04の型定義不一致について指示書の停止条件に従って確認し、ユーザーの「承認する」という明示回答を受けて再開した。保存形式を維持したままSession型を合わせ、変換を抽出した。

## 要件ごとの状態

| 要件 | 状態 | 証拠 |
| --- | --- | --- |
| D01 引き継ぎ資料の更新 | 実装・静的確認済み | `handoff.md` のDB移行済み処理、旧交換保持、mock storeの役割、ポーリング/TZ/検証範囲を修正。設計・計画に履歴文書の注記 |
| D02 APIエラー判定の分離 | 実装・検証済み | `api/error-status.ts` に純粋判定を移動。旧dashboard exportは互換re-export。追加を含む16テスト成功、型検査・ビルド成功。既存の文言検査1失敗は変更前後で同一 |
| D03 既存の日時関数移動の引継ぎ | 確認済み、再編集なし | TypeScript ASTでHEADの旧4関数と新ファイルの関数本体が完全一致。15ファイルの新import、旧importゼロ。型検査成功 |
| D04 セッション変換の分離 | 完了 | mapper4件とprovider13件の計17テスト、アプリ型検査、全体テスト、ビルド、主要3導線が成功。レビュー指摘なし |
| 既存作業の保全 | 確認済み | 既存26ファイルのハッシュは不変 |
| Phase 5 提案の整理 | 記載済み | 本文末のD05〜D15表。対象コードは変更していない |
| 指示書全体の完遂 | 完了 | D01〜D04、必要な検証、既存作業の保全、提案の整理、最終監査を完了。既存不整合とskipは下記のとおり残す |

## 今回変更したファイル

| ファイル | 内容 |
| --- | --- |
| [handoff.md](./handoff.md) | 確認済みの現状と当時の計画を区別し、コード・設定への参照を追加 |
| [implementation-plan.md](./implementation-plan.md)、[system-design.md](./system-design.md) | 履歴文書である旨を冒頭に追記 |
| [error-status.ts](../src/lib/api/error-status.ts) | 共通の純粋なステータス判定を新設 |
| [dashboard-data.ts](../src/lib/admin/dashboard-data.ts) | 旧 `dashboardApiErrorStatus` を互換re-exportへ変更 |
| [error-response.ts](../src/lib/api/error-response.ts) | 共通APIからadmin依存を除去 |
| [error-status.test.ts](../src/lib/api/error-status.test.ts) | 構造的AuthError、不正な類似値、旧export互換性を検証 |
| [error-response.test.ts](../src/lib/api/error-response.test.ts) | 401/403/500の本文、ログ有無と回数を明確化 |
| [provider.test.ts](../src/lib/mock-store/provider.test.ts) | セッション順序・重複排除・他プレイヤー保持・日時/null・localStorage反映の2ケースを追加 |
| [types.ts](../src/lib/mock-store/types.ts) | 承認に基づき、SessionだけをDBのstring/nullと旧キャッシュの省略に対応させる |
| [session-mapper.ts](../src/lib/mock-store/session-mapper.ts) | 17フィールドの日時・nullable変換を純粋関数として抽出 |
| [session-mapper.test.ts](../src/lib/mock-store/session-mapper.test.ts) | 全フィールド、日時、null/undefined、ゼロ・空文字・DB由来の文字列、入力不変を検証 |
| [provider.tsx](../src/lib/mock-store/provider.tsx) | 2経路を同じmapperへ接続し、セッション配列のanyを除去 |
| [refactor-report.md](./refactor-report.md) | 本実施記録 |

`src/lib/time/format.ts` と既存の15画面等のimport変更、運用スクリプト、監査HTML、`.gitignore` 等は開始前からの作業であり、今回の実装成果に数えない。

## 維持を確認した挙動

- APIの判定条件は関数名以外、旧関数と同じ。`name === "AuthError"` と数値401/403の構造的判定を維持し、`instanceof` や新しい認可条件を導入していない。
- HTTPレスポンスは401「ログインが必要です」、403「この操作を行う権限がありません」、500「データの取得に失敗しました」を維持。500だけ元の例外を同じscopeでログに出す。
- 旧dashboard exportは新関数と同一参照であり、既存import先を一括変更していない。
- 日時整形の4関数は本体を変更していない。呼出元で新モジュールを参照していることを確認した。
- providerの追加テストは、active有無、履歴30件の要求、activeの先頭配置と重複除外、古い本人セッションの置換、他プレイヤーの保持、ISO日時とnull、保存結果を確認する。既存のlogout/利用者・店舗切替/遅延応答/StrictModeのテストも維持する。
- mapperは旧active/historyの17フィールドと同じ変換を行う。`SessionSyncInput` は日付だけをDateへ差し替えた入力、出力は全フィールドを持つ `Required<Session>`。型assertionや実行時のPrisma/認証依存はない。

## 検証環境とbaseline

検証は、追跡ファイルと未追跡ソースを現在の作業フォルダからコピーした専用ディレクトリで行った。生成Prisma clientもコピーし、既存 `node_modules` を利用した。依存関係の導入・更新は行っていない。

実 `.env` をコピーせず、環境変数はPATH等の必要項目とCI同等のダミーAUTH設定に限定した。Nodeは既存の `/Users/koukikaida/.nvm/versions/node/v22.17.0/bin` を使用し、グローバルのNodeやプロジェクト設定は変更していない。

- Node: v22.17.0、npm: 10.9.2。
- 検証ディレクトリ: `/var/folders/9g/tb8nxqyj5pj1qghtnj84hccm0000gn/T/poker-refactor-verify-npbgsq5o`。
- 実 `.env` の代わりに、検証が参照する追跡済み `.env.example` をコピーした。
- Git情報を必要とする静的テストのため、コピー先に独立したGit metadataを初期化した。元リポジトリのindex/HEADへは接続していない。
- `build.sh` のcheckout処理による元ファイルの上書きを避けるため、ビルドもコピー先で実行した。

| コマンド | baseline結果 | 補足 |
| --- | --- | --- |
| `git status --short --branch` / `git rev-parse HEAD` | 上記状態を記録 | 元作業フォルダ |
| `node scripts/check-migration-sql.mjs` | exit 0 | SQL静的チェックのみ |
| `npm test` | exit 0、1,023成功・7skip、73ファイル成功・2ファイルskip | 環境を揃えた最終baseline |
| `npm run typecheck` | exit 0 | アプリ型検査 |
| `npm run typecheck:qa` | exit 0 | 指定QAスクリプトのみ |
| `npm run lint:hooks` | exit 0 | 店舗3画面のみ |
| `npm run build` | exit 0 | 元ソースのアプリ動作を変更する前に実行 |

初回の隔離コピーでは `.env.example` とGit metadataが不足し、2テストが失敗した。コピー先の検証条件を補い、アプリコードを変更せずに全baselineを通過した。これを既存アプリの不具合とは扱わない。

## 各変更の検証

| コマンド・確認 | 結果 | 記録 |
| --- | --- | --- |
| D02分離前 `npm test -- src/lib/api/error-response.test.ts src/lib/api/error-status.test.ts` | exit 0、15成功 | `d02-before.log` |
| D02分離後 同コマンド | exit 0、16成功 | 旧export同一性を1件追加。`d02-after.log` |
| D04分離前 `npm test -- src/lib/mock-store/provider.test.ts` | exit 0、13成功 | `d04-before-settled.log` |
| レビュー後に履歴2件へ補強し、同コマンドを再実行 | exit 0、13成功 | `d04-before-final-fixture.log` |
| `npm run test:qa-data-safety` | exit 0、64成功 | `qa-safety.log`。DB並行性テストの代用ではない |
| `npm run typecheck`（今回の変更後） | exit 0 | `current-typecheck.log` |
| `npm test`（今回の変更後） | exit 0、1,038成功・7skip、74ファイル成功・2ファイルskip | `current-unit.log`。baseline比15テスト増、skip不変 |
| `npm run build`（今回の変更後） | exit 0 | `current-build.log`。元の設定ファイルとコピー先の最終内容も一致 |
| `npm exec --no -- playwright test tests/admin-dashboard-data.spec.ts tests/journey-a-player.spec.ts tests/journey-b-shop.spec.ts tests/journey-c-admin.spec.ts --reporter=line` | exit 1、24成功・既存不整合1失敗 | `e2e-d02.log`。主要3導線はすべて成功 |
| 変更前のdashboard/APIコードで管理画面specを再実行 | exit 1、21成功・同じ1失敗 | `d02-baseline-dashboard.log`。一時設定でサーバーを不要とする22件の静的/関数検証を実行 |
| D03のAST照合・import照合 | 4関数本体一致、15参照更新、旧参照0 | `/tmp/poker-refactor-format-verification.json` |
| 文書リンク確認 | 更新した3文書のローカル参照先に欠落なし | レビューでも47参照先を確認 |
| `git diff --check` / 既存26ファイルのハッシュ比較 | 空白エラーなし、既存内容不変 | 元作業フォルダ。`package-lock.json` / `next-env.d.ts` / `tsconfig.json` も変更なし |

providerの新規テストの初回実行では、未完了の動的importが次テストへ残り1件が失敗した。新規テストで既存テスト同様 `vi.dynamicImportSettled()` を待つように修正し、既存の期待値やprovider実装を変えずに13件成功した。

上表の `.log` は検証ディレクトリに保存している。DB用envを指定しなかったため `password-attempt.postgres.test.ts` 3件、`sessions.append-only-ledger.postgres.test.ts` 3件、`ledger-invariant.test.ts` のDB検証1件はskip。本作業でこれらのDB並行性・台帳不変条件の実DB検証を完了したとは主張しない。変更対象はAPIの純粋判定と文書・テストに限定している。

E2Eはローカル `poker_rakeback_test` のownerと接続数を確認してから実行した。既存の隔離server手順で専用DBだけをreset/migrate/seedし、テスト用アカウントを使用した。`E2E_DATABASE_READY=1` で既存のローカルDBサービスを利用し、別のDockerサービスを起動していない。終了後、テストサーバーの3000番portが解放されていることを確認した。

失敗したのは [admin-dashboard-data.spec.ts](../tests/admin-dashboard-data.spec.ts) のソース文言検査。期待値「プロモ申込一覧の取得に失敗しました」に対し、[promo/list/route.ts](../src/app/api/promo/list/route.ts) は「特典申込一覧の取得に失敗しました」を返す。両ファイルはHEADとバイト一致し、今回変更していない。隔離コピーのD02コードをHEADへ戻しても同じ失敗を再現したため、新規回帰は確認されていない。文言の正本を決める変更は今回に混ぜていない。

上表の `current-*` はD04の承認前までの検証である。承認後の結果は以下に分ける。

| D04承認後の検証 | 結果 | 記録 |
| --- | --- | --- |
| `npm test -- src/lib/mock-store/provider.test.ts src/lib/mock-store/session-mapper.test.ts` | exit 0、17成功 | `d04-after.log` |
| `npm run typecheck` | exit 0 | `d04-typecheck.log` |
| `npm test` | exit 0、1,042成功・7skip、75ファイル成功・2ファイルskip | `final-unit.log`。baseline比19テスト増、skip不変 |
| `npm run typecheck:qa` | exit 0 | `final-qa-typecheck.log` |
| `npm run lint:hooks` | exit 0 | `final-hooks.log`。店舗3ページの範囲を維持 |
| `npm run build` | exit 0 | `final-build.log` |
| `npm run e2e:smoke` | exit 0、3成功 | `e2e-final-smoke.log`。プレイヤー稼働、店舗の来店予定、管理者承認の主要導線 |

ソース・設定・テスト等551ファイルについて、現在の作業フォルダと検証コピーの内容一致を確認した。入力ハッシュは `/tmp/poker-refactor-final-inputs.json` に記録した。既存26ファイル、lockfile、Next/TypeScript設定の内容も維持し、元作業フォルダの `git diff --check` は成功した。

## レビュー

`requesting-code-review` スキルに従い、別エージェントがD01/D02/D03をread-onlyでレビューした。修正必須の指摘なし。D02の関数本体一致、旧export互換、HTTP契約、文書の根拠・参照先を確認済み。D03のAST検証結果は親担当の実測を使用した。

providerの追加テストには「履歴1件では順序逆転やactiveの先頭配置漏れを検出できない」という指摘があり、履歴2件・途中の重複activeというfixtureへ補強した。再レビューで指摘解消、追加所見なしを確認した。

承認後のD04本体もレビュー済み。17フィールドが旧2経路と参照変数名・空白以外で一致し、型修正が保存値を変えず、mapperがtype-only importだけであることを確認した。取得順・件数・重複排除・世代管理・保存処理の維持も確認し、追加所見なし。

## D04の承認と実装

[types.tsのSession](../src/lib/mock-store/types.ts) は当初 `endedAt?: string`、`totalPlayMinutes?: number` と定義し、`updatedAt` を持たなかった。一方、[provider.tsx](../src/lib/mock-store/provider.tsx) は実際にnullやISO文字列の `updatedAt` を保存していた。DB由来のstatusとactorはPrismaではstringであり、以前の狭いunion型とも隔たりがあった。

指示書D04の停止条件に従って確認し、ユーザーが承認した範囲でSession型を実データへ合わせた。nullable項目と旧キャッシュの省略を両方許容し、`updatedAt` は旧seedの互換性のためoptionalとした。status/actorの文字列を正規化せず保持し、旧 `SessionStatus` exportも削除していない。既存の保存内容を移行・書換えする処理は追加していない。

## 提案のみの項目の再確認

以下は現ソースで根拠を再確認した。今回は実装していない。

| 項目 | 現在の証拠 | 次の一手・必要な確認 |
| --- | --- | --- |
| D05 ビルド復元 | `build.sh:31` の無条件checkoutが残る | 一時repoと偽ビルドによる保全テスト後、pre-build内容の復元案を別タスクで検討 |
| D06 大型Action | `sessions.ts` のポイント計算・訂正・店舗請求が同居 | 呼出元/認可/ロックの対応表を作り、まず読み取りや純粋計算の小分離を検討。書込み分割は別途確認 |
| D07 リトライ差 | 共通helperのP2034/40001/40P01と、決済のP2002対応が異なる | 経路別の再試行表、冪等性・在庫・取消競合テストを先に用意し、意味を決めてから共通化 |
| D08 API契約 | `fetch-json.ts` はJSONを型として扱う。ページング既定50/最大100 | 対象API一つのproducer/consumerを列挙し、既存形式の契約テスト。応答統一は互換性確認後 |
| D09 日付・集計 | 3公開判定のsetHoursとサマリー90日/50セッション/200イベント | 正しい掲載TZ・集計範囲を質問。回答までは境界・上限を維持 |
| D10 翻訳 | `global-i18n-bridge.tsx` のMutationObserverと辞書群が併存 | 一画面の優先順位を明文化。fallback削除や全面移行はしない |
| D11 運用スクリプト | repairのmain直呼出し・独自TLSと既存編集が残る | CLIの副作用と純粋な計画を分離する案を別途確認。importでDB接続しない検証を先行 |
| D12 環境・RLS | ローカル既定NodeとCIの差、ADR内のNOBYPASSRLS切替説明の不整合 | 今回は既存Node22で検証。実ロール/ポリシー/稼働先は運用担当確認後に文書・設定の変更を検討 |
| D13 台帳の再読込 | `points.ts:481` の残高取得と536行のdetail取得 | 許可されたfixtureでquery数・時間を計測後、一度の計算を共有する案を検討。全台帳・期限・認可を維持 |
| D14 旧機能・seed | providerに旧交換読込とbuildSeed呼出しが存在 | 残高selector等の候補は利用先・保存互換性を確認してから扱う。今回削除しない |
| D15 検査範囲 | 限定lint/QA型検査/DB suiteのrunIfが残る | コマンド名だけで全体検証と判断しない。今回の結果もscopeとskipを分けて報告 |

## 完了条件の最終監査

| フェーズ・制約 | 確認した証拠 |
| --- | --- |
| Phase 0 基準・検証条件 | 開始時HEAD/差分の記録、featureブランチ、hooks設定、Node22の隔離コピー、baseline結果 |
| Phase 1 安全網 | 旧API判定で追加テスト15成功、旧providerで補強後13成功。旧コードへの期待を固定してから分離 |
| Phase 2 文書・既存整理 | 3文書の更新と参照先確認、D03の4関数本体一致・15import解決 |
| Phase 3 責務分離 | D02を検証後にD04を実装。型変更は明示承認を取得。DTOの17フィールド、順序、保存形式、旧exportの互換性を維持 |
| Phase 4 境界・検証 | mapperはtype-only依存、API共通層はadminの実行時依存なし。全ユニット・型検査・限定lint・ビルド・主要E2Eの結果と既存失敗の比較を記録 |
| Phase 5 提案 | D05〜D15の現状・次の一手・確認事項を記載。DB/認証/決済/運用の設計変更は実装していない |
| 既存作業・範囲 | 既存26ファイルのハッシュ不変、551検証入力の一致、空白エラーなし。生成物・過去migration・lockfileは手編集していない |
| レビュー・報告 | D01〜D04をレビュー済み。テストfixtureの指摘を修正・再確認し、本記録にコマンドと結果・skip・既存不整合を明記 |

今回の必須範囲に残作業はない。別件として、既存の管理画面specとAPIの文言不整合、D05〜D15の設計提案、未実施のDB専用7テストは残る。これらを解消済みとは扱わない。commit・push・merge・ブランチ削除・デプロイは実施していない。

## main反映前の統合レビュー（2026-09-08）

その後のユーザー依頼「レビューしてmainにpushして欲しい」に基づき、最新 `origin/main` の `54e48c32f08c486921954c9e95bfc15501ce0980` から隔離worktreeと `feature/refactor-main-integration-20260908` を作成した。上記の実装時点の記録とは基準を区別する。

D01〜D04と既存のD03移動を含む32ファイルを適用した。元の作業フォルダにあった運用スクリプト、`.gitignore`、監査HTML等は今回のコミットに含めず、全40ファイルの内容を保全した。ローカルmainには独自の履歴があるため、その参照も変更していない。

統合後の最初の全体テストは1,046成功・7skip・1失敗だった。`migration-infrastructure.test.ts` が要求する正式なDB操作コマンドの記載を引き継ぎ文書から省略していたため、`docs/handoff.md` に `npm run db:bootstrap:local` / `npm run db:seed:local` と用途を補った。旧隔離コピーの検証結果だけではこの欠落を検出できていなかったため、main反映の判定には本節の新しい結果を用いる。最新mainにある開発時のコンテンツ画像保存経路も同文書へ反映した。アプリコードやテストの判定条件は変更していない。

| 統合worktreeの検証 | 結果 |
| --- | --- |
| `npm test` | 1,047成功・7skip、76ファイル成功・2ファイルskip |
| 最終文書補正後の `npm test -- src/lib/migration-infrastructure.test.ts` | 21成功 |
| `npm run typecheck` / `npm run typecheck:qa` | 両方exit 0 |
| `npm run lint:hooks` | exit 0。既存の店舗3ページのみ |
| `npm run build` | exit 0 |
| `npm run e2e:smoke` | 主要3導線成功。専用ローカルDBのみ使用 |
| 独立コードレビュー | Critical / Important / Minorいずれも0件。最終文書補正も確認済み |
| 保全確認 | 元作業フォルダ40ファイル、lockfile、Next/TypeScript設定の内容不変 |

Node 22.17.0と既存の依存を使用し、実際の環境変数ファイルはコピーしていない。ログは統合worktreeの親ディレクトリに `merge-*.log` と `e2e-merge-smoke.log` として保存した。DB専用7テストのskipと既知の管理画面spec文言不整合は、ここでも解消済みとは扱わない。リモートへの反映・CI・マージ結果は対応PRを参照する。
