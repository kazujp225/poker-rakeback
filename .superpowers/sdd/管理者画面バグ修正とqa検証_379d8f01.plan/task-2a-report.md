# Task 2A report — PRE-03/04 QA contract reconciliation

## Status

完了。QA fixture を標準完了セッション2件と movement 完了セッション1件へ揃え、manifest 非依存の read-only `--assert-absent`、および post-seed dry-run の全 deterministic QA ID／件数証跡を実装した。既存の manifest exact-set、transaction、delete-count、idempotency、verify の fail-closed 契約は維持した。

最終 manifest は22 entity、合計46行:

- `admin`: 1
- `shopStaff`: 1
- `player`: 5
- `contentItem`: 2
- `campaign`: 1
- `pointRule`: 1
- `promoApplication`: 3
- `shopApproval`: 3
- `kycVerification`: 3
- `session`: 3
- `sessionEvent`: 7
- `pointLedgerEntry`: 5
- `unapprovedPointAllocation`: 1
- `playerAvailability`: 2
- `favoritePromotion`: 1
- `exchangeMenu`: 1
- `pointExchangeRequest`: 1
- `storeProduct`: 1
- `paymentQrToken`: 1
- `paymentCodeRateLimit`: 1
- `pointPurchase`: 1
- `playerCard`: 1

## Commit

Focused follow-up commit: `fix: reconcile QA preflight contracts`。最終 commit hash は handoff に記載する（この report 自身を同一 commit に含めるため）。amend は使用しない。

## Tests

- Baseline: focused suite 23/23 passed before changes.
- RED: 新規契約テスト追加後、既存23件は通過し、新規6件が期待どおり失敗した。
- GREEN: `PW_SKIP_SERVER=1 npx playwright test tests/qa-data-safety.spec.ts --reporter=line` — 29/29 passed.
- `npm run typecheck:qa` — passed.
- `npm run typecheck` — passed.
- `git diff --check` — passed.
- DB/network 接続・実 query/write は実行せず、全検証を deterministic `FakeQaDatabase` で実施した。

## Concerns

- 実DBでの統合実行は明示的に禁止されているため未実施。実行環境固有の接続検証は本タスクの証拠に含まない。
- 旧2-session manifest は新しい deterministic exact-set と一致せず、意図どおり fail closed する。既存 run を流用せず、absence proof から新規 run lifecycle を開始する必要がある。
- `--assert-absent` は deterministic ID と deterministic QA `.test` email のみを照合し、別 run／通常行は対象外。衝突時は entity ごとの count を出力して非0終了し、write／transaction は行わない。

## Report

変更ファイル:

- `scripts/qa-db-guard.ts`
- `scripts/seed-qa-data.ts`
- `scripts/cleanup-qa-data.ts`
- `tests/qa-data-safety.spec.ts`
- `.superpowers/sdd/管理者画面バグ修正とqa検証_379d8f01.plan/task-2a-report.md`
