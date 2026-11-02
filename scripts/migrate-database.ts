import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import pg from "pg";
import { loadVerifiedMigrationHistory } from "./migration-manifest";
import {
  resolveMigrationDatabaseUrl,
  supabaseMigrationCaPath,
} from "./prisma-migration-url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migrationsPath = join(projectRoot, "prisma", "migrations");
const prismaExecutable = join(
  projectRoot,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "prisma.cmd" : "prisma",
);

config({ path: join(projectRoot, ".env"), quiet: true });

/**
 * 失敗しても何も残らない（全体を BEGIN; 〜 COMMIT; で包んだ）マイグレーションのうち、
 * 未適用であることを catalog で確かめられるものだけを自動でやり直す。
 * 値は「変更がまだ入っていない」ときに notApplied = true を返す確認クエリ。
 * ADR 0001: `migrate resolve --rolled-back` は transaction rollback と catalog 不変を
 * 確認できた場合だけ使う。ここに無いマイグレーションの失敗は従来どおり手動で扱う。
 */
const RETRYABLE_MIGRATIONS: Record<string, string> = {
  // 申込テーブルのロック待ち（lock_timeout 5s）で失敗しうる。制約に 'ended' が無ければ未適用。
  "20261020090000_promo_application_ended_status": `
    SELECT NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'public.promo_applications'::regclass
        AND conname = 'promo_applications_admin_status_check'
        AND pg_get_constraintdef(oid) LIKE '%''ended''%'
    ) AS "notApplied"`,
  // players への外部キー追加で players の書き込みとロック待ちになりうる。テーブルが無ければ未適用。
  "20261022090000_player_admin_notes": `
    SELECT to_regclass('public.player_admin_notes') IS NULL AS "notApplied"`,
  // promo_applications への外部キー追加で申込の書き込みとロック待ちになりうる。テーブルが無ければ未適用。
  "20261102090000_promo_application_period_changes": `
    SELECT to_regclass('public.promo_application_period_changes') IS NULL AS "notApplied"`,
};
const MAX_DEPLOY_ATTEMPTS = 3;
const RETRY_DELAY_MS = 15_000;

type MigrationRow = {
  migrationName: string;
  checksum: string;
  finishedAt: Date | null;
  rolledBackAt: Date | null;
};

function createDatabaseClient(databaseUrl: string) {
  const parsed = new URL(databaseUrl);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
  const connectionTimeoutMillis = Number(
    parsed.searchParams.get("connect_timeout") ?? "10",
  ) * 1_000;
  parsed.searchParams.delete("connect_timeout");
  parsed.searchParams.delete("schema");
  parsed.searchParams.delete("sslaccept");
  parsed.searchParams.delete("sslmode");
  return new pg.Client({
    connectionString: parsed.toString(),
    connectionTimeoutMillis,
    ssl: local
      ? false
      : {
          ca: readFileSync(supabaseMigrationCaPath, "utf8"),
          rejectUnauthorized: true,
        },
  });
}

async function assertRecoveredCatalog(client: pg.Client) {
  const result = await client.query<{
    table_rates_rls: boolean;
    site_settings_rls: boolean;
    table_rates_constraints: boolean;
    table_rates_index: boolean;
    browser_grants_absent: boolean;
    all_tables_rls: boolean;
    all_browser_grants_absent: boolean;
  }>(`
    SELECT
      (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public."_TableRates"'::regclass)
        AS table_rates_rls,
      (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.site_settings'::regclass)
        AS site_settings_rls,
      (SELECT count(*) = 3
       FROM pg_catalog.pg_constraint
       WHERE conrelid = 'public."_TableRates"'::regclass
         AND conname IN ('_TableRates_AB_pkey', '_TableRates_A_fkey', '_TableRates_B_fkey'))
        AS table_rates_constraints,
      (SELECT count(*) = 1
       FROM pg_catalog.pg_indexes
       WHERE schemaname = 'public' AND indexname = '_TableRates_B_index')
        AS table_rates_index,
      (SELECT count(*) = 0
       FROM pg_catalog.pg_class AS c
       CROSS JOIN LATERAL pg_catalog.aclexplode(
         COALESCE(c.relacl, pg_catalog.acldefault('r', c.relowner))
       ) AS acl
       LEFT JOIN pg_catalog.pg_roles AS role ON role.oid = acl.grantee
       WHERE c.oid IN ('public."_TableRates"'::regclass, 'public.site_settings'::regclass)
         AND (acl.grantee = 0 OR role.rolname IN ('anon', 'authenticated')))
        AS browser_grants_absent,
      (SELECT bool_and(c.relrowsecurity)
       FROM pg_catalog.pg_class AS c
       JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p'))
        AS all_tables_rls,
      (SELECT count(*) = 0
       FROM pg_catalog.pg_class AS c
       JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
       CROSS JOIN LATERAL pg_catalog.aclexplode(
         COALESCE(c.relacl, pg_catalog.acldefault('r', c.relowner))
       ) AS acl
       LEFT JOIN pg_catalog.pg_roles AS role ON role.oid = acl.grantee
       WHERE n.nspname = 'public'
         AND c.relkind IN ('r', 'p')
         AND (acl.grantee = 0 OR role.rolname IN ('anon', 'authenticated')))
        AS all_browser_grants_absent
  `);
  const catalog = result.rows[0];
  if (!catalog || Object.values(catalog).some((value) => value !== true)) {
    throw new Error("Recovered migration catalog invariants are not satisfied.");
  }
}

async function assertPublicSchemaHasNoUserObjects(client: pg.Client) {
  const result = await client.query<{ object_name: string }>(`
    SELECT c.relname AS object_name
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
      AND c.relname <> '_prisma_migrations'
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
    LIMIT 1
  `);

  if (result.rows.length > 0) {
    throw new Error("Migration preflight requires an empty fresh database.");
  }
}

async function assertDatabaseHistory(options: {
  databaseUrl: string;
  requireAllApplied: boolean;
}) {
  const localMigrations = loadVerifiedMigrationHistory(migrationsPath);
  const localByName = new Map<string, string>(
    localMigrations.map((migration) => [migration.name, migration.checksum]),
  );
  const client = createDatabaseClient(options.databaseUrl);

  try {
    await client.connect();
    await client.query("SET lock_timeout = '5s'");
    await client.query("SET statement_timeout = '30s'");
    const tableResult = await client.query<{ migration_table: string | null }>(
      `SELECT to_regclass('public."_prisma_migrations"')::text AS migration_table`,
    );

    if (!tableResult.rows[0]?.migration_table) {
      if (options.requireAllApplied) {
        throw new Error("Prisma migration history table was not created.");
      }
      await assertPublicSchemaHasNoUserObjects(client);
      return;
    }

    const result = await client.query<MigrationRow>(`
      SELECT
        migration_name AS "migrationName",
        checksum,
        finished_at AS "finishedAt",
        rolled_back_at AS "rolledBackAt"
      FROM public."_prisma_migrations"
      ORDER BY started_at, id
    `);
    if (result.rows.length === 0) {
      await assertPublicSchemaHasNoUserObjects(client);
    }
    const appliedCounts = new Map<string, number>();

    for (const row of result.rows) {
      const expectedChecksum = localByName.get(row.migrationName);
      if (!expectedChecksum) {
        throw new Error(
          `Database migration is absent from the strict manifest: ${row.migrationName}`,
        );
      }
      if (row.checksum !== expectedChecksum) {
        throw new Error(
          `Database migration checksum mismatch: ${row.migrationName}`,
        );
      }
      if (!row.finishedAt && !row.rolledBackAt) {
        throw new Error(`Database has an unresolved migration: ${row.migrationName}`);
      }
      if (row.finishedAt && !row.rolledBackAt) {
        appliedCounts.set(
          row.migrationName,
          (appliedCounts.get(row.migrationName) ?? 0) + 1,
        );
      }
    }

    for (const [name, count] of appliedCounts) {
      if (count !== 1) {
        throw new Error(`Database has duplicate active migration rows: ${name}`);
      }
    }

    if (result.rows.length > 0 && !appliedCounts.has("20260717000000_baseline")) {
      throw new Error("Existing database baseline must be resolved before deploy.");
    }

    if (options.requireAllApplied) {
      const missing = localMigrations.find(
        (migration) => !appliedCounts.has(migration.name),
      );
      if (missing) {
        throw new Error(`Database migration was not applied: ${missing.name}`);
      }
      await assertRecoveredCatalog(client);
    }
  } finally {
    await client.end().catch(() => undefined);
  }
}

function isFullyTransactional(sql: string): boolean {
  const body = sql.replace(/--[^\n]*/g, "").trim();
  return (
    /^BEGIN;/i.test(body) &&
    /COMMIT;$/i.test(body) &&
    (body.match(/\bBEGIN;/gi) ?? []).length === 1 &&
    (body.match(/\bCOMMIT;/gi) ?? []).length === 1
  );
}

/**
 * 失敗のまま残った自動復旧対象のマイグレーションを、未適用を確かめてから取り消し済みにする。
 * 取り消した件数を返す。対象外の失敗はそのまま残し、assertDatabaseHistory が止める。
 */
async function recoverRetryableFailedMigrations(databaseUrl: string): Promise<number> {
  const client = createDatabaseClient(databaseUrl);
  const recovered: string[] = [];
  try {
    await client.connect();
    await client.query("SET lock_timeout = '5s'");
    await client.query("SET statement_timeout = '30s'");
    const table = await client.query<{ migration_table: string | null }>(
      `SELECT to_regclass('public."_prisma_migrations"')::text AS migration_table`,
    );
    if (!table.rows[0]?.migration_table) return 0;
    const failed = await client.query<{ migrationName: string }>(`
      SELECT DISTINCT migration_name AS "migrationName"
      FROM public."_prisma_migrations"
      WHERE finished_at IS NULL AND rolled_back_at IS NULL
    `);
    for (const { migrationName } of failed.rows) {
      const check = RETRYABLE_MIGRATIONS[migrationName];
      if (!check) continue;
      const sql = readFileSync(join(migrationsPath, migrationName, "migration.sql"), "utf8");
      if (!isFullyTransactional(sql)) continue;
      const state = await client.query<{ notApplied: boolean }>(check);
      if (state.rows[0]?.notApplied !== true) continue;
      recovered.push(migrationName);
    }
  } finally {
    await client.end().catch(() => undefined);
  }
  for (const migrationName of recovered) {
    console.warn(`Failed migration was rolled back and is not applied; retrying: ${migrationName}`);
    runPrisma(["migrate", "resolve", "--rolled-back", migrationName]);
  }
  return recovered.length;
}

function runPrisma(args: string[]) {
  const result = spawnSync(prismaExecutable, args, {
    cwd: projectRoot,
    env: process.env,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Prisma ${args.slice(0, 2).join(" ")} failed.`);
  }
}

async function main() {
  const databaseUrl = resolveMigrationDatabaseUrl();
  if (!databaseUrl) {
    throw new Error("Migration database URL is not configured.");
  }

  // 前回のデプロイで失敗した自動復旧対象があれば、未適用を確かめて取り消してから始める。
  await recoverRetryableFailedMigrations(databaseUrl);
  await assertDatabaseHistory({ databaseUrl, requireAllApplied: false });
  for (let attempt = 1; ; attempt++) {
    try {
      runPrisma(["migrate", "deploy"]);
      break;
    } catch (error) {
      // ロック待ちなどの一時的な失敗だけをやり直す（自動復旧対象の失敗が残った場合のみ）。
      if (attempt >= MAX_DEPLOY_ATTEMPTS || (await recoverRetryableFailedMigrations(databaseUrl)) === 0) {
        throw error;
      }
      console.warn(`Retrying migration deploy (${attempt + 1}/${MAX_DEPLOY_ATTEMPTS}) in ${RETRY_DELAY_MS / 1000}s.`);
      await new Promise((resolveDelay) => setTimeout(resolveDelay, RETRY_DELAY_MS * attempt));
      await assertDatabaseHistory({ databaseUrl, requireAllApplied: false });
    }
  }
  runPrisma([
    "migrate",
    "diff",
    "--from-config-datasource",
    "--to-schema",
    "prisma/schema.prisma",
    "--exit-code",
  ]);
  await assertDatabaseHistory({ databaseUrl, requireAllApplied: true });
  console.log("Database migration history verified.");
}

// 接続文字列の user:password を伏せる（デプロイログに認証情報を残さない）。
function redactCredentials(text: string): string {
  return text.replace(/(\w+:\/\/)[^\s/@]+@/g, "$1***@");
}

main().catch((error: unknown) => {
  console.error("Database migration preflight or deploy failed.");
  const detail = error instanceof Error ? error.message : String(error);
  console.error(`Reason: ${redactCredentials(detail)}`);
  process.exitCode = 1;
});
