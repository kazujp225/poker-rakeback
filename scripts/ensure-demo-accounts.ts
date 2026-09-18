/**
 * /guide（使い方ガイド）に掲載しているお試しアカウントを、
 * 実行先のDBに「作成、または既存アカウントを使える状態に修復」する。
 *
 * 想定する用途:
 *   - 管理者アカウントが1つも無い環境で、最初の管理者を用意する
 *   - 店舗スタッフの mustChangePassword を解除して、そのままログインできるようにする
 *   - デモ用パスワードを、ガイド掲載の値に戻す
 *
 * 本番DBに対して実行することを前提にしているため、誤爆防止として
 * 環境変数 CONFIRM_DEMO_ACCOUNTS=yes を明示的に渡さないと動かない。
 * 既存データの削除は一切行わない（upsert のみ）。
 *
 * 使い方（Render のシェルなど、本番の環境変数が入った場所で実行する）:
 *   CONFIRM_DEMO_ACCOUNTS=yes npx tsx scripts/ensure-demo-accounts.ts
 *
 * 認証情報を変えたい場合は環境変数で上書きできる:
 *   DEMO_ADMIN_EMAIL / DEMO_ADMIN_PASSWORD
 *   DEMO_SHOP_EMAIL  / DEMO_SHOP_PASSWORD  / DEMO_SHOP_ROOM
 *   DEMO_PLAYER_EMAIL / DEMO_PLAYER_PASSWORD
 *
 * 対象を絞りたい場合:
 *   DEMO_TARGETS=admin,shop        （既定は admin,shop,player）
 */

import "dotenv/config"
import { PrismaClient } from "../src/generated/prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"
import { hashPassword } from "../src/lib/auth/native-bcrypt"

const CONFIRM = process.env.CONFIRM_DEMO_ACCOUNTS

const ADMIN_EMAIL = (process.env.DEMO_ADMIN_EMAIL ?? "admin@p.test").trim().toLowerCase()
const ADMIN_PASSWORD = process.env.DEMO_ADMIN_PASSWORD ?? "admin1234"
const SHOP_EMAIL = (process.env.DEMO_SHOP_EMAIL ?? "shop@p.test").trim().toLowerCase()
const SHOP_PASSWORD = process.env.DEMO_SHOP_PASSWORD ?? "shop1234"
const SHOP_ROOM = process.env.DEMO_SHOP_ROOM ?? ""
const PLAYER_EMAIL = (process.env.DEMO_PLAYER_EMAIL ?? "user@p.test").trim().toLowerCase()
const PLAYER_PASSWORD = process.env.DEMO_PLAYER_PASSWORD ?? "user1234"

const TARGETS = (process.env.DEMO_TARGETS ?? "admin,shop,player")
  .split(",")
  .map((t) => t.trim().toLowerCase())
  .filter(Boolean)

function requireConfirmation() {
  if (CONFIRM !== "yes") {
    console.error(
      [
        "このスクリプトは実行先のDBにログインアカウントを作成・更新します。",
        "意図した接続先か確認したうえで、次のように明示的に実行してください:",
        "",
        "  CONFIRM_DEMO_ACCOUNTS=yes npx tsx scripts/ensure-demo-accounts.ts",
        "",
      ].join("\n"),
    )
    process.exit(1)
  }
}

/** migration と同じく、pooler ではなく direct 接続を優先する。 */
function resolveConnectionString(): string {
  const direct = process.env.DIRECT_DATABASE_URL
  const primary = process.env.DATABASE_URL
  const chosen = direct || primary
  if (!chosen) throw new Error("DATABASE_URL (または DIRECT_DATABASE_URL) が設定されていません")
  return chosen
}

/** 接続先をパスワード抜きで表示し、取り違えに気づけるようにする。 */
function describeTarget(connectionString: string): string {
  try {
    const url = new URL(connectionString)
    return `${url.hostname}:${url.port || "5432"}${url.pathname}`
  } catch {
    return "(解析できない接続文字列)"
  }
}

async function main() {
  requireConfirmation()

  const connectionString = resolveConnectionString()
  console.log(`接続先: ${describeTarget(connectionString)}\n`)

  const prisma = new PrismaClient({ adapter: new PrismaPg(connectionString) })

  try {
    // ---------------------------------------------------------------- admin
    if (TARGETS.includes("admin")) {
      const passwordHash = await hashPassword(ADMIN_PASSWORD, 12)
      const existing = await prisma.admin.findUnique({ where: { email: ADMIN_EMAIL } })

      await prisma.admin.upsert({
        where: { email: ADMIN_EMAIL },
        update: { passwordHash, status: "active" },
        create: {
          email: ADMIN_EMAIL,
          passwordHash,
          name: "デモ管理者",
          status: "active",
        },
      })

      console.log(`[管理者]       ${existing ? "既存を更新" : "新規作成"}: ${ADMIN_EMAIL}`)
      console.log(`               パスワードを設定し、status=active にしました`)
    }

    // ------------------------------------------------------------ shopStaff
    if (TARGETS.includes("shop")) {
      const room = SHOP_ROOM
        ? await prisma.pokerRoom.findFirst({ where: { name: SHOP_ROOM } })
        : await prisma.pokerRoom.findFirst({ orderBy: { createdAt: "asc" } })

      if (!room) {
        console.log(
          `[店舗スタッフ] スキップ: 所属させるポーカールームがありません。` +
            `\n               先に管理画面の「国・ルーム管理」で店舗を1つ登録してください。`,
        )
      } else {
        const passwordHash = await hashPassword(SHOP_PASSWORD, 12)
        const existing = await prisma.shopStaff.findUnique({ where: { email: SHOP_EMAIL } })

        await prisma.shopStaff.upsert({
          where: { email: SHOP_EMAIL },
          update: {
            passwordHash,
            // 既定値が true のため、これを false にしないと
            // ログイン直後にパスワード変更を強制されて先に進めない。
            mustChangePassword: false,
            status: "active",
            // 所属店舗が消えている場合に備えて貼り直す。
            roomId: room.id,
          },
          create: {
            email: SHOP_EMAIL,
            passwordHash,
            name: "デモ店舗スタッフ",
            roomId: room.id,
            mustChangePassword: false,
            status: "active",
          },
        })

        console.log(`[店舗スタッフ] ${existing ? "既存を更新" : "新規作成"}: ${SHOP_EMAIL}`)
        console.log(`               所属店舗: ${room.name}`)
        console.log(`               mustChangePassword=false / status=active にしました`)
      }
    }

    // --------------------------------------------------------------- player
    if (TARGETS.includes("player")) {
      const passwordHash = await hashPassword(PLAYER_PASSWORD, 12)
      const existing = await prisma.player.findUnique({ where: { email: PLAYER_EMAIL } })

      await prisma.player.upsert({
        where: { email: PLAYER_EMAIL },
        update: { passwordHash, status: "active" },
        create: {
          email: PLAYER_EMAIL,
          passwordHash,
          realNameAlpha: "DEMO PLAYER",
          screenName: "demo_player",
          status: "active",
        },
      })

      console.log(`[プレイヤー]   ${existing ? "既存を更新" : "新規作成"}: ${PLAYER_EMAIL}`)
      console.log(`               パスワードを設定し、status=active にしました`)
    }

    console.log("\n完了しました。ログイン画面から確認してください。")
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((error) => {
  console.error("\n失敗しました:", error instanceof Error ? error.message : error)
  process.exitCode = 1
})
