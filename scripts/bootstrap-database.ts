import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import pg from "pg";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migrationsPath = join(projectRoot, "prisma", "migrations");
const prismaExecutable = join(
  projectRoot,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "prisma.cmd" : "prisma",
);

// `prisma db push` reproduces tables, relations, indexes, and constraints from
// schema.prisma, but not raw PostgreSQL security settings. Keep this list in
// sync when a future migration adds required DDL Prisma cannot represent.
const requiredRawMigrationNames = [
  "20260718070000_lock_down_all_public_tables",
  "20260718090000_enforce_active_session_uniqueness",
] as const;

config({ path: join(projectRoot, ".env"), quiet: true });

function getSslConfig(databaseUrl: string) {
  try {
    const parsed = new URL(databaseUrl);
    const sslMode = parsed.searchParams.get("sslmode");
    const isLocal = ["localhost", "127.0.0.1", "::1"].includes(
      parsed.hostname,
    );

    if (sslMode === "disable" || (isLocal && !sslMode)) {
      return false;
    }
  } catch {
    // PostgreSQL will return the actionable connection-string error.
  }

  return { rejectUnauthorized: false };
}

function runPrisma(args: string[]) {
  const result = spawnSync(prismaExecutable, args, {
    cwd: projectRoot,
    env: process.env,
    stdio: "inherit",
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`prisma ${args.join(" ")} failed (${result.status})`);
  }
}

async function getMigrationNames() {
  const entries = await readdir(migrationsPath, { withFileTypes: true });
  const names = entries
    .filter(
      (entry) =>
        entry.isDirectory() &&
        existsSync(join(migrationsPath, entry.name, "migration.sql")),
    )
    .map((entry) => entry.name)
    .sort();

  if (names.length === 0) {
    throw new Error("No Prisma migration directories were found.");
  }

  for (const requiredName of requiredRawMigrationNames) {
    if (!names.includes(requiredName)) {
      throw new Error(`Required raw migration is missing: ${requiredName}`);
    }
  }

  return names;
}

function createDatabaseClient(databaseUrl: string) {
  return new pg.Client({
    connectionString: databaseUrl,
    ssl: getSslConfig(databaseUrl),
  });
}

async function assertDatabaseIsEmpty(databaseUrl: string) {
  const client = createDatabaseClient(databaseUrl);

  try {
    await client.connect();
    const result = await client.query<{ table_name: string }>(
      `
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_type = 'BASE TABLE'
        ORDER BY table_name
      `,
    );

    if (result.rows.length > 0) {
      const preview = result.rows
        .slice(0, 10)
        .map(({ table_name }) => table_name)
        .join(", ");
      const suffix = result.rows.length > 10 ? ", ..." : "";

      throw new Error(
        [
          "Bootstrap aborted: the public schema is not empty.",
          `Existing tables: ${preview}${suffix}`,
          "Use `npx prisma migrate deploy` for an existing database.",
        ].join("\n"),
      );
    }
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function applyRequiredRawMigrations(databaseUrl: string) {
  const client = createDatabaseClient(databaseUrl);

  try {
    await client.connect();

    for (const migrationName of requiredRawMigrationNames) {
      const sql = await readFile(
        join(migrationsPath, migrationName, "migration.sql"),
        "utf8",
      );
      await client.query(sql);
    }
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set.");
  }

  if (!existsSync(prismaExecutable)) {
    throw new Error(
      "Prisma CLI is not installed. Run `npm install` before bootstrapping.",
    );
  }

  const migrationNames = await getMigrationNames();
  await assertDatabaseIsEmpty(databaseUrl);

  console.log("Creating the current schema in the empty database...");
  runPrisma(["db", "push", "--skip-generate"]);

  // Protect application tables before migration bookkeeping begins. The same
  // idempotent SQL runs once more afterward so `_prisma_migrations`, which is
  // created by `migrate resolve`, receives the same lockdown.
  console.log("Applying PostgreSQL security settings...");
  await applyRequiredRawMigrations(databaseUrl);

  console.log("Recording existing migrations as applied...");
  for (const migrationName of migrationNames) {
    runPrisma(["migrate", "resolve", "--applied", migrationName]);
  }

  await applyRequiredRawMigrations(databaseUrl);

  console.log(
    `Database bootstrap complete (${migrationNames.length} migrations recorded).`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
