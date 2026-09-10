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

  test.each(["JSON", "image"])("%sのヘッダー受信後に本文が停止しても15秒で中断する", async (kind) => {
    let signal: AbortSignal | undefined;
    let finish: (() => void) | undefined;
    vi.stubGlobal("fetch", vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(kind === "JSON" ? '{"key":' : "partial image"));
          finish = () => controller.close();
          signal?.addEventListener("abort", () => controller.error(signal?.reason), { once: true });
        },
      });
      return Promise.resolve(new Response(body, { headers: { "Content-Type": kind === "JSON" ? "application/json" : "image/png" } }));
    }));
    const timedFetch = await customFetch();
    let result: unknown;
    const request = timedFetch("https://project.supabase.co/storage/v1/test")
      .then(response => kind === "JSON" ? response.json() : response.blob())
      .catch(error => { result = error; });
    await vi.advanceTimersByTimeAsync(14_999);
    expect(signal?.aborted).toBe(false);
    expect(result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    // Settle the original implementation too, so a failing regression does not
    // leave an unread, never-ending stream behind in the test runner.
    if (!signal?.aborted) finish?.();
    await request;
    expect(result).toMatchObject({ name: "SupabaseTimeoutError", code: "SUPABASE_REQUEST_TIMEOUT" });
    expect(vi.getTimerCount()).toBe(0);
  });

  test("正常なJSON本文は呼び出し元がそのまま読み取れ、応答属性も保持する", async () => {
    const response = new Response('{"ok":true}', { status: 201, statusText: "Created", headers: { "x-request-id": "qa-body" } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    const timedFetch = await customFetch();
    const actual = await timedFetch("https://project.supabase.co/storage/v1/test");
    expect(actual).toBe(response);
    expect(actual.status).toBe(201);
    expect(actual.statusText).toBe("Created");
    expect(actual.headers.get("x-request-id")).toBe("qa-body");
    expect(actual.bodyUsed).toBe(false);
    expect(await actual.json()).toEqual({ ok: true });
    expect(vi.getTimerCount()).toBe(0);
  });

  test("本文受信中のcaller abortは呼び出し側のreasonを保持する", async () => {
    const caller = new AbortController();
    const reason = new Error("caller cancelled body");
    vi.stubGlobal("fetch", vi.fn((_input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([1]));
        init?.signal?.addEventListener("abort", () => controller.error(init.signal?.reason), { once: true });
      },
    })))));
    const timedFetch = await customFetch();
    const request = timedFetch("https://project.supabase.co/storage/v1/test", { signal: caller.signal });
    const rejection = expect(request).rejects.toBe(reason);
    await vi.advanceTimersByTimeAsync(10);
    caller.abort(reason);
    await rejection;
    expect(vi.getTimerCount()).toBe(0);
  });

  test("本文の途中の通信エラーをtimeoutへ変換せずtimerを解除する", async () => {
    const reason = new TypeError("body connection reset");
    let fail: (() => void) | undefined;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([1]));
        fail = () => controller.error(reason);
      },
    }))));
    const timedFetch = await customFetch();
    const request = timedFetch("https://project.supabase.co/storage/v1/test");
    const rejection = expect(request).rejects.toBe(reason);
    await vi.advanceTimersByTimeAsync(10);
    fail?.();
    await rejection;
    expect(vi.getTimerCount()).toBe(0);
  });

  test.each([204, 304])("本文のない%s応答を保持してtimerを解除する", async status => {
    const response = new Response(null, { status });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    const timedFetch = await customFetch();
    expect(await timedFetch("https://project.supabase.co/storage/v1/test")).toBe(response);
    expect(response.body).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  test("正常な画像の複数chunkを欠損なく呼び出し側のblobへ渡す", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([0, 255, 128]));
        controller.enqueue(new Uint8Array([127, 13, 10]));
        controller.close();
      },
    }), { headers: { "Content-Type": "image/png" } })));
    const timedFetch = await customFetch();
    const response = await timedFetch("https://project.supabase.co/storage/v1/test");
    const blob = await response.blob();
    expect(blob.type).toBe("image/png");
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([0, 255, 128, 127, 13, 10]);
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
