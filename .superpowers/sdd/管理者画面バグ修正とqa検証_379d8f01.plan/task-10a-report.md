# Task 10A report — ADM-DESIGN-01/02 + ADM-UI-01

## Status

PASS — admin 専用の industrial/editorial operations console、共有 UI の accessibility contract、responsive sticky action / amount column metadata を実装し、focused・型・build を通過した。後述の DB fixture 依存 E2E 1件は「承認待ち 0件」のため実行前条件を満たさず、Task 10A 変更とは無関係な外部データ blocker として記録する。

## Commit

- `fix(admin): establish operations console design system`
- accessibility / code-review fix round も別の focused commit として追加。確定 hash は task handoff に記載する。

## RED / GREEN evidence

### RED

`tests/admin-design-system.spec.ts` を production 実装より先に追加し、次を確認した。

- admin variant / sidebar がなく、375/412px fixture で sidebar が `display: block`
- centralized admin tokens / component variants / modal focus helpers がない
- `getDataColumnKind("付与pt")` が未実装
- sticky action / reduced-motion / accessible wide-scroll 契約がない

実行: `PW_SKIP_SERVER=1 npx playwright test tests/admin-design-system.spec.ts --reporter=line`

### GREEN

- focused: `14 passed`
  - 実行: `PLAYWRIGHT_TEST_BASE_URL=http://localhost:3100 PW_SKIP_SERVER=1 npx playwright test tests/admin-design-system.spec.ts --reporter=line`
  - 既存の port 3000 は別 worktree の dev server が使用中だったため、この isolated worktree を port 3100 で配信した。
- regression: `24 passed`
  - `tests/admin-dashboard-point-modal-layout.spec.ts`
  - `tests/admin-point-approvals.spec.ts`
  - `tests/admin-dashboard-approval-confirmation.spec.ts`
- `npm run typecheck`: PASS
- `git diff --check`: PASS
- `npm run build:next`: PASS（76/76 static pages generated）

### Accessibility / code-review fix round

- RED: `createConfirmActionController` のライフサイクルテストを先に追加し、未実装で `1 failed` を確認。従来の action lock は完了後に解除されないことを review で確認。
- GREEN: production build を `next start` で配信し、`tests/admin-design-system.spec.ts` は `18 passed`。
- ConfirmModal は async/sync `onConfirm` を内部 await。pending 中は dialog `aria-busy` + X/cancel/confirm 無効化、同一 dialog 連打防止、close/reopen 後も先行 Promise 完了まで再送不可、resolve/reject の `finally` 解除、sync の same-tick 二重送信防止、unmount 後 state write 防止を実行テストで確認。
- built CSS computed 回帰で default/player/shop 相当の table header/column/status/card が従来値のままで、`admin-console` 祖先がある場合だけ sticky/column minimum/semantic border/raised card になることを確認。
- nested Modal の body scroll lock を module-level ref count で一元化し、順不同 close でも最後の modal が閉じるまで `overflow: hidden` を維持するテストを追加。
- post-fix regression: DB 不要の 22件とプロモ確認 E2E 1件は PASS。ポイント確認 E2E 1件は DB が `ポイント承認待ち 0件` で approve button が存在せず FAIL（実装エラーではなく fixture precondition）。fix round 前の同一 regression suite は `24 passed`。
- `npm run typecheck`: PASS（既存 ConfirmModal callsite の戻り型を含む）、`git diff --check`: PASS、`npm run build:next`: PASS（76/76）。
- `npm audit --audit-level=critical`: 既存 lockfile で `15 vulnerabilities (1 low, 3 moderate, 9 high, 2 critical)`。critical は `@auth/core` / `next-auth` 系。package/lockfile は所有範囲外のため変更せず、Task 11 の release blocker として引き継ぐ。

## Delivered

- `AppFrame` に後方互換の `admin-console` variant を追加。default/player/shop branch は既存の 560px shell、bottom nav、design-selector footer を維持し、admin branch だけ footer を除外。
- desktop >=1024px は 232px sidebar + utility header + max 1440px main。mobile は compact header、既存5 tab label、safe-area bottom nav、44px以上の操作 target を維持。
- desktop sidebar に Dashboard / Approvals / Operations / Master / Content の grouped navigation と全 More destination を直接配置。`aria-current`、visible focus、breakpoint 排他表示を実装。admin frame の先頭には focus 時表示される skip link を置き、Enter で `#admin-main` へ移動する実行テストを追加。
- admin surface tokensを `#0B0E11` / `#111418` / `#1A1D24` で定義。赤は current/primary、semantic info/warning/success/danger は centralized mapping を StatusTag / StatusPill / Alert / Toaster で共有。
- `PageHeader` breadcrumb slot / single h1 / desktop right actions、Card panel/metric/form variantsを追加。既定 Card の player/shop visual compatibility は維持。
- DataTable に admin-only sticky header、既定 `scope="col"`、pagination polite live status、explicit `identity/wide/datetime/amount/status/action` metadata、keyboard-focusable labeled wide-scroll regionを追加。operations 向け sticky/column/card/status visuals は `[data-app-variant="admin-console"]` 下に限定。
- `付与pt` は production classifier で `amount` となり、1440 computed CSS で `nowrap`、112px minimum、right align を確認。375/412/1100 は label 付き card、static/left action、body overflow <=1px を確認。
- `stickyActions` は table container >1100px のみ `position: sticky; right: 0`、opaque background、z-index、dividerを適用。<=1100px は static reset。
- Modal に real title `aria-labelledby`、initial focus、Tab/Shift+Tab trap、guarded Escape/backdrop、trigger focus restore、44px `type="button"` close controlを追加。ConfirmModal は Promise completion を内部管理し、processing 中は `aria-busy` と close/cancel/confirm disabled を同期、Enter / Space / double-click の二重実行を防止する。
- Nested modal は module stack で最前面だけが Tab/Escape を処理し、背面 dialog は `inert` + `aria-hidden`、最前面を閉じると元 dialog と trigger focus を復元する。
- admin console 内の animation / transition は `prefers-reduced-motion: reduce` で停止。admin text/semantic token pairs は normal text AA を上回る contrast を確保。

## Files changed

- `src/components/app-frame.tsx`
- `src/app/(admin)/admin-frame.tsx`
- `src/app/globals.css`
- `src/lib/theme.ts`
- `src/components/ui/page.tsx`
- `src/components/ui/card.tsx`
- `src/components/ui/table.tsx`
- `src/components/ui/status-tag.tsx`
- `src/components/ui/status-pill.tsx`
- `src/components/ui/alert.tsx`
- `src/components/ui/toaster.tsx`
- `src/components/ui/modal.tsx`
- `tests/admin-design-system.spec.ts`
- `.superpowers/sdd/管理者画面バグ修正とqa検証_379d8f01.plan/task-10a-report.md`

## Concerns / deferred verification

- Focused browser fixtures load the production stylesheet and execute computed layout/focus behavior without depending on authenticated database data. The final TEST-01 pass should still capture the authenticated admin pages with representative long data at 1440/1024/412/375, confirm sticky behavior while scrolling the real table, and re-measure document overflow.
- The existing `e19b1f4` dashboard wide-scroll wiring and mobile card reset remain intact and passed their dedicated regression suite.
- `LanguageMenu` 自体の accessible name / expanded state 改善は Task 10A の所有範囲外（`src/components/language-menu.tsx`）のため、Task 10 後続の accessibility pass へ引き継ぐ。
- `point-approvals` の通常 `Modal` に対する page-level `isPending` / `closeDisabled` 配線は Task 10B の所有範囲のため、当該ページを変更せず後続へ引き継ぐ。
- `npm audit` の 2 critical は package/lockfile 変更が必要なため Task 11 blocker。`npm audit fix` は実行していない。
