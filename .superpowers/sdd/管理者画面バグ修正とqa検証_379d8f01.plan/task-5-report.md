# Task 5 Report — ADM-HOOK-01〜04

## Status

Complete. Four admin pages now declare every Hook in invariant order across MockStore role transitions. Their non-admin render remains `null`, and all existing admin data effects return before work when `isAdmin` is false.

## Implementation

- Derived `isAdmin` immediately after `useMockStore()` on campaigns, exchange rates, room point settings, and promotions.
- Moved each role-based `return null` after the component's final Hook.
- On campaigns, kept the role return after the late rate-option effect and both simulator memos.
- Guarded all three campaigns effects, the exchange-rates load effect, and the room-point-settings load effect with `if (!isAdmin) return`.
- Added `isAdmin` to every guarded effect dependency list and retained `loadData` in the room-point-settings effect dependency list.
- Did not change middleware, auth/session architecture, actions, providers, shared components, or route reachability.

## TDD evidence

### RED

Command:

```bash
PW_SKIP_SERVER=1 npx playwright test tests/admin-hooks.spec.ts --reporter=line
```

Result before production changes: exit 1, 8 failed. The `A` cases failed because `isAdmin` was not derived and the role return preceded later Hooks; the `B` cases failed because effects lacked non-admin guards, and promotions still had 18 Hooks after its role return.

### GREEN

Same command after the implementation: exit 0, 8 passed in 764 ms.

Covered cases:

- `TC-ADM-HOOK-01-A` / `01-B`: campaigns final-Hook ordering and all three effect guards.
- `TC-ADM-HOOK-02-A` / `02-B`: exchange-rates final-Hook ordering and load guard.
- `TC-ADM-HOOK-03-A` / `03-B`: room-point-settings final-Hook ordering, load guard, and stable `loadData` dependency.
- `TC-ADM-HOOK-04-A` / `04-B`: promotions final-Hook ordering, no Hook after the role return, and no admin Action/effect data source.

The regression tests parse the TSX with the installed TypeScript AST API; they do not depend on line numbers.

## Verification

- `npm run typecheck` — exit 0.
- `git diff --check` — exit 0.
- `npm run build` — exit 0; Next.js compiled, type-checked, and generated 76/76 static pages. It emitted the pre-existing workspace-root warning caused by multiple lockfiles.

## Files changed

- `src/app/(admin)/admin/campaigns/page.tsx`
- `src/app/(admin)/admin/exchange-rates/page.tsx`
- `src/app/(admin)/admin/room-point-settings/page.tsx`
- `src/app/(admin)/admin/promotions/page.tsx`
- `tests/admin-hooks.spec.ts`
- `.superpowers/sdd/管理者画面バグ修正とqa検証_379d8f01.plan/task-5-report.md`

## Concerns

- No runtime browser assertion was added because no reliable local authenticated fixture was available to induce the required MockStore non-admin-to-admin transition. The required AST regression suite covers the Hook-order and unauthorized-effect invariants; full reachable-route validation remains for TEST-01/QA.
- `/admin/campaigns` and `/admin/room-point-settings` middleware behavior was intentionally left unchanged.

## Fix round 1 — AST review remediation

The production implementation remained unchanged. The AST suite was strengthened to verify:

- The exact initializer `state.auth.role === "admin"` and the exact role return `if (!isAdmin) return null` by AST node/operator shape rather than regex text matching.
- Every Hook call is a direct, unconditional statement in the component body. Hooks inside a condition, loop, nested function, or another Hook callback are rejected.
- Each page effect starts with the non-admin guard, contains its page-specific call after that guard, and lists all required dependencies.
- Guarded `loadData` calls remain connected to their expected Action calls: campaigns (`getCampaigns`, `getRooms`, `getAdminRateOptions`), exchange rates (`getExchangeRates`, `getCountries`), and room point settings (`getRooms`, `getCampaigns`). Campaign MockStore and rate-label synchronization calls are also required in their guarded effects.

### Fix-round RED

Command:

```bash
PW_SKIP_SERVER=1 npx playwright test tests/admin-hooks.spec.ts --reporter=line
```

Result with the original loose validators: exit 1, 8 passed and 6 failed in 2.3 s. All six mutation fixtures were incorrectly accepted: reversed `isAdmin` comparison, reversed role-return polarity, conditional Hook, loop Hook, nested-function Hook, and deletion of the guarded data call.

### Fix-round GREEN

Same command after strengthening the validators: exit 0, 14 passed in 633 ms.

Additional verification:

- `npm run typecheck` — exit 0.
- `git diff --check` — exit 0.
- `npm run build` — exit 0; Next.js generated 76/76 static pages, with only the pre-existing multiple-lockfile workspace-root warning.
