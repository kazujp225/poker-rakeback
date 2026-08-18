import { expect, test } from "@playwright/test"
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"

import {
  QA_ENTITY_NAMES,
  assertManifestMatchesEnvironment,
  buildQaManifest,
  computeDatabaseFingerprint,
  ensureManifestDestination,
  formatConnectionSummary,
  loadQaManifest,
  validateManifestPath,
  validateQaEnvironment,
  type QaEntityName,
  type QaManifest,
} from "../scripts/qa-db-guard"
import { seedQaData } from "../scripts/seed-qa-data"
import { cleanupQaData, parseCleanupMode, runCleanupCli } from "../scripts/cleanup-qa-data"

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
