import { assertNotProduction } from "./qa-db-guard";

const menus = [
  { id: "em-1", name: "ホテル・デラックスルーム 1泊", description: "Solaire系列のデラックスルーム 1泊", pricePoints: 30000, category: "lodging", status: "active", sortOrder: 1 },
  { id: "em-2", name: "ホテル・スタンダードルーム 1泊", description: "マニラ市内のスタンダードホテル 1泊", pricePoints: 15000, category: "lodging", status: "active", sortOrder: 2 },
  { id: "em-3", name: "ホテル・バックパッカー 1泊", description: "安宿 1泊", pricePoints: 5000, category: "lodging", status: "active", sortOrder: 3 },
  { id: "em-4", name: "食事券 2,000円相当", description: "現地レストランで利用可", pricePoints: 1500, category: "meal", status: "active", sortOrder: 4 },
  { id: "em-5", name: "食事券 1,000円相当", description: "現地レストランで利用可", pricePoints: 800, category: "meal", status: "active", sortOrder: 5 },
];

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set");
  assertNotProduction(databaseUrl);
  const { db } = await import("../src/lib/db");

  try {
    console.log("Seeding exchange menus...");
    for (const m of menus) {
      await db.exchangeMenu.upsert({
        where: { id: m.id },
        update: m,
        create: m,
      });
    }
    console.log("Exchange menus seeded successfully!");
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
