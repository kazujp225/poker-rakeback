/**
 * テスト用店舗アカウント4つを一括作成するスクリプト
 *
 * 使い方:
 *   npx dotenv-cli -- npx tsx scripts/create-test-accounts.ts
 */

import { nanoid } from "nanoid";
import { hashPassword } from "../src/lib/auth/native-bcrypt";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { assertNotProduction } from "./qa-db-guard";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  assertNotProduction(connectionString);

  // Use direct connection (port 5432) for scripts
  const directUrl = connectionString.replace(":6543/", ":5432/");
  assertNotProduction(directUrl);
  const adapter = new PrismaPg(directUrl);
  const prisma = new PrismaClient({ adapter });

  const accounts = [
    { email: "test-metro@poker-banana.com", name: "TestStaff Metro", roomName: "Metro Card Club" },
    { email: "test-solaire@poker-banana.com", name: "TestStaff Solaire", roomName: "Solaire Poker Room" },
    { email: "test-rwm@poker-banana.com", name: "TestStaff RWM", roomName: "Resorts World Manila" },
    { email: "test-walkerhill@poker-banana.com", name: "TestStaff Walkerhill", roomName: "Paradise Casino Walkerhill" },
  ];

  console.log("=== テスト用店舗アカウント作成 ===\n");

  for (const acc of accounts) {
    const room = await prisma.pokerRoom.findFirst({ where: { name: acc.roomName } });
    if (!room) {
      console.log(`SKIP: ${acc.roomName} が見つかりません`);
      continue;
    }

    const existing = await prisma.shopStaff.findUnique({ where: { email: acc.email } });
    if (existing) {
      console.log(`SKIP: ${acc.email} は既に存在します`);
      continue;
    }

    const password = nanoid(12);
    const passwordHash = await hashPassword(password, 12);

    await prisma.shopStaff.create({
      data: {
        email: acc.email,
        passwordHash,
        name: acc.name,
        roomId: room.id,
        mustChangePassword: true,
      },
    });

    console.log(`CREATED: ${acc.name}`);
    console.log(`  Email:    ${acc.email}`);
    console.log(`  Password: ${password}`);
    console.log(`  Room:     ${acc.roomName}`);
    console.log("");
  }

  await prisma.$disconnect();
  console.log("完了");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
