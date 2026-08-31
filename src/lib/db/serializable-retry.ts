/**
 * 直列化衝突 (P2034 / 40001 / 40P01) を有限回リトライする共通ヘルパー。
 *
 * 同一プレイヤーへ同時に書き込む経路（承認・付与・稼働終了）は
 * 衝突が起こりうるため、呼び出し側ごとにリトライを書き分けない。
 */
export const SERIALIZABLE_RETRY_COUNT = 3;

function isSerializationFailure(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: unknown }).code;
  return code === "P2034" || code === "40001" || code === "40P01";
}

export async function withSerializableRetry<T>(
  operation: () => Promise<T>,
  retries = SERIALIZABLE_RETRY_COUNT,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      if (!isSerializationFailure(error)) throw error;
      lastError = error;
    }
  }
  throw lastError;
}
