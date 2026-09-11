import { spawn, spawnSync, type ChildProcess } from "node:child_process"
import { access, readFile, rm } from "node:fs/promises"
import path from "node:path"

import { PrismaPg } from "@prisma/adapter-pg"
import { Client } from "pg"
import { PrismaClient } from "../src/generated/prisma/client"

import {
  E2E_DATABASE_URL,
  E2E_LOCAL_ADMIN_DATABASE_URL,
  E2E_PORT,
  E2E_QA_MANIFEST_PATH,
  E2E_QA_ROOM_ID,
  createIsolatedE2eEnvironment,
} from "./e2e-test-environment"
import {
  assertNotProduction,
  buildQaEntityIds,
  parseDatabaseIdentity,
  resolveGitWorktreeRoot,
} from "./qa-db-guard"
import { seedQaData } from "./seed-qa-data"

const DOTENV_FILES = [
  ".env",
  ".env.local",
  ".env.development",
  ".env.development.local",
] as const

let preparationStage = "startup"

async function dotenvVariableNames(repositoryRoot: string): Promise<string[]> {
  const names = new Set<string>()
  for (const relativePath of DOTENV_FILES) {
    const filePath = path.join(repositoryRoot, relativePath)
    try {
      await access(filePath)
    } catch {
      continue
    }
    const contents = await readFile(filePath, "utf8")
    for (const line of contents.split(/\r?\n/)) {
      const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/)
      if (match) names.add(match[1])
    }
  }
  return [...names]
}

function assertExactTestDatabase(): void {
  assertNotProduction(E2E_DATABASE_URL, "")
  const identity = parseDatabaseIdentity(E2E_DATABASE_URL)
  if (
    identity.hostname !== "127.0.0.1" ||
    identity.port !== "5433" ||
    identity.databaseName !== "poker_rakeback_test"
  ) {
    throw new Error("M-03 E2E database identity is not the isolated loopback database")
  }
}

async function ensureLocalTestDatabase(environment: Record<string, string>): Promise<void> {
  if (environment.E2E_DATABASE_READY === "1") return

  assertNotProduction(E2E_LOCAL_ADMIN_DATABASE_URL, "")
  const adminIdentity = parseDatabaseIdentity(E2E_LOCAL_ADMIN_DATABASE_URL)
  if (
    adminIdentity.hostname !== "127.0.0.1" ||
    adminIdentity.port !== "5433" ||
    adminIdentity.databaseName !== "poker_rakeback"
  ) {
    throw new Error("M-03 local database bootstrap is not pinned to the I-04 database")
  }

  const client = new Client({ connectionString: E2E_LOCAL_ADMIN_DATABASE_URL })
  await client.connect()
  try {
    const existing = await client.query<{ owner: string; datallowconn: boolean }>(
      `SELECT role.rolname AS owner, database.datallowconn
         FROM pg_database AS database
         JOIN pg_roles AS role ON role.oid = database.datdba
        WHERE database.datname = 'poker_rakeback_test'`,
    )
    if (existing.rowCount === 0) {
      await client.query('CREATE DATABASE "poker_rakeback_test" OWNER poker')
      return
    }
    const database = existing.rows[0]
    if (database.owner !== "poker" || !database.datallowconn) {
      throw new Error("M-03 existing test database has an unexpected owner or is not connectable")
    }
  } finally {
    await client.end()
  }
}

async function assertConnectedTestDatabaseIdentity(client: Client): Promise<void> {
  const result = await client.query<{
    database_name: string
    user_name: string
    owner: string
    datallowconn: boolean
  }>(
    `SELECT current_database() AS database_name,
            current_user AS user_name,
            role.rolname AS owner,
            database.datallowconn
       FROM pg_database AS database
       JOIN pg_roles AS role ON role.oid = database.datdba
      WHERE database.datname = current_database()`,
  )
  const identity = result.rows[0]
  if (
    result.rowCount !== 1 ||
    identity?.database_name !== "poker_rakeback_test" ||
    identity.user_name !== "poker" ||
    identity.owner !== "poker" ||
    !identity.datallowconn
  ) {
    throw new Error("M-03 connected database identity is not the isolated test database")
  }
}

async function verifyTestDatabaseIdentity(): Promise<void> {
  const client = new Client({ connectionString: E2E_DATABASE_URL })
  await client.connect()
  try {
    await assertConnectedTestDatabaseIdentity(client)
  } finally {
    await client.end()
  }
}

async function resetTestDatabaseSchema(): Promise<void> {
  const client = new Client({ connectionString: E2E_DATABASE_URL })
  await client.connect()
  try {
    await client.query("BEGIN")
    await assertConnectedTestDatabaseIdentity(client)
    await client.query("DROP SCHEMA public CASCADE")
    await client.query('CREATE SCHEMA public AUTHORIZATION "poker"')
    await client.query("COMMIT")
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    await client.end()
  }
  await rm(E2E_QA_MANIFEST_PATH, { force: true })
}

function ensureLocalDockerDatabase(
  environment: Record<string, string>,
  repositoryRoot: string,
): void {
  if (environment.E2E_DATABASE_READY === "1") return
  runPreparationCommand(
    "docker",
    ["compose", "up", "-d", "--wait", "db"],
    environment,
    repositoryRoot,
  )
}

function installIsolatedProcessEnvironment(environment: Record<string, string>): void {
  for (const key of Object.keys(process.env)) delete process.env[key]
  Object.assign(process.env, environment)
}

function runPreparationCommand(
  executable: string,
  args: string[],
  environment: Record<string, string>,
  repositoryRoot: string,
): void {
  const result = spawnSync(executable, args, {
    cwd: repositoryRoot,
    env: environment,
    stdio: "inherit",
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`M-03 E2E preparation command failed with exit code ${result.status ?? "unknown"}`)
  }
}

async function prepareReferenceData(client: PrismaClient): Promise<{
  rateId: string
  tableAId: string
  tableBId: string
}> {
  return client.$transaction(async (tx) => {
    const country = await tx.country.upsert({
      where: { code: "PH" },
      update: {},
      create: {
        id: "qa-e2e-country-ph",
        code: "PH",
        name: "QA Philippines",
        timezone: "Asia/Manila",
        currencyCode: "PHP",
      },
    })
    await tx.pokerRoom.upsert({
      where: { id: E2E_QA_ROOM_ID },
      update: { countryId: country.id, status: "active" },
      create: {
        id: E2E_QA_ROOM_ID,
        countryId: country.id,
        name: "QA E2E Room",
        address: "Isolated test database only",
        status: "active",
      },
    })
    // (roomId, label) の一意はアクティブ行だけの部分ユニークになったため id で upsert する。
    const rate = await tx.rateOption.upsert({
      where: { id: "qa-e2e-rate" },
      update: {
        roomId: E2E_QA_ROOM_ID,
        label: "1/2 QA",
        amountMinor: 200,
        currencyCode: "PHP",
        sortOrder: 1,
        status: "active",
      },
      create: {
        id: "qa-e2e-rate",
        roomId: E2E_QA_ROOM_ID,
        label: "1/2 QA",
        amountMinor: 200,
        currencyCode: "PHP",
        sortOrder: 1,
        status: "active",
      },
    })
    const tableA = await tx.pokerTable.upsert({
      where: { id: "qa-e2e-table-a" },
      update: { roomId: E2E_QA_ROOM_ID, rateOptionId: rate.id, status: "active" },
      create: {
        id: "qa-e2e-table-a",
        roomId: E2E_QA_ROOM_ID,
        name: "QA E2E Table A",
        seatCount: 9,
        sortOrder: 1,
        rateOptionId: rate.id,
      },
    })
    const tableB = await tx.pokerTable.upsert({
      where: { id: "qa-e2e-table-b" },
      update: { roomId: E2E_QA_ROOM_ID, rateOptionId: rate.id, status: "active" },
      create: {
        id: "qa-e2e-table-b",
        roomId: E2E_QA_ROOM_ID,
        name: "QA E2E Table B",
        seatCount: 9,
        sortOrder: 2,
        rateOptionId: rate.id,
      },
    })
    return { rateId: rate.id, tableAId: tableA.id, tableBId: tableB.id }
  })
}

async function resetJourneyState(client: PrismaClient, runId: string): Promise<void> {
  const ids = buildQaEntityIds(runId)
  const now = new Date()
  const startedAt = new Date(now.getTime() - 5 * 60_000)
  const resumedAt = new Date(now.getTime() - 3 * 60_000)

  await client.$transaction(async (tx) => {
    preparationStage = "journey reset: prior events"
    await tx.sessionEvent.deleteMany({
      where: {
        sessionId: ids.session[2],
        id: { notIn: ids.sessionEvent },
      },
    })
    preparationStage = "journey reset: active session"
    await tx.session.update({
      where: { id: ids.session[2] },
      data: {
        status: "active",
        startedAt,
        endedAt: null,
        totalPlayMinutes: null,
        totalBreakMinutes: null,
        endedByActorType: null,
        endedByActorId: null,
        currentTableId: "qa-e2e-table-a",
        currentRateLabel: "1/2 QA",
        currentRateAmountMinor: 200,
        currentCurrencyCode: "PHP",
        currentSeatNo: 1,
      },
    })
    preparationStage = "journey reset: start event"
    await tx.sessionEvent.update({
      where: { id: ids.sessionEvent[4] },
      data: { eventType: "start", occurredAt: startedAt, tableId: "qa-e2e-table-a", seatNo: 1 },
    })
    preparationStage = "journey reset: seat event"
    await tx.sessionEvent.update({
      where: { id: ids.sessionEvent[5] },
      data: {
        eventType: "seat_change",
        occurredAt: new Date(now.getTime() - 4 * 60_000),
        tableId: "qa-e2e-table-a",
        seatNo: 1,
      },
    })
    preparationStage = "journey reset: resume event"
    await tx.sessionEvent.update({
      where: { id: ids.sessionEvent[6] },
      data: { eventType: "resume", occurredAt: resumedAt, tableId: "qa-e2e-table-a", seatNo: 1 },
    })

    preparationStage = "journey reset: approved promotion"
    await tx.promoApplication.update({
      where: { id: ids.promoApplication[0] },
      data: {
        adminStatus: "approved",
        adminReviewedAt: now,
        adminReviewedByAdminId: ids.admin[0],
        adminRejectReason: null,
      },
    })
    preparationStage = "journey reset: pending promotions"
    await tx.promoApplication.updateMany({
      where: { id: { in: ids.promoApplication.slice(1) } },
      data: {
        adminStatus: "pending",
        adminReviewedAt: null,
        adminReviewedByAdminId: null,
        adminRejectReason: null,
      },
    })
    preparationStage = "journey reset: pending points"
    await tx.pointLedgerEntry.updateMany({
      where: { id: { in: ids.pointLedgerEntry.slice(0, 2) } },
      data: {
        status: "pending",
        approvedAt: null,
        approvedByActorType: null,
        approvedByActorId: null,
      },
    })
  })
}

async function main(): Promise<void> {
  preparationStage = "repository resolution"
  const repositoryRoot = resolveGitWorktreeRoot(process.cwd())
  preparationStage = "environment isolation"
  const isolatedEnvironment = createIsolatedE2eEnvironment(
    process.env,
    await dotenvVariableNames(repositoryRoot),
  )
  installIsolatedProcessEnvironment(isolatedEnvironment)

  preparationStage = "database identity check"
  assertExactTestDatabase()

  preparationStage = "local Docker database readiness"
  ensureLocalDockerDatabase(isolatedEnvironment, repositoryRoot)

  preparationStage = "local test database readiness"
  await ensureLocalTestDatabase(isolatedEnvironment)

  preparationStage = "connected test database identity check"
  await verifyTestDatabaseIdentity()

  preparationStage = "isolated test database reset"
  await resetTestDatabaseSchema()

  preparationStage = "strict migration deploy"
  runPreparationCommand(
    path.join(repositoryRoot, "node_modules", ".bin", "tsx"),
    ["scripts/migrate-database.ts"],
    isolatedEnvironment,
    repositoryRoot,
  )

  preparationStage = "isolated legacy fixture seed"
  runPreparationCommand(
    path.join(repositoryRoot, "node_modules", ".bin", "tsx"),
    ["prisma/seed.ts"],
    isolatedEnvironment,
    repositoryRoot,
  )

  const referenceClient = new PrismaClient({ adapter: new PrismaPg(E2E_DATABASE_URL) })
  try {
    preparationStage = "reference fixture preparation"
    await prepareReferenceData(referenceClient)
  } finally {
    await referenceClient.$disconnect()
  }
  preparationStage = "QA seed"
  const seeded = await seedQaData({
    env: isolatedEnvironment,
    repoRoot: repositoryRoot,
  })
  const journeyClient = new PrismaClient({ adapter: new PrismaPg(E2E_DATABASE_URL) })
  try {
    preparationStage = "journey fixture reset"
    await resetJourneyState(journeyClient, seeded.manifest.runId)
  } finally {
    await journeyClient.$disconnect()
  }

  preparationStage = "Next.js startup"
  const nextProcess = spawn(
    path.join(repositoryRoot, "node_modules", ".bin", "next"),
    ["dev", "--disable-source-maps", "-H", "127.0.0.1", "-p", E2E_PORT],
    {
      cwd: repositoryRoot,
      env: isolatedEnvironment,
      stdio: "inherit",
    },
  )
  forwardSignals(nextProcess)
  nextProcess.on("exit", (code, signal) => {
    if (signal) process.kill(process.pid, signal)
    else process.exitCode = code ?? 1
  })
}

function forwardSignals(child: ChildProcess): void {
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      child.kill(signal)
    })
  }
}

main().catch(() => {
  console.error(`M-03 isolated E2E server failed during: ${preparationStage}`)
  process.exitCode = 1
})
