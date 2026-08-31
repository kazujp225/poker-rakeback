import { expect, test } from "@playwright/test"
import { spawnSync } from "node:child_process"
import { access, mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { Client } from "pg"

import {
  QA_ENTITY_NAMES,
  QaSafetyError,
  assertNotProduction,
  assertManifestMatchesEnvironment,
  buildQaManifest,
  computeDatabaseFingerprint,
  ensureManifestDestination,
  formatConnectionSummary,
  loadQaManifest,
  parseDatabaseIdentity,
  validateManifestPath,
  validateQaEnvironment,
  validateQaIdentityEnvironment,
  type QaEntityName,
  type QaManifest,
} from "../scripts/qa-db-guard"
import { seedQaData } from "../scripts/seed-qa-data"
import { cleanupQaData, parseCleanupMode, runCleanupCli } from "../scripts/cleanup-qa-data"
import {
  E2E_DATABASE_URL,
  E2E_QA_RUN_ID,
  createIsolatedE2eEnvironment,
} from "../scripts/e2e-test-environment"

const RUN_ID = "run12345"
const DATABASE_URL = "postgresql://qa_user:super-secret@db.example.test/qa_database?sslmode=require"
const FINGERPRINT = computeDatabaseFingerprint(DATABASE_URL)

type Row = Record<string, unknown> & { id?: string; staffId?: string; email?: string }
type Store = Record<QaEntityName, Map<string, Row>>

function emptyStore(): Store {
  return Object.fromEntries(QA_ENTITY_NAMES.map((name) => [name, new Map()])) as Store
}

function cloneStore(store: Store): Store {
  return Object.fromEntries(
    QA_ENTITY_NAMES.map((name) => [name, new Map([...store[name]].map(([id, row]) => [id, { ...row }]))]),
  ) as Store
}

function keyFor(entity: QaEntityName, row: Row): string {
  return String(entity === "paymentCodeRateLimit" ? row.staffId : row.id)
}

function matchesField(value: unknown, condition: unknown): boolean {
  if (!condition || typeof condition !== "object" || Array.isArray(condition)) return value === condition
  const filters = condition as Record<string, unknown>
  return Object.entries(filters).every(([operator, operand]) => {
    if (operator === "in") return Array.isArray(operand) && operand.includes(value)
    if (operator === "startsWith") return typeof value === "string" && value.startsWith(String(operand))
    if (operator === "endsWith") return typeof value === "string" && value.endsWith(String(operand))
    throw new Error(`unsupported fake Prisma operator: ${operator}`)
  })
}

function matchesWhere(row: Row, where: Record<string, unknown> | undefined): boolean {
  if (!where) return true
  if (Array.isArray(where.AND) && !where.AND.every((part) => matchesWhere(row, part as Record<string, unknown>))) {
    return false
  }
  if (Array.isArray(where.OR) && !where.OR.some((part) => matchesWhere(row, part as Record<string, unknown>))) {
    return false
  }
  return Object.entries(where).every(([field, condition]) => {
    if (field === "AND" || field === "OR") return true
    return matchesField(row[field], condition)
  })
}

class FakeQaDatabase {
  store: Store
  queryCount = 0
  writeCount = 0
  transactionCount = 0
  throwOnTransactionWrite: number | undefined
  afterTransactionCommit: (() => Promise<void>) | undefined
  beforeTransaction: ((store: Store) => Promise<void>) | undefined
  deleteCountMismatchEntity: QaEntityName | undefined

  constructor(store = emptyStore()) {
    this.store = store
  }

  private delegate(entity: QaEntityName, target: Store, transactional: boolean) {
    return {
      findMany: async (args: { where?: Record<string, unknown> } = {}) => {
        this.queryCount += 1
        return [...target[entity].values()].filter((row) => matchesWhere(row, args.where))
      },
      create: async ({ data }: { data: Row }) => {
        if (!transactional) throw new Error("write outside transaction")
        this.writeCount += 1
        if (this.throwOnTransactionWrite === this.writeCount) throw new Error("injected transaction failure")
        target[entity].set(keyFor(entity, data), { ...data })
        return data
      },
      deleteMany: async ({ where }: { where?: Record<string, unknown> } = {}) => {
        if (!transactional) throw new Error("write outside transaction")
        this.writeCount += 1
        let count = 0
        for (const [id, row] of target[entity]) {
          if (matchesWhere(row, where) && target[entity].delete(id)) count += 1
        }
        return { count: entity === this.deleteCountMismatchEntity ? Math.max(0, count - 1) : count }
      },
    }
  }

  asClient(target = this.store, transactional = false): Record<string, unknown> {
    const client = Object.fromEntries(QA_ENTITY_NAMES.map((entity) => [entity, this.delegate(entity, target, transactional)]))
    return {
      ...client,
      country: {
        findUnique: async ({ where }: { where: { code: string } }) => {
          this.queryCount += 1
          return where.code === "PH" ? { id: "country-ph", code: "PH" } : null
        },
      },
      pokerRoom: {
        findUnique: async ({ where }: { where: { id: string } }) => {
          this.queryCount += 1
          return where.id === "room-qa" ? { id: "room-qa", countryId: "country-ph", status: "active" } : null
        },
      },
      rateOption: {
        findFirst: async () => {
          this.queryCount += 1
          return { id: "rate-qa", label: "1/2 NL", amountMinor: 200, currencyCode: "PHP" }
        },
      },
      pokerTable: {
        findMany: async () => {
          this.queryCount += 1
          return [
            { id: "table-a", roomId: "room-qa", status: "active", sortOrder: 1 },
            { id: "table-b", roomId: "room-qa", status: "active", sortOrder: 2 },
          ]
        },
      },
      $transaction: async (callback: (tx: unknown) => Promise<unknown>) => {
        this.transactionCount += 1
        const beforeTransaction = this.beforeTransaction
        this.beforeTransaction = undefined
        await beforeTransaction?.(this.store)
        const pending = cloneStore(this.store)
        const result = await callback(this.asClient(pending, true))
        this.store = pending
        const afterCommit = this.afterTransactionCommit
        this.afterTransactionCommit = undefined
        await afterCommit?.()
        return result
      },
      $disconnect: async () => undefined,
    }
  }
}

async function fixture(): Promise<{
  env: NodeJS.ProcessEnv
  manifestPath: string
  repoRoot: string
  manifest: QaManifest
}> {
  const outside = await mkdtemp(path.join(os.tmpdir(), "qa-safety-"))
  const repoRoot = path.join(outside, "repo")
  const manifestPath = path.join(outside, "manifest.json")
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "test",
    DATABASE_URL,
    QA_RUN_ID: RUN_ID,
    QA_DB_FINGERPRINT: FINGERPRINT,
    QA_MANIFEST_PATH: manifestPath,
    QA_ROOM_ID: "room-qa",
    QA_SEED_PASSWORD: "fixture-password-not-for-output",
  }
  return { env, manifestPath, repoRoot, manifest: buildQaManifest(RUN_ID, FINGERPRINT, new Date("2026-08-18T00:00:00.000Z")) }
}

async function fromNonGitWorkingDirectory<T>(operation: () => Promise<T>): Promise<T> {
  const previousWorkingDirectory = process.cwd()
  const nonGitDirectory = await mkdtemp(path.join(os.tmpdir(), "qa-safety-non-git-"))
  process.chdir(nonGitDirectory)
  try {
    return await operation()
  } finally {
    process.chdir(previousWorkingDirectory)
  }
}

function populateFromManifest(store: Store, manifest: QaManifest, runId = manifest.runId): void {
  for (const entity of QA_ENTITY_NAMES) {
    for (const id of manifest.entities[entity]) {
      const row: Row = entity === "paymentCodeRateLimit" ? { staffId: id } : { id }
      if (entity === "player") row.email = `${id}@qa.poker-banana.test`
      if (entity === "admin") row.email = `qa-${runId}-admin@qa.poker-banana.test`
      if (entity === "shopStaff") row.email = `qa-${runId}-shop-staff@qa.poker-banana.test`
      store[entity].set(id, row)
    }
  }
}

test.describe("PRE-02/PRE-03 guard", () => {
  test("TC-PRE-02-B: missing DATABASE_URL fails before client creation", async () => {
    const { env, repoRoot } = await fixture()
    delete env.DATABASE_URL
    let clients = 0

    await expect(
      seedQaData({ env, repoRoot, createClient: () => { clients += 1; return {} as never }, hashPassword: async () => "hash" }),
    ).rejects.toThrow("DATABASE_URL")
    expect(clients).toBe(0)
  })

  test("TC-PRE-02-B: cleanup also rejects missing DATABASE_URL before client creation", async () => {
    const { env, repoRoot } = await fixture()
    delete env.DATABASE_URL
    let clients = 0

    await expect(
      cleanupQaData({ mode: "dry-run", env, repoRoot, createClient: () => { clients += 1; return {} as never } }),
    ).rejects.toThrow("DATABASE_URL")
    expect(clients).toBe(0)
  })

  test("TC-PRE-03-A/B: missing or invalid run IDs fail", async () => {
    const { env, repoRoot } = await fixture()
    for (const runId of [undefined, "short", "UPPERCASE1", "bad_run_id"]) {
      const candidate = { ...env, QA_RUN_ID: runId }
      expect(() => validateQaEnvironment(candidate, repoRoot, { requireRoomId: true })).toThrow("QA_RUN_ID")
    }
  })

  test("TC-PRE-03-C: fingerprint mismatch performs zero queries and writes", async () => {
    const { env, repoRoot } = await fixture()
    const fake = new FakeQaDatabase()
    env.QA_DB_FINGERPRINT = "0".repeat(64)

    await expect(
      seedQaData({ env, repoRoot, createClient: () => fake.asClient() as never, hashPassword: async () => "hash" }),
    ).rejects.toThrow("fingerprint")
    expect(fake.queryCount).toBe(0)
    expect(fake.writeCount).toBe(0)
  })

  test("fingerprints default and explicit PostgreSQL ports equally", () => {
    expect(computeDatabaseFingerprint("postgresql://a:b@db.example/qa")).toBe(
      computeDatabaseFingerprint("postgresql://other:credentials@db.example:5432/qa?sslmode=require"),
    )
  })

  test("connection summaries redact credentials and query strings", () => {
    const summary = formatConnectionSummary(DATABASE_URL)
    expect(summary).toContain("db.example.test")
    expect(summary).toContain("5432")
    expect(summary).toContain("qa_database")
    expect(summary).toContain(FINGERPRINT)
    expect(summary).not.toContain("qa_user")
    expect(summary).not.toContain("super-secret")
    expect(summary).not.toContain("sslmode")
  })

  test("manifest paths must be absolute and outside the worktree", async () => {
    const outside = await mkdtemp(path.join(os.tmpdir(), "qa-manifest-path-"))
    const repoRoot = path.join(outside, "repo")
    expect(() => validateManifestPath("relative.json", repoRoot)).toThrow("absolute")
    expect(() => validateManifestPath(path.join(repoRoot, "manifest.json"), repoRoot)).toThrow("outside")
    expect(validateManifestPath(path.join(outside, "manifest.json"), repoRoot)).toBe(path.join(outside, "manifest.json"))
  })

  test("default root resolution rejects a manifest inside the worktree when invoked from a subdirectory", async () => {
    const { env } = await fixture()
    const worktreeRoot = process.cwd()
    env.QA_MANIFEST_PATH = path.join(worktreeRoot, ".qa-manifest-forbidden-test.json")
    let clients = 0

    process.chdir(path.join(worktreeRoot, "scripts"))
    try {
      await expect(
        seedQaData({
          env,
          createClient: () => {
            clients += 1
            throw new Error("client creation must not be reached")
          },
          hashPassword: async () => "hash",
        }),
      ).rejects.toThrow("outside")
    } finally {
      process.chdir(worktreeRoot)
    }
    expect(clients).toBe(0)
  })

  test("manifest destinations reject directories and missing parent directories", async () => {
    const outside = await mkdtemp(path.join(os.tmpdir(), "qa-manifest-destination-"))
    const directoryTarget = path.join(outside, "manifest-directory")
    await mkdir(directoryTarget)

    await expect(ensureManifestDestination(directoryTarget, path.join(outside, "repo"))).rejects.toThrow("regular file")
    await expect(
      ensureManifestDestination(path.join(outside, "missing-parent", "manifest.json"), path.join(outside, "repo")),
    ).rejects.toThrow("already exist")
  })

  test("malformed and foreign manifests are rejected", async () => {
    const { env, manifestPath, repoRoot, manifest } = await fixture()
    await writeFile(manifestPath, "{not-json")
    await expect(loadQaManifest(manifestPath)).rejects.toThrow("manifest")

    await writeFile(manifestPath, JSON.stringify({ ...manifest, runId: "other1234" }))
    const foreign = await loadQaManifest(manifestPath)
    const validated = validateQaEnvironment(env, repoRoot, { requireRoomId: true })
    expect(() => assertManifestMatchesEnvironment(foreign, validated)).toThrow("manifest")
  })

  test("cleanup requires exactly one explicit mode", () => {
    expect(() => parseCleanupMode([])).toThrow("exactly one")
    expect(() => parseCleanupMode(["--dry-run", "--execute"])).toThrow("exactly one")
    expect(parseCleanupMode(["--verify"])).toBe("verify")
    expect(parseCleanupMode(["--assert-absent"])).toBe("assert-absent")
  })
})

test.describe("M-03 isolated E2E harness", () => {
  test("ignores ambient and production-looking connection settings", () => {
    const isolated = createIsolatedE2eEnvironment({
      PATH: process.env.PATH,
      DATABASE_URL: "postgresql://user:password@project.supabase.co/postgres",
      DIRECT_DATABASE_URL: "postgresql://user:password@remote.invalid/postgres",
      NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "must-not-survive",
      PGHOST: "project.supabase.co",
      PGHOSTADDR: "203.0.113.1",
      PGPORT: "6543",
    })

    expect(isolated.DATABASE_URL).toBe(E2E_DATABASE_URL)
    expect(isolated.DIRECT_DATABASE_URL).toBe(E2E_DATABASE_URL)
    expect(isolated.QA_RUN_ID).toBe(E2E_QA_RUN_ID)
    expect(isolated.NEXT_PUBLIC_SUPABASE_URL).toBe("")
    expect(isolated.SUPABASE_SERVICE_ROLE_KEY).toBe("")
    expect(isolated.NODE_ENV).toBe("development")
    expect(isolated.ALLOW_DEMO_AUTH).toBe("true")
    expect(isolated.PGHOST).toBeUndefined()
    expect(isolated.PGHOSTADDR).toBeUndefined()
    expect(isolated.PGPORT).toBeUndefined()
    expect(JSON.stringify(isolated)).not.toContain("supabase.co")
    expect(JSON.stringify(isolated)).not.toContain("must-not-survive")

    const ciReady = createIsolatedE2eEnvironment({ E2E_DATABASE_READY: "1" })
    expect(ciReady.E2E_DATABASE_READY).toBe("1")
    expect(createIsolatedE2eEnvironment({ E2E_DATABASE_READY: "true" }).E2E_DATABASE_READY).toBeUndefined()
  })

  test("pins Playwright and Docker to the loopback test database without server reuse", async () => {
    const [playwrightConfig, qaSafetyConfig, qaTypecheckConfig, compose, packageJson, serverScript, shardRunner] = await Promise.all([
      readFile(path.join(process.cwd(), "playwright.config.ts"), "utf8"),
      readFile(path.join(process.cwd(), "playwright.qa-safety.config.ts"), "utf8"),
      readFile(path.join(process.cwd(), "tsconfig.qa-scripts.json"), "utf8"),
      readFile(path.join(process.cwd(), "docker-compose.yml"), "utf8"),
      readFile(path.join(process.cwd(), "package.json"), "utf8"),
      readFile(path.join(process.cwd(), "scripts/start-e2e-server.ts"), "utf8"),
      readFile(path.join(process.cwd(), "scripts/run-e2e-shards.ts"), "utf8"),
    ])

    expect(playwrightConfig).toContain("npm run e2e:server")
    expect(playwrightConfig).toMatch(/reuseExistingServer:\s*false/)
    expect(playwrightConfig).toContain("E2E_DATABASE_URL")
    expect(playwrightConfig).not.toContain("PW_SKIP_SERVER")
    expect(compose).toContain("127.0.0.1:5433:5432")
    expect(compose).toContain("POSTGRES_DB: poker_rakeback")
    expect(compose).toContain("pgdata:/var/lib/postgresql/data")
    expect(serverScript).toContain('CREATE DATABASE "poker_rakeback_test" OWNER poker')
    expect(serverScript).toContain('["compose", "up", "-d", "--wait", "db"]')
    expect(serverScript).toContain('if (environment.E2E_DATABASE_READY === "1") return')
    expect(serverScript).toContain("verifyTestDatabaseIdentity")
    expect(serverScript).toContain("current_database()")
    expect(serverScript).toContain("current_user")
    expect(serverScript).toContain("database.datallowconn")
    expect(serverScript).toContain("resetTestDatabaseSchema")
    expect(serverScript).toContain("DROP SCHEMA public CASCADE")
    expect(serverScript).toContain("rm(E2E_QA_MANIFEST_PATH, { force: true })")
    expect(serverScript.indexOf("await verifyTestDatabaseIdentity()"))
      .toBeLessThan(serverScript.indexOf("await resetTestDatabaseSchema()"))
    const resetSection = serverScript.slice(
      serverScript.indexOf("async function resetTestDatabaseSchema"),
      serverScript.indexOf("function ensureLocalDockerDatabase"),
    )
    expect(resetSection).toContain("await assertConnectedTestDatabaseIdentity(client)")
    expect(resetSection.indexOf("await assertConnectedTestDatabaseIdentity(client)"))
      .toBeLessThan(resetSection.indexOf('await client.query("DROP SCHEMA public CASCADE")'))
    expect(serverScript).toContain('["prisma/seed.ts"]')
    expect(serverScript).toContain('"--disable-source-maps"')
    expect(serverScript.indexOf('["prisma/seed.ts"]'))
      .toBeLessThan(serverScript.indexOf("await seedQaData("))
    expect(packageJson).toContain('"e2e": "tsx scripts/run-e2e-shards.ts"')
    expect(packageJson).toContain('"e2e:smoke": "playwright test --grep @smoke"')
    expect(packageJson).toContain('\"e2e:server\": \"tsx scripts/start-e2e-server.ts\"')
    expect(packageJson).toContain("--config=playwright.qa-safety.config.ts")
    expect(qaSafetyConfig).toContain("webServer: undefined")
    expect(qaTypecheckConfig).toContain('"scripts/run-e2e-shards.ts"')
    expect(playwrightConfig).toContain("if (SHARD_ID && !/^(?:[1-9]|1[0-2])$/.test(SHARD_ID))")
    expect(shardRunner).toContain("const SHARD_TOTAL = 12")
    expect(shardRunner).toContain("process.argv.slice(2)")
    expect(shardRunner).toContain("for (let shardId = 1; shardId <= SHARD_TOTAL; shardId += 1)")
    expect(shardRunner).toContain("spawnSync(")
    expect(shardRunner).toContain('`--shard=${shardId}/${SHARD_TOTAL}`')
    expect(shardRunner).toContain('`--output=${path.join(shardOutputRoot, "test-results")}`')
    expect(shardRunner.indexOf("...forwardedArgs"))
      .toBeLessThan(shardRunner.indexOf('`--shard=${shardId}/${SHARD_TOTAL}`'))
    expect(shardRunner).toContain("E2E_SHARD_ID: String(shardId)")
    expect(shardRunner).toContain('PLAYWRIGHT_HTML_OUTPUT_DIR: path.join(shardOutputRoot, "playwright-report")')
    expect(shardRunner).toContain("if (result.status !== 0 && exitCode === 0)")
    expect(shardRunner).toContain("process.exitCode = exitCode")
    expect(shardRunner).not.toContain("break")
  })

  test("keeps the three smoke journeys semantic and verifies persisted state", async () => {
    const journeyPaths = [
      "tests/journey-a-player.spec.ts",
      "tests/journey-b-shop.spec.ts",
      "tests/journey-c-admin.spec.ts",
    ]
    const journeys = await Promise.all(
      journeyPaths.map((relativePath) => readFile(path.join(process.cwd(), relativePath), "utf8")),
    )

    for (const journey of journeys) {
      expect(journey).toContain("@smoke")
      expect(journey).toContain("getByRole")
      expect(journey).toContain("queryE2eDatabase")
      expect(journey).not.toContain("getByText(")
      expect(journey).not.toContain("hasText:")
      expect(journey).not.toContain('locator(\"text=')
    }
  })

  test("runs smoke in the schema job using only the isolated database", async () => {
    const workflow = await readFile(path.join(process.cwd(), ".github/workflows/ci.yml"), "utf8")
    expect(workflow).toContain("poker_rakeback_test")
    expect(workflow).toContain("5433:5432")
    expect(workflow).toContain("npm run e2e:smoke")
    expect(workflow).not.toContain("npm run e2e -- --grep @smoke")
  })
})

test.describe("I-06 production database deny guard", () => {
  const supabasePoolerHost = [
    "aws-1-ap-northeast-1.",
    "pooler.supabase.com",
  ].join("")
  const supabaseUrl = `postgresql://sensitive-user:sensitive-password@${supabasePoolerHost}:6543/postgres?sslmode=require&token=sensitive-query`
  const writerDatabaseUrl =
    "postgresql://writer-user:writer-password@writer-guard.invalid:5432/writer?writer-secret=query"
  const writerDatabaseFingerprint = computeDatabaseFingerprint(writerDatabaseUrl)
  const writerScripts = [
    "prisma/seed.ts",
    "scripts/bootstrap-database.ts",
    "scripts/create-test-accounts.ts",
    "scripts/fix-ph-country-id.ts",
    "scripts/import-missing-countries.ts",
    "scripts/import-mock-promos.ts",
    "scripts/seed-exchange-menus.ts",
  ] as const

  function runWriter(
    script: string,
    databaseUrl: string,
    productionFingerprints = "",
    endpointEnvironment: Partial<NodeJS.ProcessEnv> = {},
  ) {
    const environment: NodeJS.ProcessEnv = {
      ...process.env,
      DATABASE_URL: databaseUrl,
      PRODUCTION_DB_FINGERPRINTS: productionFingerprints,
    }
    delete environment.PGHOST
    delete environment.PGHOSTADDR
    Object.assign(environment, endpointEnvironment)
    const result = spawnSync(path.join(process.cwd(), "node_modules", ".bin", "tsx"), [script], {
      cwd: process.cwd(),
      env: environment,
      encoding: "utf8",
      timeout: 10_000,
    })
    if (result.error) throw result.error
    return { status: result.status, output: `${result.stdout}${result.stderr}` }
  }

  function pgDriverIdentity(connectionString: string): { host: string; port: number; database: string } {
    return (new Client({ connectionString }) as unknown as {
      connectionParameters: { host: string; port: number; database: string }
    }).connectionParameters
  }

  function pgDriverIdentityWithEnvironment(
    connectionString: string,
    endpointEnvironment: Partial<Pick<NodeJS.ProcessEnv, "PGHOST" | "PGHOSTADDR" | "PGPORT">>,
  ): { host: string; port: number; database: string } {
    const keys = ["PGHOST", "PGHOSTADDR", "PGPORT"] as const
    const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
    for (const key of keys) delete process.env[key]
    Object.assign(process.env, endpointEnvironment)
    try {
      return pgDriverIdentity(connectionString)
    } finally {
      for (const key of keys) {
        const value = previous[key]
        if (value === undefined) delete process.env[key]
        else process.env[key] = value
      }
    }
  }

  test("I-06: missing hostname denial cannot allow Supabase database URLs or expose credentials", async () => {
    const { env } = await fixture()
    for (const databaseUrl of [supabaseUrl, "postgresql://user:password@project.supabase.co/postgres?secret=query"]) {
      const candidate = {
        ...env,
        DATABASE_URL: databaseUrl,
        QA_DB_FINGERPRINT: computeDatabaseFingerprint(databaseUrl),
      }

      let error: unknown
      try {
        validateQaIdentityEnvironment(candidate)
      } catch (caught) {
        error = caught
      }

      expect(error).toBeInstanceOf(QaSafetyError)
      expect((error as Error).message).toContain("production")
      expect((error as Error).message).not.toContain("sensitive-user")
      expect((error as Error).message).not.toContain("sensitive-password")
      expect((error as Error).message).not.toContain("sensitive-query")
    }
  })

  test("I-06: the driver's last-wins query host override is rejected", () => {
    const databaseUrl =
      "postgresql://query-user:query-password@benign.invalid:5432/driverdb?host=first.invalid&host=project.supabase.co&query-secret=1"
    const driver = pgDriverIdentity(databaseUrl)
    expect(driver.host).toBe("project.supabase.co")

    let error: unknown
    try {
      assertNotProduction(databaseUrl, "")
    } catch (caught) {
      error = caught
    }

    expect(error).toBeInstanceOf(QaSafetyError)
    expect(() => parseDatabaseIdentity(databaseUrl)).toThrow(QaSafetyError)
    expect((error as Error).message).not.toContain("query-user")
    expect((error as Error).message).not.toContain("query-password")
    expect((error as Error).message).not.toContain("query-secret")
  })

  test("I-06: percent-encoded authority hosts use the driver's decoded host before production denial", () => {
    const databaseUrl =
      "postgresql://encoded-user:encoded-password@project%2esupabase%2eco:5432/driverdb?encoded-secret=1"
    const driver = pgDriverIdentity(databaseUrl)
    expect(driver.host).toBe("project.supabase.co")

    let error: unknown
    try {
      assertNotProduction(databaseUrl, "")
    } catch (caught) {
      error = caught
    }

    expect(error).toBeInstanceOf(QaSafetyError)
    expect(parseDatabaseIdentity(databaseUrl).hostname).toBe(driver.host)
    expect((error as Error).message).not.toContain("encoded-user")
    expect((error as Error).message).not.toContain("encoded-password")
    expect((error as Error).message).not.toContain("encoded-secret")
  })

  test("I-06: the driver's last-wins query port override is rejected", () => {
    const databaseUrl =
      "postgresql://port-user:port-password@guard-port.invalid:1111/driverdb?port=2222&port=6543&port-secret=1"
    const driverFingerprint = "39123195946e677f390a4f88af7b0c410760e1064b8b0ce090af13146a1c3fa7"
    const driver = pgDriverIdentity(databaseUrl)
    expect(driver.port).toBe(6543)

    let error: unknown
    try {
      assertNotProduction(databaseUrl, driverFingerprint)
    } catch (caught) {
      error = caught
    }

    expect(error).toBeInstanceOf(QaSafetyError)
    expect(() => parseDatabaseIdentity(databaseUrl)).toThrow(QaSafetyError)
    expect((error as Error).message).not.toContain("port-user")
    expect((error as Error).message).not.toContain("port-password")
    expect((error as Error).message).not.toContain("port-secret")
  })

  for (const candidate of [
    { label: "host", query: "host=benign-query.invalid", secret: "benign-query.invalid" },
    { label: "port", query: "port=5432", secret: "5432" },
  ]) {
    test(`I-06: a benign query ${candidate.label} override is rejected without a denylist`, () => {
      const databaseUrl =
        `postgresql://override-user:override-password@authority.invalid:1111/driverdb?${candidate.query}`

      let error: unknown
      try {
        assertNotProduction(databaseUrl, "")
      } catch (caught) {
        error = caught
      }

      expect(error).toBeInstanceOf(QaSafetyError)
      expect((error as Error).message).not.toContain("override-user")
      expect((error as Error).message).not.toContain("override-password")
      expect((error as Error).message).not.toContain(candidate.secret)
    })
  }

  for (const candidate of [
    { label: "leading zero", value: "06543" },
    { label: "numeric suffix", value: "6543suffix" },
    { label: "percent-encoded space", value: "%206543" },
  ]) {
    test(`I-06: query port ${candidate.label} cannot bypass the driver's effective port`, () => {
      const databaseUrl =
        `postgresql://variant-user:variant-password@port-canonical.invalid:1111/driverdb?port=${candidate.value}&variant-secret=1`
      const driverFingerprint = "7696b51f0b933b068382947cd3ebed134ee93d1364aac894313cc45eb9b8ef16"
      const driver = pgDriverIdentity(databaseUrl)
      expect(driver.port).toBe(6543)

      let error: unknown
      try {
        assertNotProduction(databaseUrl, driverFingerprint)
      } catch (caught) {
        error = caught
      }

      expect(error).toBeInstanceOf(QaSafetyError)
      expect((error as Error).message).not.toContain("variant-user")
      expect((error as Error).message).not.toContain("variant-password")
      expect((error as Error).message).not.toContain("variant-secret")
      expect((error as Error).message).not.toContain(candidate.value)
    })
  }

  test("I-06: a query hostaddr is rejected as an ambiguous endpoint setting", () => {
    const databaseUrl =
      "postgresql://hostaddr-user:hostaddr-password@authority-host.invalid:5432/driverdb?hostaddr=query-target.invalid&application_name=hostaddr-secret"
    expect(pgDriverIdentity(databaseUrl).host).toBe("authority-host.invalid")

    let error: unknown
    try {
      assertNotProduction(databaseUrl, "")
    } catch (caught) {
      error = caught
    }

    expect(error).toBeInstanceOf(QaSafetyError)
    expect((error as Error).message).not.toContain("query-target.invalid")
    expect((error as Error).message).not.toContain("hostaddr-user")
    expect((error as Error).message).not.toContain("hostaddr-password")
    expect((error as Error).message).not.toContain("hostaddr-secret")
  })

  for (const candidate of [
    { name: "PGHOST", environment: { PGHOST: "ambient-host-target.invalid" } },
    { name: "PGHOSTADDR", environment: { PGHOSTADDR: "192.0.2.10" } },
  ] as const) {
    test(`I-06: ambient ${candidate.name} is rejected as an ambiguous endpoint setting`, () => {
      const databaseUrl =
        "postgresql://ambient-host-user:ambient-host-password@ambient-authority.invalid:5432/driverdb?application_name=ambient-host-secret"
      const databaseFingerprint = "bd8853dd960da88c0de8ba1f29fccf25d4ee1d8d2e7d546a05a47ac6607c9588"
      expect(pgDriverIdentityWithEnvironment(databaseUrl, candidate.environment).host).toBe(
        "ambient-authority.invalid",
      )

      let error: unknown
      try {
        validateQaIdentityEnvironment({
          NODE_ENV: "test",
          DATABASE_URL: databaseUrl,
          ...candidate.environment,
          QA_RUN_ID: RUN_ID,
          QA_DB_FINGERPRINT: databaseFingerprint,
        })
      } catch (caught) {
        error = caught
      }

      expect(error).toBeInstanceOf(QaSafetyError)
      expect((error as Error).message).not.toContain(Object.values(candidate.environment)[0])
      expect((error as Error).message).not.toContain("ambient-host-user")
      expect((error as Error).message).not.toContain("ambient-host-password")
      expect((error as Error).message).not.toContain("ambient-host-secret")
    })
  }

  test("I-06: ambient PGPORT cannot bypass a production fingerprint when the URL omits its port", () => {
    const databaseUrl =
      "postgresql://ambient-user:ambient-password@ambient-port.invalid/driverdb?application_name=ambient-secret"
    const defaultFingerprint = "d9f86e8a9c6407641d8a7907e01950b2c593a6ac4ba584b9c33b6562bffb713c"
    const productionFingerprint = "661f71b2a18f9d328b13407a031bb4c8f5145c7e2129c0c44d54c9566be52be6"
    expect(pgDriverIdentityWithEnvironment(databaseUrl, { PGPORT: "6543" }).port).toBe(6543)

    let error: unknown
    try {
      validateQaIdentityEnvironment({
        NODE_ENV: "test",
        DATABASE_URL: databaseUrl,
        PGPORT: "6543",
        QA_RUN_ID: RUN_ID,
        QA_DB_FINGERPRINT: defaultFingerprint,
        PRODUCTION_DB_FINGERPRINTS: productionFingerprint,
      })
    } catch (caught) {
      error = caught
    }

    expect(error).toBeInstanceOf(QaSafetyError)
    expect((error as Error).message).not.toContain("6543")
    expect((error as Error).message).not.toContain("ambient-user")
    expect((error as Error).message).not.toContain("ambient-password")
    expect((error as Error).message).not.toContain("ambient-secret")
  })

  test("I-06: an omitted URL port without PGPORT keeps the PostgreSQL default", () => {
    const databaseUrl = "postgresql://default-user:default-password@ambient-port.invalid/driverdb"
    const defaultFingerprint = "d9f86e8a9c6407641d8a7907e01950b2c593a6ac4ba584b9c33b6562bffb713c"
    expect(pgDriverIdentityWithEnvironment(databaseUrl, {}).port).toBe(5432)

    const validated = validateQaIdentityEnvironment({
      NODE_ENV: "test",
      DATABASE_URL: databaseUrl,
      QA_RUN_ID: RUN_ID,
      QA_DB_FINGERPRINT: defaultFingerprint,
    })
    expect(validated.database.port).toBe("5432")
    expect(validated.database.fingerprint).toBe(defaultFingerprint)
  })

  test("I-06: an explicit URL port takes precedence over ambient PGPORT", () => {
    const databaseUrl = "postgresql://explicit-user:explicit-password@ambient-port.invalid:5433/driverdb"
    const explicitFingerprint = "a4271f23fe5f0799ece958908b15f5a172ade49afbdff2de4b801495ec09a719"
    const ambientFingerprint = "661f71b2a18f9d328b13407a031bb4c8f5145c7e2129c0c44d54c9566be52be6"
    expect(pgDriverIdentityWithEnvironment(databaseUrl, { PGPORT: "6543" }).port).toBe(5433)

    const validated = validateQaIdentityEnvironment({
      NODE_ENV: "test",
      DATABASE_URL: databaseUrl,
      PGPORT: "6543",
      QA_RUN_ID: RUN_ID,
      QA_DB_FINGERPRINT: explicitFingerprint,
      PRODUCTION_DB_FINGERPRINTS: ambientFingerprint,
    })
    expect(validated.database.port).toBe("5433")
    expect(validated.database.fingerprint).toBe(explicitFingerprint)
  })

  test("I-06: a trailing-dot authority cannot bypass a canonical production fingerprint", () => {
    const databaseUrl =
      "postgresql://dot-user:dot-password@production-alias.invalid.:5432/driverdb?dot-secret=1"
    const canonicalFingerprint = "a44016ccbdf6fee5643f056235b6aeabc17d15ca246a05a7f7b39a5616ef172f"
    const driver = pgDriverIdentity(databaseUrl)
    expect(driver.host).toBe("production-alias.invalid.")

    let error: unknown
    try {
      assertNotProduction(databaseUrl, canonicalFingerprint)
    } catch (caught) {
      error = caught
    }

    expect(error).toBeInstanceOf(QaSafetyError)
    expect(parseDatabaseIdentity(databaseUrl).hostname).toBe("production-alias.invalid")
    expect(parseDatabaseIdentity(databaseUrl).fingerprint).toBe(canonicalFingerprint)
    expect((error as Error).message).not.toContain("dot-user")
    expect((error as Error).message).not.toContain("dot-password")
    expect((error as Error).message).not.toContain("dot-secret")
  })

  test("I-06: Unicode DNS dots cannot bypass the Supabase hostname denial", () => {
    const databaseUrl =
      "postgresql://unicode-user:unicode-password@project%E3%80%82supabase%E3%80%82co:5432/driverdb?unicode-secret=1"
    const driver = pgDriverIdentity(databaseUrl)
    expect(driver.host).toBe("project。supabase。co")

    let error: unknown
    try {
      assertNotProduction(databaseUrl, "")
    } catch (caught) {
      error = caught
    }

    expect(error).toBeInstanceOf(QaSafetyError)
    expect(parseDatabaseIdentity(databaseUrl).hostname).toBe("project.supabase.co")
    expect((error as Error).message).not.toContain("unicode-user")
    expect((error as Error).message).not.toContain("unicode-password")
    expect((error as Error).message).not.toContain("unicode-secret")
  })

  test("I-06: missing fingerprint denial cannot accept a listed generic production database", async () => {
    const { env } = await fixture()
    const databaseUrl = "postgresql://qa:password@generic.example.test/production"
    const fingerprint = computeDatabaseFingerprint(databaseUrl)

    expect(() =>
      validateQaIdentityEnvironment({
        ...env,
        DATABASE_URL: databaseUrl,
        QA_DB_FINGERPRINT: fingerprint,
        PRODUCTION_DB_FINGERPRINTS: ` ${"0".repeat(64)},\n${fingerprint} `,
      }),
    ).toThrow(QaSafetyError)
  })

  test("I-06: malformed non-empty production fingerprints fail closed", async () => {
    const { env } = await fixture()
    expect(() => validateQaIdentityEnvironment({ ...env, PRODUCTION_DB_FINGERPRINTS: "not-a-sha256" })).toThrow(
      QaSafetyError,
    )
  })

  test("I-06: a delimiter-only production fingerprint list fails closed", async () => {
    const { env } = await fixture()
    expect(() => validateQaIdentityEnvironment({ ...env, PRODUCTION_DB_FINGERPRINTS: ",," })).toThrow(QaSafetyError)
  })

  test("I-06: production denial precedes all QA metadata validation", () => {
    let error: unknown
    try {
      validateQaIdentityEnvironment({ NODE_ENV: "test", DATABASE_URL: supabaseUrl })
    } catch (caught) {
      error = caught
    }

    expect(error).toBeInstanceOf(QaSafetyError)
    expect((error as Error).message).toContain("production")
  })

  test("I-06: production QA seed denial creates no client and performs no database operation", async () => {
    const { env, repoRoot } = await fixture()
    const fake = new FakeQaDatabase()
    let clients = 0
    env.DATABASE_URL = supabaseUrl
    env.QA_DB_FINGERPRINT = computeDatabaseFingerprint(supabaseUrl)

    await expect(
      seedQaData({
        env,
        repoRoot,
        createClient: () => {
          clients += 1
          return fake.asClient() as never
        },
        hashPassword: async () => "hash",
      }),
    ).rejects.toThrow(QaSafetyError)
    expect(clients).toBe(0)
    expect(fake.queryCount).toBe(0)
    expect(fake.writeCount).toBe(0)
  })

  test("I-06: production QA cleanup denial creates no client and performs no database operation", async () => {
    const { env, repoRoot } = await fixture()
    const fake = new FakeQaDatabase()
    let clients = 0
    env.DATABASE_URL = supabaseUrl
    env.QA_DB_FINGERPRINT = computeDatabaseFingerprint(supabaseUrl)

    await expect(
      cleanupQaData({
        mode: "assert-absent",
        env,
        repoRoot,
        createClient: () => {
          clients += 1
          return fake.asClient() as never
        },
      }),
    ).rejects.toThrow(QaSafetyError)
    expect(clients).toBe(0)
    expect(fake.queryCount).toBe(0)
    expect(fake.writeCount).toBe(0)
  })

  test("I-06: QA seed rejects injected PGHOST before resolving the Git root", async () => {
    const { env } = await fixture()
    const fake = new FakeQaDatabase()
    let clients = 0
    env.DATABASE_URL =
      "postgresql://seed-host-user:seed-host-password@seed-authority.invalid:5432/seeddb?application_name=seed-query-secret"
    env.PGHOST = "seed-ambient-secret.invalid"

    const error = await fromNonGitWorkingDirectory(() =>
      seedQaData({
        env,
        createClient: () => {
          clients += 1
          return fake.asClient() as never
        },
        hashPassword: async () => "hash",
      }),
    ).then(
      () => undefined,
      (caught: unknown) => caught,
    )

    expect(error).toBeInstanceOf(QaSafetyError)
    expect((error as Error).message).toContain("ambient PostgreSQL host overrides")
    expect((error as Error).message).not.toContain("seed-host-user")
    expect((error as Error).message).not.toContain("seed-host-password")
    expect((error as Error).message).not.toContain("seed-query-secret")
    expect((error as Error).message).not.toContain("seed-ambient-secret")
    expect(clients).toBe(0)
    expect(fake.queryCount).toBe(0)
    expect(fake.writeCount).toBe(0)
  })

  test("I-06: QA cleanup rejects injected PGHOSTADDR before resolving the Git root", async () => {
    const { env } = await fixture()
    const fake = new FakeQaDatabase()
    let clients = 0
    env.DATABASE_URL =
      "postgresql://cleanup-host-user:cleanup-host-password@cleanup-authority.invalid:5432/cleanupdb?application_name=cleanup-query-secret"
    env.PGHOSTADDR = "192.0.2.30"

    const error = await fromNonGitWorkingDirectory(() =>
      cleanupQaData({
        mode: "dry-run",
        env,
        createClient: () => {
          clients += 1
          return fake.asClient() as never
        },
      }),
    ).then(
      () => undefined,
      (caught: unknown) => caught,
    )

    expect(error).toBeInstanceOf(QaSafetyError)
    expect((error as Error).message).toContain("ambient PostgreSQL host overrides")
    expect((error as Error).message).not.toContain("cleanup-host-user")
    expect((error as Error).message).not.toContain("cleanup-host-password")
    expect((error as Error).message).not.toContain("cleanup-query-secret")
    expect((error as Error).message).not.toContain("192.0.2.30")
    expect(clients).toBe(0)
    expect(fake.queryCount).toBe(0)
    expect(fake.writeCount).toBe(0)
  })

  test("I-06: the direct test-points writer is removed", async () => {
    await expect(access(path.join(process.cwd(), "scripts", "grant-test-points.ts"))).rejects.toMatchObject({
      code: "ENOENT",
    })
  })

  test("I-06: every non-QA writer exits unsuccessfully at its production guard", () => {
    for (const script of writerScripts) {
      const result = runWriter(script, writerDatabaseUrl, writerDatabaseFingerprint)
      expect.soft(result.status, `${script} must exit unsuccessfully`).not.toBe(0)
      expect.soft(result.output, `${script} must stop at the production guard`).toContain(
        "production database access is denied",
      )
      expect.soft(result.output, `${script} must not expose the username`).not.toContain("writer-user")
      expect.soft(result.output, `${script} must not expose the password`).not.toContain("writer-password")
      expect.soft(result.output, `${script} must not expose query text`).not.toContain("writer-secret")
    }
  })

  test("I-06: every non-QA writer rejects ambient endpoint settings before database access", () => {
    for (const script of writerScripts) {
      const result = runWriter(script, writerDatabaseUrl, "", { PGHOSTADDR: "192.0.2.20" })
      expect.soft(result.status, `${script} must exit unsuccessfully`).not.toBe(0)
      expect.soft(result.output, `${script} must stop at the ambient endpoint guard`).toContain(
        "ambient PostgreSQL host overrides are not allowed",
      )
      expect.soft(result.output, `${script} must not expose the username`).not.toContain("writer-user")
      expect.soft(result.output, `${script} must not expose the password`).not.toContain("writer-password")
      expect.soft(result.output, `${script} must not expose query text`).not.toContain("writer-secret")
      expect.soft(result.output, `${script} must not expose the ambient address`).not.toContain("192.0.2.20")
    }
  })

  test("I-06: the subprocess writer fixture cannot resolve to an external database host", () => {
    expect(new URL(writerDatabaseUrl).hostname.endsWith(".invalid")).toBe(true)
  })

  test("I-06: create-test-accounts guards the effective direct URL after port transformation", () => {
    const poolerUrl =
      "postgresql://review-user:review-password@guard-review.invalid:6543/review?review-secret=1"
    const directUrl = poolerUrl.replace(":6543/", ":5432/")
    const result = runWriter("scripts/create-test-accounts.ts", poolerUrl, computeDatabaseFingerprint(directUrl))

    expect(result.status).not.toBe(0)
    expect(result.output).toContain("production database access is denied")
    expect(result.output).not.toContain("review-user")
    expect(result.output).not.toContain("review-password")
    expect(result.output).not.toContain("review-secret")
  })

  test("I-06: create-test-accounts also guards the source URL before port transformation", () => {
    const poolerUrl =
      "postgresql://source-user:source-password@source-guard.invalid:6543/review?source-secret=1"
    const result = runWriter("scripts/create-test-accounts.ts", poolerUrl, computeDatabaseFingerprint(poolerUrl))

    expect(result.status).not.toBe(0)
    expect(result.output).toContain("production database access is denied")
    expect(result.output).not.toContain("source-user")
    expect(result.output).not.toContain("source-password")
    expect(result.output).not.toContain("source-secret")
  })
})

test.describe("PRE-02/PRE-03 seed", () => {
  test("seed CLI success output never contains the supplied password", async () => {
    const seedModule = await import("../scripts/seed-qa-data") as typeof import("../scripts/seed-qa-data") & {
      runSeedCli?: (options: Parameters<typeof seedQaData>[0], writeOutput: (line: string) => void) => Promise<void>
    }
    expect(typeof seedModule.runSeedCli).toBe("function")
    const { env, repoRoot } = await fixture()
    const fake = new FakeQaDatabase()
    const output: string[] = []

    await seedModule.runSeedCli!(
      { env, repoRoot, createClient: () => fake.asClient() as never, hashPassword: async () => "hash" },
      (line) => output.push(line),
    )

    expect(output.join("\n")).not.toContain(env.QA_SEED_PASSWORD)
    expect(output.join("\n").toLowerCase()).not.toContain("password")
  })

  test("TC-PRE-02-C: failed preflight performs zero writes", async () => {
    const { env, repoRoot } = await fixture()
    const fake = new FakeQaDatabase()
    const client = fake.asClient() as { pokerRoom: { findUnique: () => Promise<null> } }
    client.pokerRoom.findUnique = async () => { fake.queryCount += 1; return null }

    await expect(
      seedQaData({ env, repoRoot, createClient: () => client as never, hashPassword: async () => "hash" }),
    ).rejects.toThrow("room")
    expect(fake.writeCount).toBe(0)
    expect(fake.transactionCount).toBe(0)
  })

  test("TC-PRE-03-D: an injected transaction exception rolls back every recorded row", async () => {
    const { env, repoRoot, manifest } = await fixture()
    const fake = new FakeQaDatabase()
    fake.throwOnTransactionWrite = Object.values(manifest.counts).reduce((total, count) => total + count, 0)

    await expect(
      seedQaData({ env, repoRoot, createClient: () => fake.asClient() as never, hashPassword: async () => "hash" }),
    ).rejects.toThrow("transaction")
    expect(fake.transactionCount).toBe(1)
    expect(QA_ENTITY_NAMES.every((entity) => fake.store[entity].size === 0)).toBe(true)
  })

  test("seed creates two standard completed sessions and one ordered table-movement session", async () => {
    const { env, repoRoot, manifest } = await fixture()
    const fake = new FakeQaDatabase()

    await seedQaData({
      env,
      repoRoot,
      createClient: () => fake.asClient() as never,
      hashPassword: async () => "hash",
      now: new Date("2026-08-18T00:00:00.000Z"),
    })

    expect(manifest.entities.session).toEqual([
      `qa-${RUN_ID}-session-standard`,
      `qa-${RUN_ID}-session-standard-2`,
      `qa-${RUN_ID}-session-movement`,
    ])
    expect(manifest.entities.sessionEvent).toEqual([
      `qa-${RUN_ID}-event-standard-start`,
      `qa-${RUN_ID}-event-standard-end`,
      `qa-${RUN_ID}-event-standard-2-start`,
      `qa-${RUN_ID}-event-standard-2-end`,
      `qa-${RUN_ID}-event-movement-start`,
      `qa-${RUN_ID}-event-movement-transfer`,
      `qa-${RUN_ID}-event-movement-end`,
    ])

    const sessions = [...fake.store.session.values()]
    expect(sessions).toHaveLength(3)
    expect(sessions.every((session) => session.status === "completed")).toBe(true)
    expect(sessions.every((session) => session.playerId === `qa-${RUN_ID}-player-active`)).toBe(true)

    const standardSessionIds = manifest.entities.session.slice(0, 2)
    for (const sessionId of standardSessionIds) {
      const events = [...fake.store.sessionEvent.values()]
        .filter((event) => event.sessionId === sessionId)
        .sort((left, right) => String(left.occurredAt).localeCompare(String(right.occurredAt)))
      expect(events.map((event) => event.eventType)).toEqual(["start", "end"])
      expect(events.map((event) => event.tableId)).toEqual(["table-a", "table-a"])
    }

    const movementEvents = [...fake.store.sessionEvent.values()]
      .filter((event) => event.sessionId === manifest.entities.session[2])
      .sort((left, right) => String(left.occurredAt).localeCompare(String(right.occurredAt)))
    expect(movementEvents.map((event) => event.eventType)).toEqual(["start", "transfer", "end"])
    expect(movementEvents.map((event) => event.tableId)).toEqual(["table-a", "table-b", "table-b"])
    expect(fake.store.sessionEvent.size).toBe(7)
  })

  test("TC-PRE-03-E: an exact existing manifest/database pair is idempotent", async () => {
    const { env, manifestPath, repoRoot, manifest } = await fixture()
    await writeFile(manifestPath, JSON.stringify(manifest))
    const store = emptyStore()
    populateFromManifest(store, manifest)
    const fake = new FakeQaDatabase(store)

    const result = await seedQaData({
      env,
      repoRoot,
      createClient: () => fake.asClient() as never,
      hashPassword: async () => { throw new Error("bcrypt must not run for an idempotent rerun") },
    })

    expect(result.idempotent).toBe(true)
    expect(fake.writeCount).toBe(0)
    expect(fake.transactionCount).toBe(0)
  })

  test("a post-commit manifest failure triggers exact compensating cleanup", async () => {
    const { env, manifestPath, repoRoot } = await fixture()
    const fake = new FakeQaDatabase()
    fake.afterTransactionCommit = async () => mkdir(manifestPath)

    await expect(
      seedQaData({ env, repoRoot, createClient: () => fake.asClient() as never, hashPassword: async () => "hash" }),
    ).rejects.toThrow("compensating cleanup completed")
    expect(fake.transactionCount).toBe(2)
    expect(QA_ENTITY_NAMES.every((entity) => fake.store[entity].size === 0)).toBe(true)
  })
})

test.describe("PRE-04 cleanup", () => {
  test("assert-absent reads deterministic selectors without a manifest and performs zero writes", async () => {
    const { env, manifestPath, repoRoot } = await fixture()
    delete env.QA_MANIFEST_PATH
    const store = emptyStore()
    store.player.set("ordinary-player", { id: "ordinary-player", email: "player@example.com" })
    store.contentItem.set("ordinary-content", { id: "ordinary-content" })
    const otherManifest = buildQaManifest("other1234", FINGERPRINT)
    populateFromManifest(store, otherManifest)
    const fake = new FakeQaDatabase(store)
    const output: string[] = []

    const exitCode = await runCleanupCli(
      { mode: "assert-absent", env, repoRoot, createClient: () => fake.asClient() as never },
      (line) => output.push(line),
    )

    expect(exitCode).toBe(0)
    expect(fake.queryCount).toBe(QA_ENTITY_NAMES.length)
    expect(fake.writeCount).toBe(0)
    expect(fake.transactionCount).toBe(0)
    await expect(stat(manifestPath)).rejects.toMatchObject({ code: "ENOENT" })
    expect(output).toHaveLength(2)
    const evidence = JSON.parse(output[1])
    expect(evidence.mode).toBe("assert-absent")
    expect(evidence.counts).toEqual(Object.fromEntries(QA_ENTITY_NAMES.map((entity) => [entity, 0])))
    expect(output.join("\n")).not.toContain("qa_user")
    expect(output.join("\n")).not.toContain("super-secret")
  })

  test("assert-absent fails closed for every deterministic entity ID and QA email selector", async () => {
    const { env, repoRoot, manifest } = await fixture()
    delete env.QA_MANIFEST_PATH

    for (const entity of QA_ENTITY_NAMES) {
      const store = emptyStore()
      const id = manifest.entities[entity][0]
      store[entity].set(id, entity === "paymentCodeRateLimit" ? { staffId: id } : { id })
      const fake = new FakeQaDatabase(store)

      const result = await cleanupQaData({
        mode: "assert-absent",
        env,
        repoRoot,
        createClient: () => fake.asClient() as never,
      })

      expect(result.exitCode, entity).toBe(1)
      expect(result.counts[entity], entity).toBe(1)
      expect(fake.writeCount, entity).toBe(0)
      expect(fake.transactionCount, entity).toBe(0)
    }

    for (const entity of ["admin", "shopStaff", "player"] as const) {
      const store = emptyStore()
      const id = manifest.entities[entity][0]
      store[entity].set(`ordinary-${entity}`, {
        id: `ordinary-${entity}`,
        email: `${id}@qa.poker-banana.test`,
      })
      const fake = new FakeQaDatabase(store)

      const result = await cleanupQaData({
        mode: "assert-absent",
        env,
        repoRoot,
        createClient: () => fake.asClient() as never,
      })

      expect(result.exitCode, `${entity} email`).toBe(1)
      expect(result.counts[entity], `${entity} email`).toBe(1)
      expect(fake.writeCount, `${entity} email`).toBe(0)
    }
  })

  test("assert-absent validates database, run, and fingerprint before its first query", async () => {
    const { env, repoRoot } = await fixture()
    delete env.QA_MANIFEST_PATH
    const cases: Array<{ label: string; patch: Partial<NodeJS.ProcessEnv>; expected: string }> = [
      { label: "database", patch: { DATABASE_URL: undefined }, expected: "DATABASE_URL" },
      { label: "run", patch: { QA_RUN_ID: "short" }, expected: "QA_RUN_ID" },
      { label: "fingerprint", patch: { QA_DB_FINGERPRINT: undefined }, expected: "QA_DB_FINGERPRINT" },
      { label: "fingerprint mismatch", patch: { QA_DB_FINGERPRINT: "0".repeat(64) }, expected: "fingerprint" },
    ]

    for (const candidate of cases) {
      const fake = new FakeQaDatabase()
      await expect(
        cleanupQaData({
          mode: "assert-absent",
          env: { ...env, ...candidate.patch },
          repoRoot,
          createClient: () => fake.asClient() as never,
        }),
        candidate.label,
      ).rejects.toThrow(candidate.expected)
      expect(fake.queryCount, candidate.label).toBe(0)
      expect(fake.writeCount, candidate.label).toBe(0)
    }
  })

  test("normal dry-run remains externally manifest-bound", async () => {
    const { env, repoRoot } = await fixture()
    delete env.QA_MANIFEST_PATH
    const fake = new FakeQaDatabase()

    await expect(
      cleanupQaData({ mode: "dry-run", env, repoRoot, createClient: () => fake.asClient() as never }),
    ).rejects.toThrow("QA_MANIFEST_PATH")
    expect(fake.queryCount).toBe(0)
    expect(fake.writeCount).toBe(0)
  })

  test("TC-PRE-04-A/B: dry-run of seeded data succeeds and performs no writes", async () => {
    const { env, manifestPath, repoRoot } = await fixture()
    const fake = new FakeQaDatabase()

    await seedQaData({
      env,
      repoRoot,
      createClient: () => fake.asClient() as never,
      hashPassword: async () => "hash",
      now: new Date("2026-08-18T00:00:00.000Z"),
    })
    const writesAfterSeed = fake.writeCount
    const transactionsAfterSeed = fake.transactionCount

    const result = await cleanupQaData({ mode: "dry-run", env, repoRoot, createClient: () => fake.asClient() as never })
    expect(result.exitCode).toBe(0)
    expect(fake.writeCount).toBe(writesAfterSeed)
    expect(fake.transactionCount).toBe(transactionsAfterSeed)
    expect((await stat(manifestPath)).mode & 0o777).toBe(0o600)
  })

  test("dry-run CLI prints exact manifest ID sets and counts without secrets", async () => {
    const { env, repoRoot, manifest } = await fixture()
    const fake = new FakeQaDatabase()
    await seedQaData({
      env,
      repoRoot,
      createClient: () => fake.asClient() as never,
      hashPassword: async () => "hash",
      now: new Date("2026-08-18T00:00:00.000Z"),
    })
    const output: string[] = []

    const exitCode = await runCleanupCli(
      { mode: "dry-run", env, repoRoot, createClient: () => fake.asClient() as never },
      (line) => output.push(line),
    )

    expect(exitCode).toBe(0)
    expect(output).toHaveLength(2)
    const evidence = JSON.parse(output[1])
    expect(evidence.mode).toBe("dry-run")
    expect(evidence.counts).toEqual(manifest.counts)
    expect(evidence.entities).toEqual(manifest.entities)
    for (const entity of QA_ENTITY_NAMES) {
      expect(evidence.entities[entity]).toEqual(manifest.entities[entity])
      expect(evidence.counts[entity]).toBe(manifest.entities[entity].length)
    }
    expect(output.join("\n")).not.toContain("qa_user")
    expect(output.join("\n")).not.toContain("super-secret")
    expect(output.join("\n")).not.toContain(env.QA_SEED_PASSWORD)
  })

  test("TC-PRE-04-C: manifest/database mismatch refuses deletion", async () => {
    const { env, manifestPath, repoRoot, manifest } = await fixture()
    await writeFile(manifestPath, JSON.stringify(manifest))
    const store = emptyStore()
    populateFromManifest(store, manifest)
    store.player.delete(manifest.entities.player[0])
    const fake = new FakeQaDatabase(store)

    await expect(
      cleanupQaData({ mode: "execute", env, repoRoot, createClient: () => fake.asClient() as never }),
    ).rejects.toThrow("mismatch")
    expect(fake.writeCount).toBe(0)
    expect(fake.transactionCount).toBe(0)
  })

  test("execute re-verifies equality inside its transaction snapshot", async () => {
    const { env, manifestPath, repoRoot, manifest } = await fixture()
    await writeFile(manifestPath, JSON.stringify(manifest))
    const store = emptyStore()
    populateFromManifest(store, manifest)
    const fake = new FakeQaDatabase(store)
    fake.beforeTransaction = async (current) => {
      current.player.delete(manifest.entities.player[0])
    }

    await expect(
      cleanupQaData({ mode: "execute", env, repoRoot, createClient: () => fake.asClient() as never }),
    ).rejects.toThrow("mismatch")
    expect(fake.transactionCount).toBe(1)
    expect(fake.writeCount).toBe(0)
  })

  test("execute rolls back when any deleteMany count differs from the manifest", async () => {
    const { env, manifestPath, repoRoot, manifest } = await fixture()
    await writeFile(manifestPath, JSON.stringify(manifest))
    const store = emptyStore()
    populateFromManifest(store, manifest)
    const fake = new FakeQaDatabase(store)
    fake.deleteCountMismatchEntity = "sessionEvent"

    await expect(
      cleanupQaData({ mode: "execute", env, repoRoot, createClient: () => fake.asClient() as never }),
    ).rejects.toThrow("delete count mismatch")
    expect(fake.transactionCount).toBe(1)
    expect(QA_ENTITY_NAMES.every((entity) => fake.store[entity].size === manifest.counts[entity])).toBe(true)
  })

  test("Prisma OR collision rows are included and make dry-run fail closed", async () => {
    const { env, manifestPath, repoRoot, manifest } = await fixture()
    await writeFile(manifestPath, JSON.stringify(manifest))
    const store = emptyStore()
    populateFromManifest(store, manifest)
    store.player.set("ordinary-player", {
      id: "ordinary-player",
      email: `${manifest.entities.player[0]}@qa.poker-banana.test`,
    })
    const fake = new FakeQaDatabase(store)

    await expect(
      cleanupQaData({ mode: "dry-run", env, repoRoot, createClient: () => fake.asClient() as never }),
    ).rejects.toThrow("mismatch")
    expect(fake.writeCount).toBe(0)
  })

  test("TC-PRE-04-D/E: execute then verify removes this run only", async () => {
    const { env, manifestPath, repoRoot, manifest } = await fixture()
    await writeFile(manifestPath, JSON.stringify(manifest))
    const store = emptyStore()
    populateFromManifest(store, manifest)
    const otherId = "qa-other1234-player-fresh"
    store.player.set(otherId, { id: otherId, email: `${otherId}@qa.poker-banana.test` })
    const fake = new FakeQaDatabase(store)

    const executed = await cleanupQaData({ mode: "execute", env, repoRoot, createClient: () => fake.asClient() as never })
    const verified = await cleanupQaData({ mode: "verify", env, repoRoot, createClient: () => fake.asClient() as never })

    expect(executed.exitCode).toBe(0)
    expect(verified.exitCode).toBe(0)
    expect(QA_ENTITY_NAMES.every((entity) => [...fake.store[entity].keys()].every((id) => !id.startsWith(`qa-${RUN_ID}-`)))).toBe(true)
    expect(fake.store.player.has(otherId)).toBe(true)
  })

  test("manifest IDs and counts remain versioned and internally complete", async () => {
    const { manifestPath, manifest } = await fixture()
    await writeFile(manifestPath, JSON.stringify(manifest))
    const reloaded = await loadQaManifest(manifestPath)
    expect(reloaded.version).toBe(1)
    for (const entity of QA_ENTITY_NAMES) {
      expect(reloaded.counts[entity]).toBe(reloaded.entities[entity].length)
      expect(reloaded.entities[entity].every((id) => id.startsWith(`qa-${RUN_ID}-`))).toBe(true)
    }
    expect(JSON.parse(await readFile(manifestPath, "utf8"))).toEqual(reloaded)
  })
})
