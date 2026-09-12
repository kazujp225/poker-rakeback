import { describe, expect, test, vi } from "vitest"
import { Prisma } from "@/generated/prisma/client"
import { actionErrorMessage, AppError, userFacingMessage } from "@/lib/errors"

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

test.each([
  new Prisma.PrismaClientInitializationError("private host / db credentials", "7.10.0"),
  new Prisma.PrismaClientUnknownRequestError("private SQL query", { clientVersion: "7.10.0" }),
  new TypeError("fetch failed for private endpoint"),
  Object.assign(new Error("connection refused at private host"), { code: "ECONNREFUSED" }),
])("legacy plain Error許可でも内部例外は公開しない (%s)", error => {
  expect(userFacingMessage(error, "処理に失敗しました", { allowPlainError: true })).toBe("処理に失敗しました")
})

describe("actionErrorMessage", () => {
  test("利用者向けに翻訳できない想定外の例外だけをログする", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(actionErrorMessage("scope", new AppError("残高不足"), "失敗")).toBe("残高不足")
    expect(actionErrorMessage("scope", new Error("入力不正"), "失敗", { allowPlainError: true })).toBe("入力不正")
    expect(spy).not.toHaveBeenCalled()

    const internal = new Prisma.PrismaClientKnownRequestError("db down", { code: "P1001", clientVersion: "7.10.0" })
    expect(actionErrorMessage("scope", internal, "失敗", { context: { actorId: "a1" } })).toBe("失敗")
    expect(spy).toHaveBeenCalledWith("[scope]", { actorId: "a1", error: internal })
    spy.mockRestore()
  })
})
