# Task 8 report — ADM-AUTH-01

## Status

完了。`getCountries()` と `getRooms()` は `requireAdmin()`、`getTables(roomId)` は `requireShopContext(roomId)` を Prisma query より先に await する。認可例外は catch せず、既存 `AuthError.statusCode` の 401 / 403 をそのまま保持する。

役割行列は次のとおり。

- admin: countries / rooms / tables を許可
- 同一 room の shop staff: tables のみ許可
- 異なる room の shop staff: tables を 403 で拒否
- player: 全対象を 403 で拒否
- anonymous: 全対象を 401 で拒否

認可失敗時は対象 delegate の query call count が 0 であることを executable fake で確認した。公開 Server Action にテスト専用引数や新しい production seam は追加していない。`getRateOptions`、`getAdminRateOptions`、role helper、callers/pages は変更していない。

## Commit

Focused commit: `fix: authorize admin master reads`。この report 自身を同一 commit に含めるため、最終 hash は handoff に記載する。

## Tests

### RED

production 変更前に次を実行した。

```text
PW_SKIP_SERVER=1 npx playwright test tests/admin-master-auth.spec.ts --reporter=line
```

結果は exit 1、5/5 failed。admin 実行の event 列には query だけがあり auth がなく、shop staff / player / anonymous の呼出は reject せず query へ到達し、production wiring test も3 Action の先頭が Prisma return であることを検出した。

### GREEN

production 変更後と test fixture 型修正後に同じ focused command を再実行した。

```text
Running 5 tests using 1 worker

TC-ADM-AUTH-01-A: admin succeeds for countries, rooms, and tables after one authorization each
TC-ADM-AUTH-01-B: same-room staff succeeds only for tables
TC-ADM-AUTH-01-C: other-room staff gets 403 before the table query
TC-ADM-AUTH-01-D: player gets 403 and anonymous gets 401 without any master query
production wiring authorizes each master read before its Prisma query

5 passed
```

実行 seam は production `master.ts` を TypeScript transpile し、auth と Prisma delegate の依存だけを deterministic fake に差し替える。実 DB を初期化せず、実 Action の認可順序、引数、返却、query count を検証する。AST assertion でも countries / rooms が `requireAdmin`、tables が `requireShopContext(roomId)` を query 前に呼ぶ production wiring を固定した。

追加検証:

- `npm run typecheck` — exit 0
- `git diff --check` — exit 0
- `npm run build` — exit 0、compile / type validation / static generation 76/76 完了

既存 `tests/admin-table-rate-master.spec.ts` は login、起動済み Next server、DB-backed admin fixture を必要とする browser E2E であり DB 非依存ではない。そのため brief の条件に従い focused gate では実行せず、後続 local QA gate の対象として残した。

Playwright は既存の `NO_COLOR` / `FORCE_COLOR` warning、Next build は既存の multiple-lockfile workspace-root inference warning のみを出力した。

## Concerns

- Blocking concern はない。
- Task 7 が同じ worktree で shop staff load flow を別ファイルに実装中である。Task 8 はその所有ファイルを編集・stage していない。
- live DB / login browser regression は本 focused task では未実施。認可と query-zero は deterministic executable seam、bundle 接続は production build で検証した。

## Report

変更ファイル:

- `src/lib/actions/master.ts`
- `tests/admin-master-auth.spec.ts`
- `.superpowers/sdd/管理者画面バグ修正とqa検証_379d8f01.plan/task-8-report.md`
