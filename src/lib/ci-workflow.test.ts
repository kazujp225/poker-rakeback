import { execFileSync, spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, test } from "vitest"
import { parse } from "yaml"

const projectRoot = process.cwd()
const packageJson = JSON.parse(
  readFileSync(path.join(projectRoot, "package.json"), "utf8"),
) as {
  engines: Record<string, string>
  scripts: Record<string, string>
  devDependencies: Record<string, string>
}
const workflowPath = path.join(projectRoot, ".github/workflows/ci.yml")
const workflow = readFileSync(workflowPath, "utf8")
const eslintConfig = readFileSync(
  path.join(projectRoot, "eslint.config.mjs"),
  "utf8",
)

describe("pull request CI contract", () => {
  test("uses direct ESLint CLI for the three W-05 shop pages", () => {
    expect(packageJson.scripts.lint).toBe("npm run lint:hooks")
    expect(packageJson.scripts["lint:hooks"]).toContain("eslint --max-warnings=0")
    expect(packageJson.scripts["lint:hooks"]).toContain(
      "src/app/(shop)/shop/point-approvals/page.tsx",
    )
    expect(packageJson.scripts["lint:hooks"]).toContain(
      "src/app/(shop)/shop/players/page.tsx",
    )
    expect(packageJson.scripts["lint:hooks"]).toContain(
      "src/app/(shop)/shop/billing/page.tsx",
    )
    expect(packageJson.scripts.lint).not.toContain("next lint")

    expect(eslintConfig).toContain('"react-hooks/rules-of-hooks": "error"')
    expect(eslintConfig).toContain('"react-hooks/exhaustive-deps": "error"')
  })

  test("pins a Node 22 compatible ESLint toolchain", () => {
    expect(packageJson.engines.node).toBe(">=22.13 <23")
    expect(packageJson.devDependencies.eslint).toBe("10.9.1")
    expect(packageJson.devDependencies["@typescript-eslint/parser"]).toBe("8.68.0")
    expect(packageJson.devDependencies["eslint-plugin-react-hooks"]).toBe("7.1.1")
    expect(packageJson.devDependencies.yaml).toBe("2.9.0")
  })

  test("workflow is valid YAML and runs the complete quality gate", () => {
    const parsed = parse(workflow) as {
      on: Record<string, unknown>
      jobs: Record<string, unknown>
    }

    expect(parsed.on).toHaveProperty("pull_request")
    expect(parsed.on).toHaveProperty("workflow_dispatch")
    // 費用を抑えるため、main への push では走らせない（push 前に手元で検査する）。
    expect(parsed.on).not.toHaveProperty("push")
    expect(Object.keys(parsed.jobs).sort()).toEqual(["quality", "schema"])
    expect(workflow).toContain("pull_request:")
    expect(workflow).toContain("permissions:\n  contents: read")
    expect(workflow).toContain("runs-on: ubuntu-24.04")
    expect(workflow).toContain("node-version: 22.17.0")
    expect(workflow).toContain("run: npm ci")
    expect(
      workflow.match(
        /run: git diff --exit-code -- package-lock\.json next-env\.d\.ts tsconfig\.json/g,
      ),
    ).toHaveLength(2)
    expect(workflow).toContain("run: npm run lint:hooks")
    expect(workflow).toContain("run: npm run typecheck")
    expect(workflow).toContain("run: npm run typecheck:qa")
    expect(workflow).toContain("run: npm test")
    expect(workflow).toContain("run: npm run build")
    expect(workflow).toContain("AUTH_URL: https://ci.example.invalid")
    expect(workflow).toMatch(/AUTH_SECRET: [A-Za-z0-9_-]{32,}/)
    expect(workflow).toContain("git grep -lI -E")
    expect(workflow).not.toContain("git grep -nI -E")
    expect(workflow.indexOf("git grep -lI -E")).toBeLessThan(
      workflow.indexOf("run: npm ci"),
    )
    expect(workflow).toContain("ASIA[0-9A-Z]{16}")
    expect(workflow).toContain("github_pat_[A-Za-z0-9_]{20,}")
    expect(workflow).toContain("pooler[.]supabase[.]com")
    expect(workflow.match(/persist-credentials: false/g)).toHaveLength(2)
    expect(
      workflow.match(
        /uses: actions\/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4/g,
      ),
    ).toHaveLength(2)
    expect(
      workflow.match(
        /uses: actions\/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4/g,
      ),
    ).toHaveLength(2)
  })

  test("PostgreSQL 16 job deploys strict migrations and checks schema drift", () => {
    expect(packageJson.scripts["db:schema:check"]).toBe(
      "prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code",
    )
    expect(workflow).toContain(
      "postgres:\n        image: postgres:16-alpine@sha256:cf78e76683b9ca8c5733cbbdce6c9262b45b6767934dd0a95e671f9a0fc20685",
    )
    expect(workflow).toContain("POSTGRES_DB: poker_rakeback_ci")
    expect(workflow).toContain("run: npm run db:migrate:deploy")
    expect(workflow).toContain("run: npm run db:schema:check")
    expect(workflow).toContain("poker_rakeback_i07_test_ci")
    expect(workflow).toContain("poker_rakeback_i08_test_ci")
    expect(workflow).toContain(
      "npm test -- --no-file-parallelism src/lib/auth/password-attempt.postgres.test.ts src/lib/actions/sessions.append-only-ledger.postgres.test.ts",
    )
    expect(workflow).toContain("src/lib/actions/sessions.approval-scope.postgres.test.ts")
    expect(workflow).toContain("src/lib/actions/country-archival.postgres.test.ts")
    expect(workflow).toContain("run: npm run test:qa-data-safety")
    expect(workflow).toContain(
      "DATABASE_URL: postgresql://postgres:postgres@localhost:5432/poker_rakeback_ci?schema=public",
    )
    expect(workflow).toContain(
      "DIRECT_DATABASE_URL: postgresql://postgres:postgres@localhost:5432/poker_rakeback_ci?schema=public",
    )
  })

  test("runs M-03 smoke journeys against the isolated test database", () => {
    expect(workflow).toContain("POSTGRES_DB: poker_rakeback_test")
    expect(workflow).toContain("5433:5432")
    expect(workflow).toContain("npm run e2e:smoke")
    expect(workflow).not.toContain("run: npm run e2e -- --grep @smoke")
    expect(workflow).toContain('E2E_DATABASE_READY: "1"')
    expect(workflow).not.toContain("PW_SKIP_SERVER")
  })

  test("gives the schema job headroom beyond its usual 33-35 minute run", () => {
    // 35分の上限では成功する回でも途中で打ち切られ、main の CI が cancelled になっていた。
    const parsed = parse(workflow) as {
      jobs: { schema: { "timeout-minutes": number } }
    }
    expect(parsed.jobs.schema["timeout-minutes"]).toBeGreaterThanOrEqual(50)
  })

  test.each(["", "1", "2", "3", "4"])("runs every smoke shard and retains failure from shard %s", (failedShard) => {
    const parsed = parse(workflow) as {
      jobs: { schema: { steps: { name: string; run?: string }[] } }
    }
    const smoke = parsed.jobs.schema.steps.find(step => step.name === "Run isolated E2E smoke journeys")
    expect(smoke?.run).toBeTruthy()
    // Execute the actual workflow shell, replacing npm with a harmless recorder.
    // A successful later shard must never hide an earlier shard's failure.
    const result = spawnSync("bash", ["-e", "-o", "pipefail", "-c", `
      npm() {
        printf '%s:%s\\n' "$E2E_SHARD_ID" "$*"
        [[ "$E2E_SHARD_ID" != "$POKER_FAIL_SHARD" ]]
      }
      ${smoke!.run}
    `], {
      env: { PATH: process.env.PATH, NODE_ENV: "test", POKER_FAIL_SHARD: failedShard },
      encoding: "utf8",
      timeout: 5_000,
    })
    expect(result.error).toBeUndefined()
    expect(result.status).toBe(failedShard ? 1 : 0)
    expect(result.stdout.trim().split("\n")).toEqual([
      "1:run e2e:smoke -- --project=chromium --shard=1/4",
      "2:run e2e:smoke -- --project=chromium --shard=2/4",
      "3:run e2e:smoke -- --project=chromium --shard=3/4",
      "4:run e2e:smoke -- --project=chromium --shard=4/4",
    ])
  })

  test("source files do not contain a production Supabase pooler URL", () => {
    const sourceFiles = execFileSync(
      "git",
      ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
      { cwd: projectRoot, encoding: "utf8" },
    )
      .split("\0")
      .filter((file) => /\.(?:js|json|mjs|ts|tsx|ya?ml)$/.test(file))
    const productionPoolerUrl =
      /postgres(?:ql)?:\/\/[^\s"']*pooler\.supabase\.com/i
    const syntheticPoolerHost = [
      "aws-1-ap-northeast-1.",
      "pooler.supabase.com",
    ].join("")
    const offenders = sourceFiles.filter((file) =>
      productionPoolerUrl.test(readFileSync(path.join(projectRoot, file), "utf8")),
    )

    expect(
      productionPoolerUrl.test(
        `postgresql://fixture:fixture@${syntheticPoolerHost}:6543/postgres`,
      ),
    ).toBe(true)
    expect(
      productionPoolerUrl.test(
        "postgresql://postgres:postgres@localhost:5432/poker_rakeback_ci",
      ),
    ).toBe(false)
    expect(
      productionPoolerUrl.test(
        "postgresql://user:password@db.project-ref.supabase.co:5432/postgres",
      ),
    ).toBe(false)
    expect(offenders).toEqual([])
  })
})
