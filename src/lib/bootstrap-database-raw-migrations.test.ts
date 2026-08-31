import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"

const uploadInvariantMigration =
  "20260828010000_upload_rate_limit_bootstrap_invariants"

describe("bootstrap database migrations", () => {
  test("空DB bootstrapはmigration履歴をそのままdeployする", () => {
    const bootstrap = readFileSync(
      resolve(process.cwd(), "scripts/bootstrap-database.ts"),
      "utf8",
    )

    expect(bootstrap).toContain('runPrisma(["migrate", "deploy"])')
    expect(bootstrap).not.toContain('runPrisma(["db", "push"])')
    expect(bootstrap).not.toContain('"resolve", "--applied"')
  })

  test("upload invariants migrationは再適用可能でCHECK・RLS・revokeを同一化する", () => {
    const sql = readFileSync(
      resolve(
        process.cwd(),
        "prisma/migrations",
        uploadInvariantMigration,
        "migration.sql",
      ),
      "utf8",
    )

    expect(sql).toContain("BEGIN;")
    expect(sql).toContain(
      'DROP CONSTRAINT IF EXISTS "upload_rate_limits_scope_check"',
    )
    expect(sql).toContain(
      'CHECK ("scope" IN (\'actor\', \'ip\'))',
    )
    expect(sql).toContain(
      'DROP CONSTRAINT IF EXISTS "upload_rate_limits_attemptCount_check"',
    )
    expect(sql).toContain('CHECK ("attemptCount" >= 0)')
    expect(sql).toContain(
      'ALTER TABLE public."upload_rate_limits" ENABLE ROW LEVEL SECURITY',
    )
    expect(sql).toContain(
      'REVOKE ALL PRIVILEGES ON TABLE public."upload_rate_limits" FROM PUBLIC',
    )
    expect(sql).toContain("FROM anon")
    expect(sql).toContain("FROM authenticated")
    expect(sql).toContain("COMMIT;")
  })
})
