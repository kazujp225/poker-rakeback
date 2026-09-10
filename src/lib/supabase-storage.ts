import { createClient, SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_TIMEOUT_MS = 15_000;
const SUPABASE_TIMEOUT_MESSAGE = "[poker-rakeback:supabase-request-timeout]";
export const SUPABASE_TIMEOUT_USER_MESSAGE = "時間内に処理できませんでした";

export class SupabaseTimeoutError extends Error {
  readonly code = "SUPABASE_REQUEST_TIMEOUT";

  constructor() {
    super(SUPABASE_TIMEOUT_MESSAGE);
    this.name = "SupabaseTimeoutError";
  }
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(
    () => timeoutController.abort(new SupabaseTimeoutError()),
    SUPABASE_TIMEOUT_MS,
  );
  const callerSignal = init.signal;
  const signal = callerSignal
    ? AbortSignal.any([callerSignal, timeoutController.signal])
    : timeoutController.signal;

  try {
    const response = await globalThis.fetch(input, { ...init, signal });
    // This client is used for complete JSON/blob responses, not streaming.
    // fetch resolves at headers, before JSON/blob reads by the SDK. Keep the
    // deadline until the entire body arrives. Drain a clone so the SDK retains
    // the original Response (metadata and an unread body); discard each cloned
    // chunk rather than allocating another full-body arrayBuffer.
    const reader = response.clone().body?.getReader();
    try {
      if (reader) {
        while (!(await reader.read()).done) {
          // The original response retains the bytes for the SDK to consume.
        }
      }
    } finally {
      reader?.releaseLock();
    }
    return response;
  } catch (error) {
    if (signal.aborted) throw signal.reason ?? error;
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export function isSupabaseTimeoutError(error: unknown): boolean {
  const pending = [error];
  const seen = new Set<object>();

  while (pending.length > 0 && seen.size < 12) {
    const current = pending.pop();
    if (typeof current !== "object" || current === null || seen.has(current)) {
      continue;
    }
    seen.add(current);

    if (current instanceof SupabaseTimeoutError) return true;
    const wrapped = current as {
      name?: unknown;
      code?: unknown;
      message?: unknown;
      originalError?: unknown;
      cause?: unknown;
    };
    if (
      wrapped.name === "SupabaseTimeoutError" &&
      wrapped.code === "SUPABASE_REQUEST_TIMEOUT"
    ) {
      return true;
    }
    if (
      wrapped.name === "AuthRetryableFetchError" &&
      wrapped.message === SUPABASE_TIMEOUT_MESSAGE
    ) {
      return true;
    }

    pending.push(wrapped.originalError, wrapped.cause);
  }

  return false;
}

let _client: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (_client) return _client;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set"
    );
  }
  _client = createClient(url, serviceKey, {
    auth: { persistSession: false },
    global: { fetch: fetchWithTimeout },
  });
  return _client;
}

export const KYC_BUCKET = "kyc";

/**
 * アップロード済みオブジェクトの補償削除。
 *
 * DB 書き込みが失敗した経路でこれを呼ばないと、パスポート・航空券画像が
 * 孤児として永久に残る（PII の無期限保持）。ここでは例外を投げず、
 * 呼び出し側が処理継続の可否を決められるよう成功可否を返す。
 */
export async function removeStorageObjects(keys: Array<string | null | undefined>) {
  const targets = keys.filter((key): key is string => Boolean(key));
  if (targets.length === 0) return true;
  try {
    const { error } = await getSupabaseAdmin().storage.from(KYC_BUCKET).remove(targets);
    if (error) throw error;
    return true;
  } catch (error) {
    console.error("[supabase-storage] compensating remove failed", { targets, error });
    return false;
  }
}
