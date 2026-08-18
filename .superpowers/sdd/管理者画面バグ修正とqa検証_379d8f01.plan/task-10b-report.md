# Task 10B report — ADM-DESIGN-03 operations pages

## Status

PASS — dashboard と高頻度 approval/operations pages を industrial/editorial hierarchy に再構成し、Task 3/4/6 の data・retry・authoritative refresh・paging/polling・single-flight 契約、および `e19b1f4` の wide point modal 契約を維持した。accessibility / code review fix round を含め、focused、回帰、型、diff、build はすべて通過した。

## Commit

- `0b67a975866dc14913f93ce14e1318d3b27972bb` — `fix(admin): prioritize operations approval queues`
- `fix(admin): improve operations accessibility and recovery` — review fix round。確定 hash は task handoff に記載する。

## RED / GREEN evidence

### RED

production 実装より先に `tests/admin-operations-layout.spec.ts` を追加した。

- 実行: `PW_SKIP_SERVER=1 npx playwright test tests/admin-operations-layout.spec.ts --reporter=line`
- 結果: `4 passed / 7 failed`
- 想定どおり失敗した契約:
  - dashboard に actionable queue / live-today / secondary summary の明示的な順序がない
  - point / promo / session corrections に単一 toolbar と table-primary surface がない
  - approval pages に h2 section がなく、small secondary copy が低 contrast hard-coded color を使用
  - async approval/rejection Modal の page-level `closeDisabled` と `finally` retry release が未配線
- RED 時点でも既存 wide/local-scroll と Task 3/4/6 regression source contracts は pass した。

### GREEN

- focused: `11 passed`
  - `tests/admin-operations-layout.spec.ts`
- focused + regression: `66 passed`
  - `tests/admin-operations-layout.spec.ts`
  - `tests/admin-dashboard-data.spec.ts`
  - `tests/admin-point-approvals.spec.ts`
  - `tests/admin-promo-double-submit.spec.ts`
- `e19b1f4` computed layout regression: `4 passed`
  - `tests/admin-dashboard-point-modal-layout.spec.ts`
  - isolated worktree を port 3011 で配信し、1440px の header overlap/local scroll と 375/412px の labeled-card/no-overflow を実測した。
- `npm run typecheck`: PASS
- `git diff --check`: PASS
- `npm run build:next`: PASS（76/76 static pages generated）

## Accessibility / code review fix round

### RED

- accessibility review tests 追加直後: `11 passed / 4 failed`
  - dashboard の nested `Link > Button`
  - point checkbox の accessible name / 44px label target
  - point / promo filter の group / pressed state
  - point pagination range の live status
- code review tests 追加直後: `15 passed / 2 failed`
  - promo / session corrections の永続 load error・retry・last-known rows
  - operations pages に限定した DataTable pagination の mobile 44px target

### GREEN

- focused: `17 passed`
  - `PW_SKIP_SERVER=1 npx playwright test tests/admin-operations-layout.spec.ts --reporter=line`
- focused + Task 3/4/6 regression: `72 passed`
  - `tests/admin-operations-layout.spec.ts`
  - `tests/admin-dashboard-data.spec.ts`
  - `tests/admin-point-approvals.spec.ts`
  - `tests/admin-promo-double-submit.spec.ts`
- `npm run typecheck`: PASS
- `git diff --check`: PASS
- `npm run build:next`: PASS（76/76 static pages generated）
- generated production CSS: PASS
  - `max-width: 40rem` で operations page 配下の `.data-table-shell + div select/button` に `height: calc(var(--spacing) * 11)` が生成された。
  - shared `DataTable` の既定 `h-8` は未変更。

### Delivered review fixes

- Dashboard の緊急actionを nested interactive から単一 `Link` へ変更し、native link の Tab / Enter 操作を1要素に限定した。
- Point approvals の header / row checkbox に具体的 accessible name と 44×44px label hit area を追加した。
- Point / promo filter を named group とし、各 toggle に `aria-pressed` を実配線した。
- Point の server pagination range を polite / atomic live status にした。
- Promo / session corrections の取得失敗を empty state と区別する永続 alert に変更し、retry中も last-known rows を保持した。
- Promo は初回 / 手動retryだけ error を画面内で処理し、承認・却下後refreshでは従来どおり rejection を single-flight helperへ伝播するため、成功とreload失敗の通知契約を維持した。
- Dashboard / promo / session corrections の paginated `DataTable` は page-scoped mobile selector、point の独自page-size selectは owned call-siteで44px化した。共有componentとdefault/player/shop表示は変更していない。

## Delivered

- Dashboard の first hierarchy を「承認キュー → 本日の稼働 → 二次 summary」に変更。一次指標をプロモ・ポイント・稼働時間修正の3件へ絞り、登録人数・稼働中・本日付与・本日利用は compact live strip に移した。
- Dashboard のプロモ summary を、外側 surface と divider-based rows/metrics に統合。equal-weight cards と cards-in-cards を除去し、既存 participant filter・report link・modal behavior は維持した。
- Point approvals は filter、selection、batch action を1つの wrap-capable toolbar に統合し、server-paged table を主面にした。`付与pt` の nowrap/right align と既存列 minimum を維持した。
- Promo approvals は filter toolbar と table-primary hierarchy に変更し、document preview と per-ID approval single-flight を維持した。
- Session corrections は request ごとの nested card stack を responsive DataTable に置換し、current/requested/difference/reason/action の読み順を明確化した。詳細比較と manual-adjustment confirmation は既存 Modal に保持した。
- Small secondary copy は Task 10A の `--admin-text-muted`、small danger copy は `--admin-accent-text` を使用。状態は StatusTag と明示ラベルを併用し、色だけに依存しない。
- Touch-primary / row action / filter controls は owned pages で 44px minimum を確保した。
- Dashboard approval Modal は `closeDisabled={isApproving}`、point rejection は `closeDisabled={isPending}`、promo rejection は `closeDisabled={isRejectPending}`、session correction の2 Modal は `closeDisabled={isPending}` を実配線した。
- Point/promo rejection は pending guard + disabled footer/input + `try/catch/finally` を持ち、処理中の Escape/backdrop/X/footer close・再送を防ぎ、失敗後は同じ dialog で再試行できる。
- `tests/admin-operations-layout.spec.ts` は call-site wiring と shared Modal の `aria-busy` / Escape / backdrop / close-button / retry lifecycle contract を合わせて検証する。

## Files changed

- `src/app/(admin)/admin/dashboard/page.tsx`
- `src/app/(admin)/admin/point-approvals/page.tsx`
- `src/app/(admin)/admin/promo-applications/page.tsx`
- `src/app/(admin)/admin/session-corrections/page.tsx`
- `tests/admin-operations-layout.spec.ts`
- `.superpowers/sdd/管理者画面バグ修正とqa検証_379d8f01.plan/task-10b-report.md`

## Concerns / deferred verification

- この worktree では `DATABASE_URL` と `NEXTAUTH_SECRET` が未設定で、代表データを持つ authenticated fixture を利用できなかったため、実ページ screenshot は TEST-01 へ defer する。
- DB 不要の production CSS fixture では 1440/375/412px の wide point modal を実測済み。TEST-01 では実データを使い、dashboard first viewport、各 toolbar/table、long player/promotion/reason copy、pending/empty/error states の screenshot と document overflow を再確認する。
- port 3000 は別 worktree の dev server が使用中だったため停止・変更せず、computed regression は port 3011 の isolated server で実行した。
- review fix round 中に追加確認した live `admin-design-system` suite は `PW_SKIP_SERVER=1` だと既存 port 3000 の別worktreeを参照したため有効な判定にならなかった。Task 10B の隔離された静的focused/regression 72件と production build / generated CSS check はすべて通過している。
