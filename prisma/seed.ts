import "dotenv/config"
import { PrismaClient } from "../src/generated/prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"
import bcrypt from "bcryptjs"

function createSeedClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set")
  }
  const adapter = new PrismaPg(connectionString)
  return new PrismaClient({ adapter })
}

const prisma = createSeedClient()

async function main() {
  const hash = (pw: string) => bcrypt.hashSync(pw, 12)
  const DEFAULT_PW = hash("password123")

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

  for (const r of rateData) {
    await prisma.rateOption.upsert({
      where: { roomId_label: { roomId: r.roomId, label: r.label } },
      update: {},
      create: r,
    })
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
        dateOfBirth: "1990-05-15",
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
        dateOfBirth: "1995-11-22",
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
        dateOfBirth: "1988-03-08",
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
        dateOfBirth: "2000-01-30",
        screenName: "new_player",
        registrationStage: "tier1",
      },
    }),
  ])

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

  console.info("Seed completed successfully")
}

main()
  .catch((e) => {
    console.error("Seed failed:", e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
