import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const db = new PrismaClient({ adapter: new PrismaPg(process.env.DATABASE_URL!) });

async function main() {
  const player = await db.player.findFirst({ where: { email: "ryu121nosuke@gmail.com" } });
  if (!player) {
    console.error("ユーザーが見つかりません");
    process.exit(1);
  }
  console.log("Player:", player.id, player.screenName);

  // 最新の適用済みエントリを取得して現在残高を特定
  const latestEntry = await db.pointLedgerEntry.findFirst({
    where: {
      playerId: player.id,
      status: { in: ["approved", "applied"] },
    },
    orderBy: { createdAt: "desc" },
    select: { balanceAfter: true },
  });
  
  const currentBalance = latestEntry?.balanceAfter ?? 0;
  const pointsDelta = 50000;
  const newBalance = currentBalance + pointsDelta;

  await db.pointLedgerEntry.create({
    data: {
      playerId: player.id,
      entryType: "grant", // 稼働ポイントとして付与
      pointsDelta: pointsDelta,
      balanceAfter: newBalance,
      status: "applied",
      effectiveAt: new Date(),
      note: "テスト用ポイント付与（ポイント交換実験）",
    },
  });

  console.log(`50,000ポイント付与完了! (旧残高: ${currentBalance} -> 新残高: ${newBalance})`);
  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
