import { AppError } from "@/lib/errors";

// 台帳の balanceAfter は PostgreSQL integer。負債残高も保持するため負数を許す。
export const MAX_POINT_BALANCE = 2_147_483_647;

export function assertPointBalanceRange(balance: number): void {
  if (!Number.isSafeInteger(balance) || balance > MAX_POINT_BALANCE) {
    throw new AppError("ポイント残高が上限を超えています");
  }
  if (balance < -2_147_483_648) {
    throw new AppError("ポイント残高が下限を下回っています");
  }
}
