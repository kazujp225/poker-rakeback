import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); });

test("実HTTPとSupabase SDKで、ヘッダー後に停止した本文を15秒以内の期限で中断する", async () => {
  vi.resetModules();
  const paths: string[] = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const server = createServer((request, response) => {
    paths.push(request.url ?? "");
    request.resume();
    const body = JSON.stringify({ id: "qa", Key: "kyc/qa.png", user: { id: "qa" } });
    response.writeHead(200, { "Content-Type": "application/json" });
    response.write(body.slice(0, 1));
    // The old implementation finishes this body after its 15-second deadline.
    // A bounded fixture also ensures failed assertions cannot hang the runner.
    const timer = setTimeout(() => response.end(body.slice(1)), 16_000);
    timers.add(timer);
    response.once("close", () => { clearTimeout(timer); timers.delete(timer); });
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", `http://127.0.0.1:${port}`);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "qa-local-service-key");
  try {
    const { getSupabaseAdmin, isSupabaseTimeoutError } = await import("./supabase-storage");
    const client = getSupabaseAdmin();
    const results = await Promise.all([
      client.storage.from("kyc").upload("qa.png", new Uint8Array([1, 2, 3])),
      client.storage.from("kyc").download("qa.png"),
      client.storage.from("kyc").remove(["qa.png"]),
      client.auth.getUser("qa.test.token"),
      client.storage.from("kyc").createSignedUrl("qa.png", 60),
    ]);
    expect(paths).toHaveLength(5);
    expect(paths.some(path => path.startsWith("/auth/v1/user"))).toBe(true);
    expect(results.map(result => isSupabaseTimeoutError(result.error))).toEqual([true, true, true, true, true]);
  } finally {
    for (const timer of timers) clearTimeout(timer);
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}, 25_000);
