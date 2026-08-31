import "dotenv/config"
import { PrismaClient } from "../src/generated/prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"
import { assertNotProduction } from "../scripts/qa-db-guard"
import { hashPassword } from "../src/lib/auth/native-bcrypt"

function createSeedClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set")
  }
  assertNotProduction(connectionString)
  const adapter = new PrismaPg(connectionString)
  return new PrismaClient({ adapter })
}

const prisma = createSeedClient()

async function main() {
  const DEFAULT_PW = await hashPassword("password123", 12)

  // -----------------------------------------------------------------------
  // Countries
  // -----------------------------------------------------------------------
  const countries = await Promise.all([
    prisma.country.upsert({
      where: { code: "JP" },
      update: {},
      create: { id: "c-jp", code: "JP", name: "日本", timezone: "Asia/Tokyo", currencyCode: "JPY" },
    }),
    prisma.country.upsert({
      where: { code: "PH" },
      update: {},
      create: { id: "c-ph", code: "PH", name: "フィリピン", timezone: "Asia/Manila", currencyCode: "PHP" },
    }),
    prisma.country.upsert({
      where: { code: "KR" },
      update: {},
      create: { id: "c-kr", code: "KR", name: "韓国", timezone: "Asia/Seoul", currencyCode: "KRW" },
    }),
  ])

  const [jp, ph, kr] = countries

  // -----------------------------------------------------------------------
  // Poker Rooms
  // -----------------------------------------------------------------------
  const rooms = await Promise.all([
    prisma.pokerRoom.upsert({
      where: { id: "room-metro" },
      update: {},
      create: { id: "room-metro", countryId: ph.id, name: "Metro Card Club", address: "Makati, Manila" },
    }),
    prisma.pokerRoom.upsert({
      where: { id: "room-solaire" },
      update: {},
      create: { id: "room-solaire", countryId: ph.id, name: "Solaire Poker Room", address: "Parañaque, Manila" },
    }),
    prisma.pokerRoom.upsert({
      where: { id: "room-rwm" },
      update: {},
      create: { id: "room-rwm", countryId: ph.id, name: "Resorts World Manila", address: "Pasay, Manila" },
    }),
    prisma.pokerRoom.upsert({
      where: { id: "room-walkerhill" },
      update: {},
      create: { id: "room-walkerhill", countryId: kr.id, name: "Paradise Casino Walkerhill", address: "Seoul" },
    }),
  ])

  const [metro, solaire, rwm] = rooms

  // -----------------------------------------------------------------------
  // Tables
  // -----------------------------------------------------------------------
  const tableData = [
    { roomId: metro.id, name: "Table 1", sortOrder: 1 },
    { roomId: metro.id, name: "Table 2", sortOrder: 2 },
    { roomId: metro.id, name: "Table 3", sortOrder: 3 },
    { roomId: solaire.id, name: "Table A", sortOrder: 1 },
    { roomId: solaire.id, name: "Table B", sortOrder: 2 },
    { roomId: rwm.id, name: "Table 01", sortOrder: 1 },
  ]

  for (const t of tableData) {
    await prisma.pokerTable.upsert({
      where: { id: `table-${t.roomId}-${t.sortOrder}` },
      update: {},
      create: { id: `table-${t.roomId}-${t.sortOrder}`, ...t, seatCount: t.roomId === metro.id && t.sortOrder === 3 ? 11 : 9 },
    })
  }

  // -----------------------------------------------------------------------
  // Rate Options
  // -----------------------------------------------------------------------
  const rateData = [
    { roomId: metro.id, label: "1/2 NL", amountMinor: 200, currencyCode: "PHP", sortOrder: 1 },
    { roomId: metro.id, label: "2/5 NL", amountMinor: 500, currencyCode: "PHP", sortOrder: 2 },
    { roomId: metro.id, label: "5/10 NL", amountMinor: 1000, currencyCode: "PHP", sortOrder: 3 },
    { roomId: solaire.id, label: "1/2 NL", amountMinor: 200, currencyCode: "PHP", sortOrder: 1 },
    { roomId: solaire.id, label: "2/5 NL", amountMinor: 500, currencyCode: "PHP", sortOrder: 2 },
    { roomId: solaire.id, label: "5/10 NL", amountMinor: 1000, currencyCode: "PHP", sortOrder: 3 },
    { roomId: rwm.id, label: "1/2 NL", amountMinor: 200, currencyCode: "PHP", sortOrder: 1 },
    { roomId: rwm.id, label: "2/5 NL", amountMinor: 500, currencyCode: "PHP", sortOrder: 2 },
  ]

  // (roomId, label) の一意はアクティブ行だけの部分ユニークになったため、
  // upsert ではなく存在確認 + create にする。
  for (const r of rateData) {
    const existing = await prisma.rateOption.findFirst({
      where: { roomId: r.roomId, label: r.label },
      select: { id: true },
    })
    if (!existing) {
      await prisma.rateOption.create({ data: r })
    }
  }

  // -----------------------------------------------------------------------
  // Admin
  // -----------------------------------------------------------------------
  await prisma.admin.upsert({
    where: { email: "admin@example.com" },
    update: {},
    create: {
      id: "admin-ichiro",
      email: "admin@example.com",
      passwordHash: DEFAULT_PW,
      name: "管理者 一郎",
    },
  })

  // -----------------------------------------------------------------------
  // Shop Staff
  // -----------------------------------------------------------------------
  await Promise.all([
    prisma.shopStaff.upsert({
      where: { email: "staff@metrocard.ph" },
      update: {},
      create: {
        id: "staff-metro",
        email: "staff@metrocard.ph",
        passwordHash: DEFAULT_PW,
        name: "Juan (Metro)",
        roomId: metro.id,
        mustChangePassword: false,
      },
    }),
    prisma.shopStaff.upsert({
      where: { email: "staff@solaire.ph" },
      update: {},
      create: {
        id: "staff-solaire",
        email: "staff@solaire.ph",
        passwordHash: DEFAULT_PW,
        name: "Maria (Solaire)",
        roomId: solaire.id,
        mustChangePassword: false,
      },
    }),
    prisma.shopStaff.upsert({
      where: { email: "staff@rwm.ph" },
      update: {},
      create: {
        id: "staff-rwm",
        email: "staff@rwm.ph",
        passwordHash: DEFAULT_PW,
        name: "Pedro (RWM)",
        roomId: rwm.id,
        mustChangePassword: true,
      },
    }),
  ])

  // -----------------------------------------------------------------------
  // Store Products
  // -----------------------------------------------------------------------
  const storeProducts = [
    {
      id: "product-metro-set-meal",
      roomId: metro.id,
      name: "クラブハウス・セットミール",
      description: "メイン料理、サイド、ソフトドリンク付きの1名様用セット",
      pricePoints: 1200,
      category: "meal",
      stockQuantity: null,
      status: "active",
      sortOrder: 1,
      createdByStaffId: "staff-metro",
    },
    {
      id: "product-metro-drinks",
      roomId: metro.id,
      name: "ドリンクチケット（2杯）",
      description: "店内対象ドリンクから2杯を選べるチケット",
      pricePoints: 500,
      category: "meal",
      stockQuantity: null,
      status: "active",
      sortOrder: 2,
      createdByStaffId: "staff-metro",
    },
    {
      id: "product-metro-transfer",
      roomId: metro.id,
      name: "マカティ市内送迎（片道）",
      description: "店舗からマカティ市内のホテルまでの片道送迎",
      pricePoints: 3000,
      category: "other",
      stockQuantity: 10,
      status: "active",
      sortOrder: 3,
      createdByStaffId: "staff-metro",
    },
    {
      id: "product-solaire-deluxe-room",
      roomId: solaire.id,
      name: "デラックスルーム 1泊",
      description: "対象日のデラックスルーム1室・1泊分（空室状況による）",
      pricePoints: 30000,
      category: "lodging",
      stockQuantity: 5,
      status: "active",
      sortOrder: 1,
      createdByStaffId: "staff-solaire",
    },
    {
      id: "product-solaire-buffet",
      roomId: solaire.id,
      name: "ディナービュッフェ 1名様",
      description: "館内ビュッフェレストランのディナー利用券",
      pricePoints: 5000,
      category: "meal",
      stockQuantity: 20,
      status: "active",
      sortOrder: 2,
      createdByStaffId: "staff-solaire",
    },
    {
      id: "product-solaire-airport-transfer",
      roomId: solaire.id,
      name: "空港送迎（片道）",
      description: "ニノイ・アキノ国際空港とホテル間の片道送迎",
      pricePoints: 4000,
      category: "other",
      stockQuantity: 8,
      status: "active",
      sortOrder: 3,
      createdByStaffId: "staff-solaire",
    },
    {
      id: "product-rwm-standard-room",
      roomId: rwm.id,
      name: "スタンダードルーム 1泊",
      description: "ニューポート地区の対象ホテル・スタンダードルーム1泊分",
      pricePoints: 22000,
      category: "lodging",
      stockQuantity: 8,
      status: "active",
      sortOrder: 1,
      createdByStaffId: "staff-rwm",
    },
    {
      id: "product-rwm-breakfast",
      roomId: rwm.id,
      name: "朝食ビュッフェ 1名様",
      description: "対象ホテルレストランの朝食ビュッフェ利用券",
      pricePoints: 3000,
      category: "meal",
      stockQuantity: 20,
      status: "active",
      sortOrder: 2,
      createdByStaffId: "staff-rwm",
    },
    {
      id: "product-rwm-late-checkout",
      roomId: rwm.id,
      name: "レイトチェックアウト",
      description: "対象ホテルで午後2時まで滞在を延長できるサービス",
      pricePoints: 2500,
      category: "other",
      stockQuantity: 10,
      status: "active",
      sortOrder: 3,
      createdByStaffId: "staff-rwm",
    },
  ]

  for (const product of storeProducts) {
    const { id, ...data } = product
    await prisma.storeProduct.upsert({
      where: { id },
      update: data,
      create: product,
    })
  }

  // -----------------------------------------------------------------------
  // Players
  // -----------------------------------------------------------------------
  await Promise.all([
    prisma.player.upsert({
      where: { email: "taro@example.com" },
      update: {},
      create: {
        id: "p-taro",
        email: "taro@example.com",
        passwordHash: DEFAULT_PW,
        realNameAlpha: "TARO YAMADA",
        dateOfBirth: new Date("1990-05-15T00:00:00.000Z"),
        screenName: "taro_poker",
        phone: "090-1234-5678",
        registrationStage: "tier3",
      },
    }),
    prisma.player.upsert({
      where: { email: "hanako@example.com" },
      update: {},
      create: {
        id: "p-hanako",
        email: "hanako@example.com",
        passwordHash: DEFAULT_PW,
        realNameAlpha: "HANAKO SATO",
        dateOfBirth: new Date("1995-11-22T00:00:00.000Z"),
        screenName: "hanako_aces",
        registrationStage: "tier2_approved",
      },
    }),
    prisma.player.upsert({
      where: { email: "kenta@example.com" },
      update: {},
      create: {
        id: "p-kenta",
        email: "kenta@example.com",
        passwordHash: DEFAULT_PW,
        realNameAlpha: "KENTA SUZUKI",
        dateOfBirth: new Date("1988-03-08T00:00:00.000Z"),
        screenName: "kenta_bluff",
        registrationStage: "tier2_applied",
      },
    }),
    prisma.player.upsert({
      where: { email: "newbie@example.com" },
      update: {},
      create: {
        id: "p-newbie",
        email: "newbie@example.com",
        passwordHash: DEFAULT_PW,
        realNameAlpha: "ICHIRO TANAKA",
        dateOfBirth: new Date("2000-01-30T00:00:00.000Z"),
        screenName: "new_player",
        registrationStage: "tier1",
      },
    }),
  ])

  // QR会計をすぐ試せるデモ用残高
  await prisma.pointLedgerEntry.upsert({
    where: { id: "ledger-taro-demo-balance" },
    update: {},
    create: {
      id: "ledger-taro-demo-balance",
      playerId: "p-taro",
      entryType: "grant",
      pointsDelta: 50000,
      balanceAfter: 50000,
      status: "applied",
      approvedByActorType: "admin",
      approvedByActorId: "admin-ichiro",
      approvedAt: new Date(),
      effectiveAt: new Date(),
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      createdByActorType: "admin",
      createdByActorId: "admin-ichiro",
      note: "QR会計デモ用ポイント",
    },
  })

  // -----------------------------------------------------------------------
  // Campaigns & Point Rules
  // -----------------------------------------------------------------------
  const campaign = await prisma.campaign.upsert({
    where: { id: "campaign-basic" },
    update: {},
    create: {
      id: "campaign-basic",
      name: "基本キャンペーン",
      description: "通常稼働に対する標準付与",
      startDate: "2026-01-01",
      endDate: "2027-12-31",
      status: "active",
    },
  })

  await prisma.pointRule.upsert({
    where: { id: "rule-continuous-basic" },
    update: {},
    create: {
      id: "rule-continuous-basic",
      campaignId: campaign.id,
      type: "continuous",
      params: { minutesPerPoint: 6, pointsPerUnit: 1 },
      status: "active",
    },
  })

  // -----------------------------------------------------------------------
  // Exchange Rates
  // -----------------------------------------------------------------------
  await prisma.exchangeRate.upsert({
    where: { id: "er-php" },
    update: {},
    create: {
      id: "er-php",
      countryId: ph.id,
      currencyCode: "PHP",
      pointsPerCurrencyUnit: 1.5,
      effectiveFrom: new Date("2026-01-01"),
      createdByAdminId: "admin-seed",
    },
  })

  await prisma.exchangeRate.upsert({
    where: { id: "er-jpy" },
    update: {},
    create: {
      id: "er-jpy",
      countryId: jp.id,
      currencyCode: "JPY",
      pointsPerCurrencyUnit: 1,
      effectiveFrom: new Date("2026-01-01"),
      createdByAdminId: "admin-seed",
    },
  })

  // -----------------------------------------------------------------------
  // Content Sections (プレイヤーホーム/LPの表示枠マスタ)
  // 名称・並び順は管理画面から編集できる。ここでは初期の組み込み枠だけ用意する。
  // -----------------------------------------------------------------------
  const defaultSections = [
    { id: "csec_top_hero", key: "top_hero", label: "最上部（ヒーロー）", eyebrow: "KEY VISUAL", sortOrder: 0, isSystem: true },
    { id: "csec_sponsor", key: "sponsor", label: "スポンサー広告枠", eyebrow: "AD SPACE", sortOrder: 1, isSystem: false },
    { id: "csec_topics", key: "topics", label: "トピックス", eyebrow: "TOPICS", sortOrder: 2, isSystem: false },
    { id: "csec_event", key: "event", label: "イベント", eyebrow: "EVENT", sortOrder: 3, isSystem: false },
    { id: "csec_other", key: "other", label: "その他", eyebrow: "MORE", sortOrder: 4, isSystem: true },
  ]
  for (const section of defaultSections) {
    await prisma.contentSection.upsert({
      where: { key: section.key },
      update: {},
      create: { ...section, status: "active" },
    })
  }

  // -----------------------------------------------------------------------
  // Content Items (Promotions)
  // -----------------------------------------------------------------------
  await prisma.contentItem.upsert({
    where: { id: "promo-bokutotei" },
    update: {},
    create: {
      id: "promo-bokutotei",
      kind: "promo",
      title: "木兎邸のプロモ",
      summary: "木兎邸の稼働に対するスペシャルボーナス",
      body: "スプレッドシートで管理されている実績を集計表示するプロモです。",
      placement: "inline",
      status: "active",
      sortOrder: 1,
    },
  })

  // 新規環境では標準ルールを木兎邸プロモ専用として紐づける。
  // マイグレーションで既に専用キャンペーンが作成済みの場合は維持する。
  const linkedPromoCampaign = await prisma.campaign.findUnique({
    where: { promotionId: "promo-bokutotei" },
    select: { id: true },
  })
  if (!linkedPromoCampaign) {
    await prisma.campaign.update({
      where: { id: campaign.id },
      data: {
        promotionId: "promo-bokutotei",
        name: "木兎邸のプロモ",
        description: "コンテンツ管理で設定するプロモーションポイント",
      },
    })
  }

  console.info("Seed completed successfully")
}

main()
  .catch((e) => {
    console.error("Seed failed:", e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
