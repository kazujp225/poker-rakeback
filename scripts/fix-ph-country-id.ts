import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { assertNotProduction } from "./qa-db-guard";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set");
assertNotProduction(databaseUrl);
const db = new PrismaClient({ adapter: new PrismaPg(databaseUrl) });

// W-39③: countryId を持つ全テーブルを同一の更新対象に含める。
// poker_rooms / exchange_rates だけ更新すると promo_applications と
// player_availabilities が孤児になり、FK 追加が失敗する。
async function main() {
  // 1. フィリピンのID更新
  const oldPhId = "cmp51yxxf0000vh28mneiahgl";
  const newPhId = "c-ph";

  const oldPh = await db.country.findUnique({ where: { id: oldPhId } });
  if (oldPh) {
    console.log("Updating Philippines ID...");
    // 競合を避けるために古いcodeを書き換え
    await db.country.update({
      where: { id: oldPhId },
      data: { code: "P_" }
    });

    await db.country.create({
      data: {
        id: newPhId,
        code: "PH",
        name: oldPh.name,
        timezone: oldPh.timezone,
        currencyCode: oldPh.currencyCode,
        status: oldPh.status,
      }
    });

    await db.pokerRoom.updateMany({
      where: { countryId: oldPhId },
      data: { countryId: newPhId }
    });

    await db.exchangeRate.updateMany({
      where: { countryId: oldPhId },
      data: { countryId: newPhId }
    });

    await db.promoApplication.updateMany({
      where: { countryId: oldPhId },
      data: { countryId: newPhId }
    });

    await db.playerAvailability.updateMany({
      where: { countryId: oldPhId },
      data: { countryId: newPhId }
    });

    await db.country.delete({ where: { id: oldPhId } });
  }

  // 2. 韓国のID更新
  const oldKrId = "cmp51yxz40001vh288iafmrm1";
  const newKrId = "c-kr";
  const oldKr = await db.country.findUnique({ where: { id: oldKrId } });
  if (oldKr) {
    console.log("Updating Korea ID...");
    await db.country.update({
      where: { id: oldKrId },
      data: { code: "K_" }
    });

    await db.country.create({
      data: {
        id: newKrId,
        code: "KR",
        name: oldKr.name,
        timezone: oldKr.timezone,
        currencyCode: oldKr.currencyCode,
        status: oldKr.status,
      }
    });

    await db.pokerRoom.updateMany({
      where: { countryId: oldKrId },
      data: { countryId: newKrId }
    });

    await db.exchangeRate.updateMany({
      where: { countryId: oldKrId },
      data: { countryId: newKrId }
    });

    await db.promoApplication.updateMany({
      where: { countryId: oldKrId },
      data: { countryId: newKrId }
    });

    await db.playerAvailability.updateMany({
      where: { countryId: oldKrId },
      data: { countryId: newKrId }
    });

    await db.country.delete({ where: { id: oldKrId } });
  }

  // 3. 日本のID更新
  const oldJpId = "cmp51yxz40002vh28485m96oh";
  const newJpId = "c-jp";
  const oldJp = await db.country.findUnique({ where: { id: oldJpId } });
  if (oldJp) {
    console.log("Updating Japan ID...");
    await db.country.update({
      where: { id: oldJpId },
      data: { code: "J_" }
    });

    await db.country.create({
      data: {
        id: newJpId,
        code: "JP",
        name: oldJp.name,
        timezone: oldJp.timezone,
        currencyCode: oldJp.currencyCode,
        status: oldJp.status,
      }
    });

    await db.pokerRoom.updateMany({
      where: { countryId: oldJpId },
      data: { countryId: newJpId }
    });

    await db.exchangeRate.updateMany({
      where: { countryId: oldJpId },
      data: { countryId: newJpId }
    });

    await db.promoApplication.updateMany({
      where: { countryId: oldJpId },
      data: { countryId: newJpId }
    });

    await db.playerAvailability.updateMany({
      where: { countryId: oldJpId },
      data: { countryId: newJpId }
    });

    await db.country.delete({ where: { id: oldJpId } });
  }

  // 4. ryu121nosuke@gmail.com の PromoApplication に対する ShopApproval の再生成
  const player = await db.player.findFirst({ where: { email: "ryu121nosuke@gmail.com" } });
  if (player) {
    const app = await db.promoApplication.findFirst({
      where: { playerId: player.id },
      orderBy: { createdAt: "desc" }
    });

    if (app) {
      console.log("Re-generating shop approvals for player app...");
      // 既存のShopApprovalをクリア
      await db.shopApproval.deleteMany({
        where: { promoApplicationId: app.id }
      });

      // フィリピンのアクティブ店舗を取得
      const rooms = await db.pokerRoom.findMany({
        where: { countryId: "c-ph", status: "active" }
      });

      // 各店舗の承認待ちレコードを作成
      for (const room of rooms) {
        await db.shopApproval.create({
          data: {
            promoApplicationId: app.id,
            roomId: room.id,
            shopStatus: "pending"
          }
        });
      }
      console.log(`Generated ${rooms.length} shop approvals.`);
    }
  }

  console.log("All fixes done!");
  await db.$disconnect();
}

main().catch(console.error);
