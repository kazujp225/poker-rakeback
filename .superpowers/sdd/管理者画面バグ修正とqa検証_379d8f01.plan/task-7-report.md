# Task 7 Report — ADM-STAFF-01

## Status

完了。店舗アカウント一覧の初回二重取得を除去し、Strict Mode replay と重複 retry は同じ in-flight request を共有する。loading / empty / error を分離し、失敗時は既存データを保持したまま日本語エラーと再試行を表示する。作成処理と一覧 loading も分離し、作成成功後の refresh 失敗は作成失敗とは別に通知する。

## Commit

このレポートを含む Task 7 focused commit。commit hash は handoff に記載する。

## TDD evidence

### RED

Command:

```text
PW_SKIP_SERVER=1 npx playwright test tests/admin-shop-staffs-load.spec.ts --reporter=line
```

Result: `6 failed`。TC-ADM-STAFF-01-A〜E は未実装の `src/lib/admin/shop-staffs-data` を解決できず失敗し、page wiring proof は `createShopStaffDataLoader` が存在しない既存ページに対する期待で失敗した。

### GREEN

Command and result:

```text
PW_SKIP_SERVER=1 npx playwright test tests/admin-shop-staffs-load.spec.ts --reporter=line
6 passed (538ms)
```

Covered:

- TC-ADM-STAFF-01-A: staff / room を各1回取得し、空選択だけ先頭 room を選択、既存選択を保持
- TC-ADM-STAFF-01-B: Strict Mode-like double start で両 Action を各1回に共有
- TC-ADM-STAFF-01-C: 初回失敗を empty にせず、既存値保持、retry 成功で error clear
- TC-ADM-STAFF-01-D: concurrent load / retry の dedupe、unsubscribe 後の consumer state write なし
- TC-ADM-STAFF-01-E: create 成功時のみ refresh 1回、create failure 時 refresh 0回、refresh failure を creation success と分離
- page wiring: `roomId` が load effect dependency ではなく、helper の loading / error / retry を使用

## Verification

```text
npm run typecheck
PASS (tsc --noEmit)

git diff --check
PASS

npm run build
PASS (Next.js 15.5.18, 76/76 static pages generated)
```

## Files changed

- `src/app/(admin)/admin/shop-staffs/page.tsx`
- `src/lib/admin/shop-staffs-data.ts`
- `tests/admin-shop-staffs-load.spec.ts`
- `.superpowers/sdd/管理者画面バグ修正とqa検証_379d8f01.plan/task-7-report.md`

## Concerns

- build は成功。既存環境の複数 lockfile による Next.js workspace-root warning のみ出力された。
- 別担当の `src/lib/actions/master.ts` と `tests/admin-master-auth.spec.ts` は Task 7 の編集・stage・commit 対象に含めていない。

## Independent review remediation

REQUEST CHANGES の2点を追補した。

- `create()` が throw した場合、例外の `message` を返さず固定の「作成に失敗しました」に正規化する。`success: false` で返る業務エラーは従来どおり保持する。
- 異なる `getStaffs` / `getRooms` Action pair を持つ loader を並行実行し、各 Action が各1回、自身の snapshot だけを受け取る分離テストを追加した。

Review RED:

```text
PW_SKIP_SERVER=1 npx playwright test tests/admin-shop-staffs-load.spec.ts --reporter=line
1 failed, 7 passed (890ms)
```

`TC-ADM-STAFF-01-E2` が内部例外 `P2002 db.internal.local auth-token=secret` をそのまま受け取って失敗した。Action pair 分離の `TC-ADM-STAFF-01-B2` は同じ RED run で通過し、既存 pair-keyed sharing が分離を維持することを確認した。

Review GREEN:

```text
PW_SKIP_SERVER=1 npx playwright test tests/admin-shop-staffs-load.spec.ts --reporter=line
8 passed (530ms)
```

Review verification: `npm run typecheck` PASS、`git diff --check` PASS、同時 build process がないことを確認後の `npm run build` PASS（76/76 static pages）。
