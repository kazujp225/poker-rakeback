import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { readFileSync, readdirSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"
import { loadVerifiedMigrationHistory } from "../../scripts/migration-manifest"
import {
  resolveMigrationDatabaseUrl,
  resolvePrismaMigrationDatabaseUrl,
} from "../../scripts/prisma-migration-url"

const projectRoot = process.cwd()
const baselineName = "20260717000000_baseline"
const tableRatesName = "20260820120000_add_table_rates"
const siteSettingsName = "20260824120000_site_settings"
const newsAndTournamentsName = "20260827000000_news_and_tournaments"
const reconciliationName = "20260828020000_reconcile_schema_history"
const tableRatesHardeningName =
  "20260828030000_lock_down_recovered_table_rates"
const favoritePromotionsHardeningName =
  "20260828040000_lock_down_favorite_promotions"
const loginAttemptsName = "20260828050000_login_attempts"
const sessionMinutesName = "20260828060000_session_minutes_non_negative"
const hotPathIndexesName = "20260828070000_hot_path_indexes"
const exchangeExpiryName = "20260828080000_exchange_points_expire_at"
const emailNormalizeName = "20260828090000_normalize_account_emails"
const statusCheckName = "20260828140000_status_check_constraints"
const contentScopeName = "20260828150000_content_scope_invariant"
const onboardingAnswersName = "20260828160000_player_onboarding_answers"
const playerDobName = "20260828170000_player_dob_date"
const orphanPromotionRepairName =
  "20260828189000_restore_orphan_promotions"
const foreignKeysName = "20260828190000_missing_foreign_keys"
const kycRetentionName = "20260828200000_kyc_image_retention"
const voidAuditName = "20260828210000_payment_void_audit"
const campaignDateOrderName = "20260828220000_campaign_date_order"
const newsUpdatedAtDefaultsName =
  "20260828230000_reconcile_news_updated_at_defaults"
const contentItemKindsName = "20260829000000_expand_content_item_kinds"
const newsNavigationSeedName = "20260829010000_seed_news_navigation"
const managedPlayersName = "20260918112150_managed_players"
const localDatabaseUrl =
  "postgresql://poker:poker_dev@localhost:5433/poker_rakeback?schema=public"

function readProjectFile(path: string) {
  return readFileSync(resolve(projectRoot, path), "utf8")
}

function migrationSql(name: string) {
  return readProjectFile(`prisma/migrations/${name}/migration.sql`)
}

function probeScriptEnvironment(script: string, prismaCommand: string) {
  if (!script.endsWith(prismaCommand)) {
    throw new Error(`Unexpected local Prisma command: ${prismaCommand}`)
  }

  const expression =
    "JSON.stringify([process.env.NODE_ENV, process.env.RENDER, process.env.DATABASE_URL, process.env.DIRECT_DATABASE_URL])"
  const probeCommand = `${script.slice(0, -prismaCommand.length)}${JSON.stringify(process.execPath)} -p ${JSON.stringify(expression)}`
  const output = execFileSync("/bin/sh", ["-c", probeCommand], {
    encoding: "utf8",
    env: {
      ...process.env,
      NODE_ENV: "production",
      RENDER: "true",
      DATABASE_URL: "postgresql://ambient.invalid/ambient",
      DIRECT_DATABASE_URL:
        "postgresql://ambient:secret@db.project-ref.supabase.co:5432/postgres?sslmode=require&sslaccept=strict",
    },
  })

  return JSON.parse(output) as [string, string, string, string]
}

describe("I-05 migration history", () => {
  test("履歴は復元baselineから始まり、lock fileと末尾reconciliationを管理する", () => {
    const migrations = readdirSync(resolve(projectRoot, "prisma/migrations"), {
      withFileTypes: true,
    })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()

    expect(migrations[0]).toBe(baselineName)
    expect(migrations).toContain(tableRatesName)
    expect(migrations).toContain(siteSettingsName)
    expect(migrations).toContain(newsAndTournamentsName)
    expect(migrations).toContain(reconciliationName)
    expect(migrations).toContain(tableRatesHardeningName)
    expect(migrations).toContain(loginAttemptsName)
    expect(migrations).toContain(sessionMinutesName)
    expect(migrations).toContain(hotPathIndexesName)
    expect(migrations).toContain(exchangeExpiryName)
    expect(migrations).toContain(emailNormalizeName)
    expect(migrations).toContain(statusCheckName)
    expect(migrations).toContain(contentScopeName)
    expect(migrations).toContain(onboardingAnswersName)
    expect(migrations).toContain(playerDobName)
    expect(migrations).toContain(orphanPromotionRepairName)
    expect(migrations).toContain(foreignKeysName)
    expect(migrations).toContain(kycRetentionName)
    expect(migrations).toContain(voidAuditName)
    expect(migrations).toContain(campaignDateOrderName)
    expect(migrations).toContain(newsUpdatedAtDefaultsName)
    expect(migrations).toContain(contentItemKindsName)
    expect(migrations).toContain(newsNavigationSeedName)
    expect(migrations).toContain(managedPlayersName)
    expect(migrations).toContain("20261019090000_promo_visit_extensions")
    expect(migrations.at(-1)).toBe("20261102090000_promo_application_period_changes")
    expect(readProjectFile("prisma/migrations/migration_lock.toml")).toBe(
      'provider = "postgresql"\n',
    )
    expect(loadVerifiedMigrationHistory(resolve(projectRoot, "prisma/migrations"))).toHaveLength(68)
  })

  test("baselineはpre-first schemaの再現物としてhash固定する", () => {
    const sql = migrationSql(baselineName)
    const digest = createHash("sha256").update(sql).digest("hex")

    expect(digest).toBe(
      "67c7fce5233ded20e585997349a0357c71e234218b9ac20ae000bad532cf7277",
    )
    expect(sql).toContain('CREATE TABLE "point_ledger_entries"')
    expect(sql).not.toContain('CREATE TABLE "store_products"')
  })

  test("採用済みall-branch migrationsはchecksumを変更せず復元する", () => {
    expect(
      createHash("sha256").update(migrationSql(tableRatesName)).digest("hex"),
    ).toBe("b6e9c0cf4b99e996872e8ccd45bf1007e61393e515ff0cb6ee25a5765e1c55e6")
    expect(
      createHash("sha256").update(migrationSql(siteSettingsName)).digest("hex"),
    ).toBe("25dc3b1eaf87da8f0d4bdb1ed5764397dac7441c1772f7061370d38e4f1782e2")

    expect(migrationSql(tableRatesName)).toContain("ON CONFLICT DO NOTHING")
    expect(migrationSql(siteSettingsName)).toContain(
      'ALTER TABLE "site_settings" ENABLE ROW LEVEL SECURITY',
    )
  })

  test("本番適用済みnews・DOBはchecksumを維持し、追加seedはforward migrationへ分離する", () => {
    const newsSql = migrationSql(newsAndTournamentsName)
    const dobSql = migrationSql(playerDobName)
    const seedSql = migrationSql(newsNavigationSeedName)

    expect(createHash("sha256").update(newsSql).digest("hex")).toBe(
      "0bfaec82f5fea4afb10f091158d2741fb18d30fc11b00b36b9c14ef1d5e66480",
    )
    expect(createHash("sha256").update(dobSql).digest("hex")).toBe(
      "f0c50bb167feac73470ccbc678291314e2b7c4c57f0cb822233dccc656238ec2",
    )
    expect(newsSql).not.toContain("ncat_guide")
    expect(newsSql).not.toContain("csec_featured_news")
    expect(seedSql).toContain("ncat_guide")
    expect(seedSql).toContain("csec_featured_news")
    expect(seedSql).toContain('ON CONFLICT ("key") DO NOTHING')
  })

  test("孤児allocationは削除せず、FK追加前にarchived参照先をforward復元する", () => {
    const repairSql = migrationSql(orphanPromotionRepairName)
    const migrations = readdirSync(resolve(projectRoot, "prisma/migrations"), {
      withFileTypes: true,
    })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()

    expect(migrations.indexOf(orphanPromotionRepairName)).toBe(
      migrations.indexOf(foreignKeysName) - 1,
    )
    expect(repairSql).toContain('INSERT INTO public."content_items"')
    expect(repairSql).toContain('LEFT JOIN public."content_items"')
    expect(repairSql).toContain("'archived'")
    expect(repairSql).toContain('ON CONFLICT ("id") DO NOTHING')
    expect(repairSql).not.toMatch(/\b(?:UPDATE|DELETE)\b/)
  })

  test("末尾reconciliationは既存DBへ再適用可能な2 driftだけを扱う", () => {
    const sql = migrationSql(reconciliationName)

    expect(sql).toContain('ALTER TABLE "content_sections"')
    expect(sql).toContain('ALTER COLUMN "updatedAt" DROP DEFAULT')
    expect(sql).toContain('ALTER TABLE "poker_rooms"')
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "imageUrl" TEXT')
    expect(sql).not.toContain("_TableRates")
    expect(sql).not.toContain("site_settings")
  })

  test("復元後のTableRatesもsite_settingsと同じbrowser role遮断を持つ", () => {
    const sql = migrationSql(tableRatesHardeningName)
    const siteSettings = migrationSql(siteSettingsName)

    for (const fragment of [
      "ENABLE ROW LEVEL SECURITY",
      "FROM PUBLIC",
      "anon",
      "authenticated",
    ]) {
      expect(sql).toContain(fragment)
      expect(siteSettings).toContain(fragment)
    }
    expect(sql).toContain('public."_TableRates"')
  })

  test("global lockdown後に作られたfavorite promotionsもbrowser roleを遮断する", () => {
    const sql = migrationSql(favoritePromotionsHardeningName)

    expect(sql).toContain(
      'ALTER TABLE public."favorite_promotions" ENABLE ROW LEVEL SECURITY',
    )
    expect(sql).toContain("FROM PUBLIC")
    expect(sql).toContain("anon")
    expect(sql).toContain("authenticated")
  })

  test("login attemptsはbounded列・検索index・RLS・browser role遮断を同時に追加する", () => {
    const sql = migrationSql(loginAttemptsName)

    expect(sql).toContain('CREATE TABLE public."login_attempts"')
    expect(sql).toContain('"email" VARCHAR(320) NOT NULL')
    expect(sql).toContain('"ip" VARCHAR(45)')
    expect(sql).toContain('"success" BOOLEAN NOT NULL')
    expect(sql).toContain('("email", "createdAt")')
    expect(sql).toContain('("ip", "createdAt")')
    expect(sql).toContain(
      'ALTER TABLE public."login_attempts" ENABLE ROW LEVEL SECURITY',
    )
    expect(sql).toContain("FROM PUBLIC")
    expect(sql).toContain("anon")
    expect(sql).toContain("authenticated")
  })

  test("SiteSetting modelをデータ保持方針と一致させる", () => {
    const schema = readProjectFile("prisma/schema.prisma")

    expect(schema).toMatch(/model SiteSetting \{[\s\S]*?@@map\("site_settings"\)[\s\S]*?\}/)
  })

  test("LoginAttempt modelは正規化emailとnullable trusted IPをbounded保存する", () => {
    const schema = readProjectFile("prisma/schema.prisma")

    expect(schema).toMatch(
      /model LoginAttempt \{[\s\S]*?email\s+String\s+@db\.VarChar\(320\)[\s\S]*?ip\s+String\?\s+@db\.VarChar\(45\)[\s\S]*?@@index\(\[email, createdAt\]\)[\s\S]*?@@index\(\[ip, createdAt\]\)[\s\S]*?@@map\("login_attempts"\)[\s\S]*?\}/,
    )
  })
})

describe("I-05 migration database URL", () => {
  test("Render/productionはSupabase directまたはsession pooler 5432だけを受け入れる", () => {
    const poolerHost = ["aws-1-ap-northeast-1.", "pooler.supabase.com"].join("")
    const direct =
      "postgresql://user:password@db.project-ref.supabase.co:5432/postgres?sslmode=require&sslaccept=strict"
    const session =
      `postgresql://postgres.project-ref:password@${poolerHost}:5432/postgres?sslmode=require&sslaccept=strict`

    expect(
      resolveMigrationDatabaseUrl({
        NODE_ENV: "production",
        RENDER: "true",
        DATABASE_URL: `postgresql://user:password@${poolerHost}:6543/postgres`,
        DIRECT_DATABASE_URL: direct,
      }),
    ).toBe(direct)
    expect(
      resolveMigrationDatabaseUrl({
        NODE_ENV: "production",
        RENDER: "true",
        DIRECT_DATABASE_URL: session,
      }),
    ).toBe(session)
    expect(
      new URL(
        resolvePrismaMigrationDatabaseUrl({
          NODE_ENV: "production",
          RENDER: "true",
          DIRECT_DATABASE_URL: session,
        })!,
      ).searchParams.get("sslcert"),
    ).toMatch(/config\/certs\/supabase-prod-ca-2021\.crt$/)

    expect(() =>
      resolveMigrationDatabaseUrl({ NODE_ENV: "production", RENDER: "true" }),
    ).toThrow("DIRECT_DATABASE_URL is required")
    expect(() =>
      resolveMigrationDatabaseUrl({
        NODE_ENV: "production",
        DIRECT_DATABASE_URL: `postgresql://user:password@${poolerHost}:6543/postgres?sslmode=require&sslaccept=strict`,
      }),
    ).toThrow("port 5432")
    expect(() =>
      resolveMigrationDatabaseUrl({
        NODE_ENV: "production",
        DIRECT_DATABASE_URL:
          "postgresql://user:password@db.project-ref.supabase.co:6432/postgres?sslmode=require&sslaccept=strict",
      }),
    ).toThrow("port 5432")
  })

  test("query endpoint override・重複key・秘密値をfail-closeする", () => {
    const secret = "do-not-print-this-secret"
    const unsafeUrls = [
      `postgresql://user:${secret}@db.project-ref.supabase.co:5432/postgres?host=evil.invalid`,
      `postgresql://user:${secret}@db.project-ref.supabase.co:5432/postgres?%68ost=evil.invalid`,
      `postgresql://user:${secret}@db.project-ref.supabase.co:5432/postgres?sslmode=require&sslmode=disable`,
      `postgresql://user:${secret}@db.project-ref.supabase.co:5432/postgres?options=-csearch_path%3Devil`,
      `postgresql://user:${secret}@db.project-ref.supabase.co:5432/postgres`,
      `postgresql://user:${secret}@db.project-ref.supabase.co:5432/postgres?sslmode=disable`,
      `postgresql://user:${secret}@db.project-ref.supabase.co:5432/postgres?sslmode=require&schema=private`,
      `postgresql://user:${secret}@db.project-ref.supabase.co:5432/postgres?sslmode=require&connect_timeout=0`,
      `postgresql://user:${secret}@db.project-ref.supabase.co:5432/postgres?sslmode=require&connect_timeout=31`,
      `postgresql://user:${secret}@db.project-ref.supabase.co:5432/postgres?SSLMODE=require`,
      `postgresql://user:${secret}@db.project-ref.supabase.co:5432/postgres?sslmode=require&connect_timeout=1e1`,
      `postgresql://user:${secret}@db.project-ref.supabase.co:5432/postgres?sslmode=require`,
      `postgresql://user:${secret}@db.project-ref.supabase.co:5432/postgres?sslmode=require&sslaccept=accept_invalid_certs`,
      `postgresql://user:${secret}@db.project-ref.supabase.co:5432/postgres?sslmode=verify-full`,
      `postgresql://user:${secret}@db.project-ref.supabase.co:5432/postgres?sslmode=require&sslaccept=strict&sslrootcert=%2Ftmp%2Fca.crt`,
      "postgresql://db.project-ref.supabase.co:5432/postgres?sslmode=require&sslaccept=strict",
      "postgresql://user@db.project-ref.supabase.co:5432/postgres?sslmode=require&sslaccept=strict",
      "postgresql://user:password@db.project-ref.supabase.co:5432/postgres?sslmode=require&sslaccept=strict#ignored",
    ]

    for (const candidate of unsafeUrls) {
      let error: unknown
      try {
        resolveMigrationDatabaseUrl({
          NODE_ENV: "production",
          DIRECT_DATABASE_URL: candidate,
        })
      } catch (caught) {
        error = caught
      }

      expect(error).toBeInstanceOf(Error)
      expect((error as Error).message).not.toContain(secret)
    }
  })

  test("localだけDATABASE_URL fallbackを許可し、remote fallbackと未設定は拒否する", () => {
    const local = "postgresql://poker:poker_dev@127.0.0.1:5433/test_db"

    expect(resolveMigrationDatabaseUrl({ NODE_ENV: "test", DATABASE_URL: local })).toBe(
      local,
    )
    expect(
      resolveMigrationDatabaseUrl({
        NODE_ENV: "test",
        DATABASE_URL: "postgresql://poker:poker_dev@[::1]:5433/test_db",
      }),
    ).toBe("postgresql://poker:poker_dev@[::1]:5433/test_db")
    expect(() =>
      resolveMigrationDatabaseUrl({
        NODE_ENV: "test",
        DATABASE_URL: "postgresql://user:password@remote.invalid:5432/postgres",
      }),
    ).toThrow("local")
    expect(resolveMigrationDatabaseUrl({ NODE_ENV: "test" })).toBeUndefined()
  })
})

describe("I-05 bootstrap and deployment wiring", () => {
  test("local migrate/resetはambient production設定よりexact local接続を優先する", () => {
    const packageJson = JSON.parse(readProjectFile("package.json")) as {
      scripts: Record<string, string>
    }
    const expectedEnvironment = [
      "development",
      "",
      localDatabaseUrl,
      localDatabaseUrl,
    ]

    expect(
      probeScriptEnvironment(
        packageJson.scripts["db:migrate:local"],
        "prisma migrate dev",
      ),
    ).toEqual(expectedEnvironment)
    expect(
      probeScriptEnvironment(
        packageJson.scripts["db:reset:local"],
        "prisma migrate reset --force",
      ),
    ).toEqual(expectedEnvironment)
  })

  test("live ALTER migrationとwrapper queryは無期限のlock待ちを許さない", () => {
    const wrapper = readProjectFile("scripts/migrate-database.ts")

    expect(wrapper).toContain(
      `await client.query("SET lock_timeout = '5s'")`,
    )
    expect(wrapper).toContain(
      `await client.query("SET statement_timeout = '30s'")`,
    )

    for (const migrationName of [
      reconciliationName,
      tableRatesHardeningName,
      favoritePromotionsHardeningName,
      newsUpdatedAtDefaultsName,
    ]) {
      const sql = migrationSql(migrationName)
      expect(sql).toMatch(/^BEGIN;\nSET LOCAL lock_timeout = '5s';\nSET LOCAL statement_timeout = '30s';/)
      expect(sql).toMatch(/COMMIT;\n$/)
    }
  })

  test("operator向け手順はdb pushと手動DDLを正規経路として案内しない", () => {
    const handoff = readProjectFile("docs/handoff.md")
    const schema = readProjectFile("prisma/schema.prisma")

    expect(handoff).not.toContain("npx prisma db push")
    expect(handoff).not.toContain("npx prisma db seed")
    expect(handoff).toContain("npm run db:bootstrap:local")
    expect(handoff).toContain("npm run db:seed:local")
    expect(schema).not.toContain("prisma db push 後に手動SQLで追加")
    expect(schema).toContain(
      "20260718090000_enforce_active_session_uniqueness/migration.sql",
    )
  })

  test("bootstrapは空DBへ同じdirect URLでmigrate deployだけを実行する", () => {
    const bootstrap = readProjectFile("scripts/bootstrap-database.ts")

    expect(bootstrap).toContain("process.env.DATABASE_URL = databaseUrl")
    expect(bootstrap).toContain("process.env.DIRECT_DATABASE_URL = databaseUrl")
    expect(bootstrap).toContain('runPrisma(["migrate", "deploy"])')
    expect(bootstrap).toContain("loadVerifiedMigrationHistory")
    expect(bootstrap).toContain("Use `npm run db:migrate:deploy`")
    expect(bootstrap).toContain("pg_catalog.pg_class")
    expect(bootstrap).toContain("c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')")
    expect(bootstrap).not.toContain('runPrisma(["db", "push"])')
    expect(bootstrap).not.toContain('"resolve", "--applied"')
    expect(bootstrap).not.toMatch(/(?:INSERT|DELETE)[\s\S]*_prisma_migrations/i)
  })

  test("package・Render・READMEはmigrate deployを唯一の初期化経路にする", () => {
    const packageJson = JSON.parse(readProjectFile("package.json")) as {
      scripts: Record<string, string>
    }
    const render = readProjectFile("render.yaml")
    const readme = readProjectFile("README.md")

    expect(packageJson.scripts["db:migrate:deploy"]).toBe(
      "tsx scripts/migrate-database.ts",
    )
    expect(Object.values(packageJson.scripts).join("\n")).not.toContain("db push")
    expect(render).toContain("preDeployCommand: npm run db:migrate:deploy")
    expect(render).toMatch(/key: DIRECT_DATABASE_URL\s+sync: false/)
    expect(readme).toContain("npm run db:bootstrap:local")
    expect(readme).toContain("DIRECT_DATABASE_URL")
    expect(readme).not.toContain("npm run db:bootstrap\n")
  })

  test("deploy wrapperはstrict manifestとDB履歴をpre/postで検証する", () => {
    const wrapper = readProjectFile("scripts/migrate-database.ts")

    expect(wrapper).toContain("loadVerifiedMigrationHistory")
    expect(wrapper).toContain("_prisma_migrations")
    expect(wrapper).toContain("result.rows.length === 0")
    expect(wrapper).toContain("requireAllApplied: false")
    expect(wrapper).toContain('runPrisma(["migrate", "deploy"])')
    expect(wrapper).toContain("assertRecoveredCatalog")
    expect(wrapper).toContain("all_tables_rls")
    expect(wrapper).toContain("all_browser_grants_absent")
    expect(wrapper).toMatch(/"migrate",\s*"diff"/)
    expect(wrapper).toContain('"--exit-code"')
    expect(wrapper).toContain("requireAllApplied: true")
  })

  test("deploy wrapperは全体を1 transactionで包み、未適用をcatalogで確かめた失敗だけを取り消して再実行する", () => {
    const wrapper = readProjectFile("scripts/migrate-database.ts")

    expect(wrapper).toContain("RETRYABLE_MIGRATIONS")
    expect(wrapper).toContain("isFullyTransactional(sql)")
    expect(wrapper).toContain("state.rows[0]?.notApplied !== true")
    expect(wrapper).toContain('"--rolled-back"')
    expect(wrapper).not.toContain('"--applied"')
    expect(wrapper).toContain("MAX_DEPLOY_ATTEMPTS = 3")

    const sql = migrationSql("20261020090000_promo_application_ended_status")
    expect(wrapper).toContain('"20261020090000_promo_application_ended_status"')
    expect(sql).toMatch(/^(?:--[^\n]*\n)*BEGIN;\nSET LOCAL lock_timeout = '5s';\nSET LOCAL statement_timeout = '30s';/)
    expect(sql).toMatch(/COMMIT;\n$/)
  })

  test("ADRはprovenance・production gate・不採用履歴を監査可能にする", () => {
    const adr = readProjectFile("docs/adr/0001-rebuild-prisma-migration-history.md")

    expect(adr).toContain("ba0e1d6952fc27ef9380c6c6e0fd9a1d03822a49:prisma/schema.prisma")
    expect(adr).toContain("e5e2ee38a35dd9483d9f87c0172cc47dd5a2e6e5a080dc70e34b8d40eb0fa48f")
    expect(adr).toContain("67c7fce5233ded20e585997349a0357c71e234218b9ac20ae000bad532cf7277")
    expect(adr).toContain("production clone")
    expect(adr).toContain("resolve --applied")
    expect(adr).toContain("20260813210000_room_live_status")
    expect(adr).toContain("20260813220000_add_public_live_status")
    expect(adr).toContain("20260818000000_assign_rate_to_table")
    expect(adr).toContain("rolled_back/finished")
    expect(adr).toContain("0278a74bef1586b26ec6944b4c3bd52ecc786f0a62764bf5da2ce1ff01e54f78")
    expect(adr).toContain("b20f0da8e3bc652ac3e5b1d984ad81e7a5ddf2b79c13f375adae9ac4f34813b2")
    expect(adr).toContain("0bfaec82f5fea4afb10f091158d2741fb18d30fc11b00b36b9c14ef1d5e66480")
  })
})
