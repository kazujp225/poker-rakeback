# Task 9 Report — ADM-MOVE-01〜02

## Status

完了。管理者のテーブル移動履歴を mock-store 全件走査から、認可済み DB Action と stable server pagination/search に置き換えた。移動元は同一セッションの直前の table 付き event から導出し、ページ内の session events と table metadata は各1回の batch query で取得する。UI は draft/applied search、server paging、初回 loading、error/retry、empty、data を分離し、失敗時の last-known page と stale/unmount guard を備える。

## Commit

このレポートを含む Task 9 focused commit。commit hash は handoff に記載する。

## TDD evidence

### RED

Command:

```text
PW_SKIP_SERVER=1 npx playwright test tests/admin-movements.spec.ts --reporter=line
```

Result: `14 failed`。server/helper tests は未実装の `src/lib/admin/movements.ts` に対して失敗し、presentation/wiring tests は mock-store と client-side pagination を使用する既存ページに対して失敗した。

### GREEN

Command and result:

```text
PW_SKIP_SERVER=1 npx playwright test tests/admin-movements.spec.ts --reporter=line
14 passed (632ms)
```

Covered:

- TC-ADM-MOVE-01-A〜D: start/seat-change/unknown/tie-break を含む stable from/to derivation
- TC-ADM-MOVE-01-E: non-admin は全 delegate query より前に拒否
- TC-ADM-MOVE-01-F: 51件、pageSize 50、page 2 の `skip: 50` と out-of-range clamp
- trimmed case-insensitive search の player screenName/realName/email、room name と count/page の同一 where
- 複数 page rows に対する session-event 1 query、table 1 query、ISO date serialization
- TC-ADM-MOVE-02-A〜B: fixture presentation、JST/業務ラベル、draft/applied submit-only search、clear/page reset
- TC-ADM-MOVE-02-C〜E: successful empty、throw+retry と last-known 保持、stale/unmount response の無効化
- production wiring: mock-store 非依存、`DataTable paginated` 非使用、error/retry/empty/server paging の独立表示

## Verification

```text
npm run typecheck
PASS (tsc --noEmit)

git diff --check
PASS

npm run build
PASS (Next.js 15.5.18, 76/76 static pages generated)
```

build 前に同 worktree の `next dev/build` が存在しないことを確認した。別 worktree `/Users/koukikaida/Desktop/zettai/poker-rakeback` の dev server のみ稼働中だった。

## Files changed

- `src/lib/actions/movements.ts`
- `src/lib/admin/movements.ts`
- `src/app/(admin)/admin/movements/page.tsx`
- `tests/admin-movements.spec.ts`
- `.superpowers/sdd/管理者画面バグ修正とqa検証_379d8f01.plan/task-9-report.md`

## Concerns

- build は成功。既存環境の複数 lockfile による Next.js workspace-root warning のみ出力された。
- Prisma schema/migration/shared UI/package/QA files は変更していない。

## Report

- Server Action は `requireAdmin()` を最初に実行し、Zod validation 後にのみ DB service を呼ぶ。
- DB query 数は通常、transfer count/page、page session events、table metadata の4回で item 数に依存しない。
- event order は page が `occurredAt desc, createdAt desc, id desc`、session history が逆向きの stable order。prior transfer も次の transfer の source になれる。
- UI controls は loading 中 disabled。request controller は in-flight を共有し、stop/request ID で stale write を防ぐ。
