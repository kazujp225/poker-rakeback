import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const supabaseClient = vi.hoisted(() => ({ storage: { from: vi.fn() } }));
const createClientMock = vi.hoisted(() =>
  vi.fn((_url: string, _key: string, _options: unknown) => supabaseClient),
);

vi.mock("@supabase/supabase-js", () => ({
  createClient: createClientMock,
}));

const originalFetch = globalThis.fetch;

async function loadStorage() {
  vi.resetModules();
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-secret";
  return import("@/lib/supabase-storage");
}

async function customFetch(): Promise<typeof fetch> {
  const { getSupabaseAdmin } = await loadStorage();
  getSupabaseAdmin();
  const options = createClientMock.mock.calls.at(-1)?.[2] as {
    global?: { fetch?: typeof fetch };
  };
  if (!options.global?.fetch) throw new Error("custom fetch was not configured");
  return options.global.fetch;
}

beforeEach(() => {
  vi.useFakeTimers();
  createClientMock.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  globalThis.fetch = originalFetch;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});

describe("Supabase request timeout", () => {
  test("14,999msでは待機し、15,000msで専用timeout errorにする", async () => {
    let observedSignal: AbortSignal | undefined;
    vi.stubGlobal("fetch", vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      observedSignal = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        observedSignal?.addEventListener("abort", () => reject(observedSignal?.reason));
      });
    }));
    const fetchWithTimeout = await customFetch();

    const request = fetchWithTimeout("https://project.supabase.co/storage/v1/object/test");
    const rejection = expect(request).rejects.toMatchObject({
      name: "SupabaseTimeoutError",
      code: "SUPABASE_REQUEST_TIMEOUT",
    });
    await vi.advanceTimersByTimeAsync(14_999);
    expect(observedSignal?.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await rejection;
    expect(vi.getTimerCount()).toBe(0);
  });

  test("caller abort signalをtimeout signalと合成し、caller reasonを保持する", async () => {
    let observedSignal: AbortSignal | undefined;
    vi.stubGlobal("fetch", vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      observedSignal = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        observedSignal?.addEventListener("abort", () => reject(observedSignal?.reason));
      });
    }));
    const fetchWithTimeout = await customFetch();
    const controller = new AbortController();
    const callerReason = new Error("caller cancelled");

    const request = fetchWithTimeout("https://project.supabase.co/rest/v1/test", {
      signal: controller.signal,
    });
    expect(observedSignal).not.toBe(controller.signal);
    controller.abort(callerReason);

    await expect(request).rejects.toBe(callerReason);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("timeoutが先に成立した直後のcaller abortで分類を上書きしない", async () => {
    let observedSignal: AbortSignal | undefined;
    const controller = new AbortController();
    const callerReason = new Error("caller cancelled after timeout");
    vi.stubGlobal("fetch", vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      observedSignal = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        observedSignal?.addEventListener("abort", () => {
          controller.abort(callerReason);
          reject(observedSignal?.reason);
        });
      });
    }));
    const fetchWithTimeout = await customFetch();

    const request = fetchWithTimeout("https://project.supabase.co/storage/v1/test", {
      signal: controller.signal,
    });
    const rejection = expect(request).rejects.toMatchObject({
      name: "SupabaseTimeoutError",
      code: "SUPABASE_REQUEST_TIMEOUT",
    });
    await vi.advanceTimersByTimeAsync(15_000);

    await rejection;
    expect(controller.signal.reason).toBe(callerReason);
    expect(observedSignal?.reason).not.toBe(callerReason);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("成功時もtimeout timerをfinallyで解除する", async () => {
    const response = new Response("ok");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    const fetchWithTimeout = await customFetch();

    await expect(fetchWithTimeout("https://project.supabase.co/storage/v1/test"))
      .resolves.toBe(response);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("Supabase clientを1回だけ生成し、全API共通のglobal.fetchへ渡す", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const { getSupabaseAdmin } = await loadStorage();

    const first = getSupabaseAdmin();
    const second = getSupabaseAdmin();

    expect(first).toBe(second);
    expect(createClientMock).toHaveBeenCalledTimes(1);
    expect(createClientMock).toHaveBeenCalledWith(
      "https://project.supabase.co",
      "service-role-secret",
      expect.objectContaining({
        auth: { persistSession: false },
        global: { fetch: expect.any(Function) },
      }),
    );
  });

  test("direct・StorageUnknownError originalError・cause・Auth wrapperだけをtimeout認識する", async () => {
    vi.stubGlobal("fetch", vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      }),
    ));
    const storage = await loadStorage();
    storage.getSupabaseAdmin();
    const options = createClientMock.mock.calls.at(-1)?.[2] as {
      global: { fetch: typeof fetch };
    };
    const request = options.global.fetch("https://project.supabase.co/storage/v1/test");
    const capturedError = request.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(15_000);
    const timeout = await capturedError;
    if (!(timeout instanceof Error)) throw new Error("timeout error was not returned");

    expect(storage.isSupabaseTimeoutError(timeout)).toBe(true);
    expect(storage.isSupabaseTimeoutError({
      name: "StorageUnknownError",
      originalError: timeout,
    })).toBe(true);
    expect(storage.isSupabaseTimeoutError({ cause: timeout })).toBe(true);
    expect(storage.isSupabaseTimeoutError({
      name: "AuthRetryableFetchError",
      message: timeout.message,
    })).toBe(true);
    expect(storage.isSupabaseTimeoutError(new Error("request timed out"))).toBe(false);
    expect(storage.isSupabaseTimeoutError({ message: "SUPABASE_REQUEST_TIMEOUT plus detail" })).toBe(false);
  });
});
