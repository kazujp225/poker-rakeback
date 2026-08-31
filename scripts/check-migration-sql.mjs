#!/usr/bin/env node
/**
 * マイグレーションSQLの静的検査。
 *
 * 1. RLS: テーブルを追加するマイグレーションは同じファイルで
 *    ENABLE ROW LEVEL SECURITY すること（W-50）。
 * 2. CONCURRENTLY: `CREATE/DROP INDEX CONCURRENTLY` はトランザクション内で
 *    実行できない。他の文（BEGIN / DO ブロック / 通常のDDL）と同じファイルに
 *    置くと 25001 で落ちるため、ファイルを分ける。
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS_DIR = "prisma/migrations";
// この一括 lockdown 以前のテーブルは、後続の lockdown マイグレーションで
// まとめて RLS 化済み。検査対象はそれ以降に追加されたテーブルに限る。
const LOCKDOWN_BASELINE = "20260718070000_lock_down_all_public_tables";
// 既知の未通過テーブル。20260828130000_enable_missing_rls で是正済みなので
// 履歴側は許容する。新規追加分は必ず同じマイグレーション内で有効化すること。
const REMEDIATED_TABLES = new Set(["favorite_promotions", "_TableRates"]);

const CREATE_TABLE = /CREATE TABLE(?:\s+IF NOT EXISTS)?\s+(?:public\.)?"?([A-Za-z0-9_]+)"?/gi;
const ENABLE_RLS = /ALTER TABLE\s+(?:public\.)?"?([A-Za-z0-9_]+)"?\s+ENABLE ROW LEVEL SECURITY/gi;

const failures = [];

function stripComments(sql) {
  return sql.replace(/--[^\n]*/g, "");
}

for (const entry of readdirSync(MIGRATIONS_DIR, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const sqlPath = join(MIGRATIONS_DIR, entry.name, "migration.sql");
  let sql;
  try {
    sql = readFileSync(sqlPath, "utf8");
  } catch {
    continue;
  }

  const body = stripComments(sql);

  if (entry.name > LOCKDOWN_BASELINE) {
    const created = new Set([...body.matchAll(CREATE_TABLE)].map((m) => m[1]));
    const secured = new Set([...body.matchAll(ENABLE_RLS)].map((m) => m[1]));
    for (const table of created) {
      if (!secured.has(table) && !REMEDIATED_TABLES.has(table)) {
        failures.push(
          `${entry.name}: CREATE TABLE ${table} without ENABLE ROW LEVEL SECURITY`,
        );
      }
    }
  }

  if (/CONCURRENTLY/i.test(body)) {
    const statements = body
      .split(";")
      .map((statement) => statement.trim())
      .filter(Boolean);
    const offending = statements.filter(
      (statement) => !/CONCURRENTLY/i.test(statement),
    );
    if (offending.length > 0) {
      failures.push(
        `${entry.name}: CONCURRENTLY cannot share a file with other statements ` +
          `(found: ${offending[0].split("\n")[0].slice(0, 60)}...)`,
      );
    }
  }
}

if (failures.length > 0) {
  console.error("Migration SQL check failed:");
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log("Migration SQL check passed: RLS coverage and CONCURRENTLY isolation.");
