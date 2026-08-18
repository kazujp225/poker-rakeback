# Task 6 report — ADM-PROMO-01

## Status

Complete. The admin promotion approval path now has a same-tick client
single-flight guard and a shared transactional server invariant for both the
API route and Server Action.

## RED / GREEN evidence

- RED: `PW_SKIP_SERVER=1 npx playwright test tests/admin-promo-double-submit.spec.ts --reporter=line`
  failed 9/9 before implementation. The missing client helper/server core and
  absent route/action/page wiring produced the expected assertion failures.
- GREEN: the same focused command passed 9/9 after implementation.
- Review fix RED: the strengthened 14-test spec failed 3 tests: the rejection
  reload handler/export was missing, the page did not call it, and a whitespace
  application ID entered the transaction and returned 200. A follow-up RED
  verified that rejection reload failure used `danger` instead of `warning`.
- Review fix GREEN: the strengthened focused spec passed 14/14.
- Body-validation fix RED: the 15-test spec failed the new route execution
  case because a `null` JSON body reached destructuring and returned fixed 500.
- Body-validation fix GREEN: the focused spec passed 15/15 after validating the
  parsed body as a non-null, non-array object and mapping JSON parse failure to
  400 before transaction entry.

## Implemented behavior

- The client claims each application ID synchronously, ignores a same-ID
  duplicate, disables approve/reject for that row, and displays `承認中...`.
- HTTP JSON errors retain their safe message. Network and non-JSON failures use
  the fixed communication message. Every path releases the ID in `finally`, so
  retry remains possible.
- A successful approval refreshes once. A failed approval never refreshes or
  replaces current rows. A refresh failure is reported separately after the
  approval success notification.
- The API and `approvePromoApplication` Server Action require admin and call the
  same approval core.
- The core runs lookup, pending-only `updateMany`, and winner-only player update
  in one transaction. `count === 0` conflicts; only `count === 1` reaches the
  player update. Approval clears `adminRejectReason` and records reviewer/time.
- API errors map to 404, 409, AuthError 401/403, and a fixed non-leaking 500.
  The Server Action returns safe failures for known, auth, and unexpected errors.
- A successful rejection now owns its success notification and catches the
  follow-up refresh failure, emitting a distinct warning without an unhandled
  rejection.
- The approval API accepts only a non-empty string application ID; invalid
  runtime values return 400 before the transaction.
- The API also treats a `null` body, array body, and invalid JSON as invalid
  input and returns the same 400 without entering the transaction.
- Route and Server Action coverage now executes the real approval core over a
  stateful fake transaction. AST `CallExpression` checks replace the former
  source-string checks and guard the shared core/transaction/page wiring.

## Changed files

- `src/app/(admin)/admin/promo-applications/page.tsx`
- `src/app/api/promo/approve/route.ts`
- `src/lib/actions/promo-applications.ts`
- `src/lib/admin/promo-approval-single-flight.ts`
- `src/lib/promo/approve-application.ts`
- `tests/admin-promo-double-submit.spec.ts`
- `.superpowers/sdd/管理者画面バグ修正とqa検証_379d8f01.plan/task-6-report.md`

## Verification

- Focused Playwright spec: 15 passed.
- `npm run typecheck`: passed.
- `git diff --check`: passed.
- `npm run build`: passed. Next.js emitted the repository's multiple-lockfile
  workspace-root warning; compilation, type validation, and static generation
  completed successfully.

## Commit

Focused Task 6 commit (hash recorded in the task handoff).

Review fix committed separately as a focused follow-up (hash recorded in the
task handoff).

Body-validation fix committed separately as a focused follow-up (hash recorded
in the task handoff).

## Concerns

- No functional blockers. The production build warning about multiple lockfiles
  is pre-existing repository configuration and outside this task's ownership.
