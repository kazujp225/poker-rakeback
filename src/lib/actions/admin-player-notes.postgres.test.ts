import { randomUUID } from "node:crypto"
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "@/generated/prisma/client"
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"

const bridge = vi.hoisted(() => ({ client: null as unknown as PrismaClient, actorId: "", role: "admin" }))
vi.mock("@/lib/db", () => ({ db: new Proxy({}, { get(_target, key) {
  const value = Reflect.get(bridge.client, key)
  return typeof value === "function" ? value.bind(bridge.client) : value
} }) }))
// Only the signed session is supplied; requireAdmin reads the real current account.
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: bridge.actorId, role: bridge.role } })) }))
import { getPlayerAdminNote, savePlayerAdminNote } from "./admin-player-notes"

const databaseUrl = process.env.PAYMENT_TEST_DATABASE_URL
const CONFLICT = "別の管理者がメモを更新しました。最新の内容を読み込んでから保存してください"
let client: PrismaClient
let playerId: string
const adminIds: string[] = []

describe.skipIf(!databaseUrl)("管理者メモの実DB保存", () => {
  beforeAll(async () => {
    const url = new URL(databaseUrl!)
    if (url.hostname !== "127.0.0.1" || url.port !== "5433" || url.username !== "poker" || !/^\/poker_rakeback_backend_test_[a-z0-9_]+$/.test(url.pathname)) throw new Error("Dedicated local backend database required")
    client = new PrismaClient({ adapter: new PrismaPg(databaseUrl!) })
    bridge.client = client
    for (const name of ["メモ管理者A", "メモ管理者B"]) {
      const id = `admin-note-${randomUUID()}`
      await client.admin.create({ data: { id, email: `${id}@example.invalid`, name, passwordHash: "unused" } })
      adminIds.push(id)
    }
  })
  beforeEach(async () => {
    bridge.role = "admin"
    bridge.actorId = adminIds[0]
    const key = `admin-note-player-${randomUUID()}`
    playerId = (await client.player.create({ data: { email: `${key}@example.invalid`, screenName: key, realNameAlpha: "QA PLAYER", passwordHash: "unused" } })).id
  })
  afterAll(async () => {
    if (client) {
      await client.admin.deleteMany({ where: { id: { in: adminIds } } })
      await client.$disconnect()
    }
  })

  test("未作成なら空のメモを返し、保存すると更新者と日時を記録する", async () => {
    expect(await getPlayerAdminNote(playerId)).toEqual({ success: true, data: { note: "", updatedAt: null, updatedByName: null } })
    const saved = await savePlayerAdminNote({ playerId, note: "次回渡航は12月予定\n電話で確認済み", expectedUpdatedAt: null })
    expect(saved).toMatchObject({ success: true, data: { note: "次回渡航は12月予定\n電話で確認済み", updatedByName: "メモ管理者A" } })
    expect(await getPlayerAdminNote(playerId)).toEqual(saved)
  })

  test("読み込み後に別の管理者が保存していたら上書きしない", async () => {
    const first = await savePlayerAdminNote({ playerId, note: "最初のメモ", expectedUpdatedAt: null })
    if (!first.success) throw new Error(first.error)
    bridge.actorId = adminIds[1]
    const second = await savePlayerAdminNote({ playerId, note: "Bのメモ", expectedUpdatedAt: first.data.updatedAt })
    expect(second).toMatchObject({ success: true, data: { note: "Bのメモ", updatedByName: "メモ管理者B" } })
    // A は古い更新日時のまま保存しようとする
    bridge.actorId = adminIds[0]
    expect(await savePlayerAdminNote({ playerId, note: "Aの古い編集", expectedUpdatedAt: first.data.updatedAt })).toEqual({ success: false, error: CONFLICT })
    expect(await savePlayerAdminNote({ playerId, note: "Aの新規作成", expectedUpdatedAt: null })).toEqual({ success: false, error: CONFLICT })
    expect((await client.playerAdminNote.findUnique({ where: { playerId } }))?.note).toBe("Bのメモ")
  })

  test("空にして保存でき、上限を超えるメモは保存しない", async () => {
    const first = await savePlayerAdminNote({ playerId, note: "消す予定", expectedUpdatedAt: null })
    if (!first.success) throw new Error(first.error)
    const cleared = await savePlayerAdminNote({ playerId, note: "", expectedUpdatedAt: first.data.updatedAt })
    expect(cleared).toMatchObject({ success: true, data: { note: "" } })
    if (!cleared.success) throw new Error(cleared.error)
    expect(await savePlayerAdminNote({ playerId, note: "あ".repeat(5001), expectedUpdatedAt: cleared.data.updatedAt })).toEqual({ success: false, error: "メモは5,000文字以内で入力してください" })
    await expect(client.playerAdminNote.update({ where: { playerId }, data: { note: "a".repeat(5001) } })).rejects.toThrow(/player_admin_notes_note_length_check/)
  })

  test("存在しないプレイヤーには保存しない", async () => {
    expect(await savePlayerAdminNote({ playerId: `missing-${randomUUID()}`, note: "x", expectedUpdatedAt: null })).toEqual({ success: false, error: "プレイヤーが見つかりません" })
  })

  test.each(["player", "shop_staff"])("%s は読み書きできない", async (role) => {
    bridge.role = role
    bridge.actorId = playerId
    expect((await getPlayerAdminNote(playerId)).success).toBe(false)
    expect((await savePlayerAdminNote({ playerId, note: "x", expectedUpdatedAt: null })).success).toBe(false)
    expect(await client.playerAdminNote.count({ where: { playerId } })).toBe(0)
  })
})
