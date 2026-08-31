import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import pg from "pg";
import { loadVerifiedMigrationHistory } from "./migration-manifest";
import { resolveMigrationDatabaseUrl } from "./prisma-migration-url";
import { assertNotProduction } from "./qa-db-guard";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migrationsPath = join(projectRoot, "prisma", "migrations");
const prismaExecutable = join(
  projectRoot,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "prisma.cmd" : "prisma",
);

config({ path: join(projectRoot, ".env"), quiet: true });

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

function createDatabaseClient(databaseUrl: string) {
  return new pg.Client({
    connectionString: databaseUrl,
    ssl: false,
  });
}

async function assertDatabaseIsEmpty(databaseUrl: string) {
  const client = createDatabaseClient(databaseUrl);

  try {
    await client.connect();
    const result = await client.query<{ object_name: string }>(
      `
        SELECT c.relname AS object_name
        FROM pg_catalog.pg_class AS c
        JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
        UNION ALL
        SELECT t.typname AS object_name
        FROM pg_catalog.pg_type AS t
        JOIN pg_catalog.pg_namespace AS n ON n.oid = t.typnamespace
        WHERE n.nspname = 'public'
          AND t.typtype IN ('d', 'e')
        UNION ALL
        SELECT p.proname AS object_name
        FROM pg_catalog.pg_proc AS p
        JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
        ORDER BY object_name
      `,
    );

    if (result.rows.length > 0) {
      const preview = result.rows
        .slice(0, 10)
        .map(({ object_name }) => object_name)
        .join(", ");
      const suffix = result.rows.length > 10 ? ", ..." : "";

      throw new Error(
        [
          "Bootstrap aborted: the public schema is not empty.",
          `Existing objects: ${preview}${suffix}`,
          "Use `npm run db:migrate:deploy` for an existing database.",
        ].join("\n"),
      );
    }
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set.");
  }
  assertNotProduction(process.env.DATABASE_URL);
  const databaseUrl = resolveMigrationDatabaseUrl({
    DATABASE_URL: process.env.DATABASE_URL,
    NODE_ENV: process.env.NODE_ENV,
    RENDER: process.env.RENDER,
  });
  if (!databaseUrl) throw new Error("DATABASE_URL is not set.");
  assertNotProduction(databaseUrl);

  // The CLI configuration always reads DIRECT_DATABASE_URL in production.
  // Pin both variables to the same already-validated local target here so the
  // safety check and migrate deploy cannot address different databases.
  process.env.DATABASE_URL = databaseUrl;
  process.env.DIRECT_DATABASE_URL = databaseUrl;

  if (!existsSync(prismaExecutable)) {
    throw new Error(
      "Prisma CLI is not installed. Run `npm install` before bootstrapping.",
    );
  }

  loadVerifiedMigrationHistory(migrationsPath);
  await assertDatabaseIsEmpty(databaseUrl);

  console.log("Applying the complete Prisma migration history...");
  runPrisma(["migrate", "deploy"]);
  console.log("Database bootstrap complete.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
