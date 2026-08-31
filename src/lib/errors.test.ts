import { describe, expect, test } from "vitest"
import { Prisma } from "@/generated/prisma/client"
import { AppError, userFacingMessage } from "@/lib/errors"

function uniqueViolation(target: string[]) {
  return new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "7.10.0",
    meta: { target },
  })
}

describe("userFacingMessage", () => {
  test("部分ユニーク違反を業務メッセージへ翻訳する", () => {
    expect(userFacingMessage(uniqueViolation(["one_active_session_per_player"]), "x")).toBe(
      "既にアクティブなセッションがあります",
    )
    expect(userFacingMessage(uniqueViolation(["one_player_per_seat"]), "x")).toContain(
      "この席は別のプレイヤーが使用中です",
    )
    // 実際のインデックス名(prisma/migrations/20260828110000_missing_unique_constraints)と一致すること
    expect(userFacingMessage(uniqueViolation(["player_cards_roomId_cardNumber_key"]), "x")).toBe(
      "このカード番号は既に登録済みです",
    )
  })

  test("未知のユニーク違反でも制約名を漏らさない", () => {
    const message = userFacingMessage(uniqueViolation(["some_internal_idx"]), "x")

    expect(message).toBe("同じ内容が既に登録されています")
    expect(message).not.toContain("some_internal_idx")
  })

  test("Prismaの生エラーはfallbackへ落とす", () => {
    const error = new Prisma.PrismaClientKnownRequestError("Invalid `db.x` invocation", {
      code: "P2025",
      clientVersion: "7.10.0",
    })

    const message = userFacingMessage(error, "処理に失敗しました")

    expect(message).toBe("処理に失敗しました")
    expect(message).not.toContain("db.x")
  })

  test("AppErrorはそのまま表示する", () => {
    expect(userFacingMessage(new AppError("この席は使用中です"), "x")).toBe(
      "この席は使用中です",
    )
  })
})
