/**
 * W-44④: Storage に残った孤児オブジェクトを棚卸しする。
 *
 * DB が参照していないキーを列挙し、既定では削除しない（--dry-run が既定）。
 * 実削除は目視確認のうえ `--apply` を明示したときだけ行う。
 */
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { createClient } from "@supabase/supabase-js";
import { writeFileSync } from "node:fs";

const KYC_BUCKET = "kyc";
const LIST_PAGE_SIZE = 1000;
const DELETE_GRACE_MS = 24 * 60 * 60 * 1000;

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set");

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
}

const apply = process.argv.includes("--apply");
const db = new PrismaClient({ adapter: new PrismaPg(databaseUrl) });
const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function referencedKeys(): Promise<Set<string>> {
  const [promos, kycs, contentItems, pokerRooms, tournaments] = await Promise.all([
    db.promoApplication.findMany({
      select: { passportImageKey: true, flightTicketImageKey: true },
    }),
    db.kycVerification.findMany({
      select: { passportImageKey: true, selfieImageKey: true },
    }),
    db.contentItem.findMany({ select: { imageUrl: true } }),
    db.pokerRoom.findMany({ select: { imageUrl: true } }),
    db.tournament.findMany({ select: { imageUrl: true } }),
  ]);

  const keys = new Set<string>();
  for (const row of promos) {
    if (row.passportImageKey) keys.add(row.passportImageKey);
    if (row.flightTicketImageKey) keys.add(row.flightTicketImageKey);
  }
  for (const row of kycs) {
    if (row.passportImageKey) keys.add(row.passportImageKey);
    if (row.selfieImageKey) keys.add(row.selfieImageKey);
  }
  for (const row of [...contentItems, ...pokerRooms, ...tournaments]) {
    const key = contentStorageKey(row.imageUrl);
    if (key) keys.add(key);
  }
  return keys;
}

function contentStorageKey(imageUrl: string | null): string | null {
  if (!imageUrl?.startsWith("/api/content/image?")) return null;
  const key = new URLSearchParams(imageUrl.split("?", 2)[1]).get("key");
  return key?.startsWith("content/") ? key : null;
}

type StoredObject = { key: string; createdAt: number | null };

async function listStorageObjects(prefix: string): Promise<StoredObject[]> {
  const found: StoredObject[] = [];
  let offset = 0;
  for (;;) {
    const { data, error } = await supabase.storage
      .from(KYC_BUCKET)
      .list(prefix, { limit: LIST_PAGE_SIZE, offset });
    if (error) throw error;
    if (!data || data.length === 0) break;

    for (const entry of data) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      // id が無いエントリはディレクトリ扱い。
      if (entry.id === null) {
        found.push(...(await listStorageObjects(path)));
      } else {
        const createdAt = entry.created_at ? Date.parse(entry.created_at) : Number.NaN;
        found.push({ key: path, createdAt: Number.isFinite(createdAt) ? createdAt : null });
      }
    }
    if (data.length < LIST_PAGE_SIZE) break;
    offset += LIST_PAGE_SIZE;
  }
  return found;
}

async function main() {
  const referenced = await referencedKeys();
  const stored = await listStorageObjects("");
  const cutoff = Date.now() - DELETE_GRACE_MS;
  const orphans = stored.filter(
    (object) =>
      !referenced.has(object.key) &&
      object.createdAt !== null &&
      object.createdAt < cutoff,
  );
  const protectedRecentOrUnknown = stored.filter(
    (object) =>
      !referenced.has(object.key) &&
      (object.createdAt === null || object.createdAt >= cutoff),
  );

  console.log(`referenced: ${referenced.size}`);
  console.log(`stored: ${stored.length}`);
  console.log(`orphans: ${orphans.length}`);
  console.log(`protected (newer than 24h or timestamp unknown): ${protectedRecentOrUnknown.length}`);
  for (const object of orphans) console.log(`  ${object.key}`);

  if (!apply) {
    console.log("\ndry-run (既定)。削除するには --apply を付けて実行してください。");
    return;
  }

  const backupPath = `kyc-orphan-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  writeFileSync(
    backupPath,
    JSON.stringify(
      {
        createdAt: new Date().toISOString(),
        bucket: KYC_BUCKET,
        graceHours: DELETE_GRACE_MS / (60 * 60 * 1000),
        objects: orphans,
      },
      null,
      2,
    ),
    { encoding: "utf8", mode: 0o600 },
  );
  console.log(`backup manifest: ${backupPath}`);

  for (let index = 0; index < orphans.length; index += 100) {
    // 棚卸し後にDB参照が追加される競合を避け、削除直前にも再確認する。
    const currentReferences = await referencedKeys();
    const chunk = orphans
      .slice(index, index + 100)
      .map((object) => object.key)
      .filter((key) => !currentReferences.has(key));
    if (chunk.length === 0) continue;
    const { error } = await supabase.storage.from(KYC_BUCKET).remove(chunk);
    if (error) throw error;
    console.log(`removed ${chunk.length}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
