/**
 * API レスポンスを検査して JSON を返す。
 *
 * res.ok を見ずに res.json() すると、401/403/500 が
 * 「データなし」として画面に出て失敗が見えなくなる。
 */
export async function fetchJson<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  const res = await fetch(input, init);
  if (!res.ok) {
    let message = "データの取得に失敗しました";
    try {
      const body = (await res.json()) as { error?: unknown };
      if (typeof body?.error === "string" && body.error) message = body.error;
    } catch {
      // JSON 以外のエラーボディは既定メッセージのまま扱う。
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}
