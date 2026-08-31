import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { assertNotProduction } from "./qa-db-guard";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set");
assertNotProduction(databaseUrl);
const db = new PrismaClient({ adapter: new PrismaPg(databaseUrl) });

const missing = [
  { id: "c-tw", code: "TW", name: "台湾",   timezone: "Asia/Taipei",       currencyCode: "TWD" },
  { id: "c-cn", code: "CN", name: "中国",   timezone: "Asia/Shanghai",     currencyCode: "CNY" },
  { id: "c-vn", code: "VN", name: "ベトナム", timezone: "Asia/Ho_Chi_Minh", currencyCode: "VND" },
];

async function main() {
  for (const c of missing) {
    const ex = await db.country.findFirst({ where: { code: c.code } });
    if (ex) { console.log("skip:", c.name); continue; }
    await db.country.create({ data: c });
    console.log("created:", c.name);
  }
  await db.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
