import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as React from "react";

const harness = vi.hoisted(() => {
  let states: unknown[] = [];
  let refs: { current: unknown }[] = [];
  let stateIndex = 0;
  let refIndex = 0;
  const callbacks: Function[] = [];
  const effects: Function[] = [];
  return {
    callbacks,
    effects,
    reset() { states = []; refs = []; },
    begin() { stateIndex = 0; refIndex = 0; callbacks.length = 0; effects.length = 0; },
    state(index: number) { return states[index]; },
    useState<T>(initial: T) {
      const index = stateIndex++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (next: T) => { states[index] = next; }];
    },
    useRef<T>(initial: T) {
      const index = refIndex++;
      return refs[index] ??= { current: initial };
    },
    useCallback<T extends Function>(callback: T) { callbacks.push(callback); return callback; },
    useEffect(effect: Function) { effects.push(effect); },
  };
});
const auth = vi.hoisted(() => ({ user: { id: "staff-a", role: "shop_staff", scopeId: "room-a" } }));
vi.mock("react", async () => ({
  ...await vi.importActual<typeof import("react")>("react"),
  useState: harness.useState, useRef: harness.useRef, useCallback: harness.useCallback,
  useEffect: harness.useEffect, useTransition: () => [false, vi.fn()],
}));
vi.mock("next-auth/react", () => ({ useSession: () => ({ status: "authenticated", data: auth }) }));
vi.mock("@/lib/actions/sessions", () => ({
  getRoomFloorStatus: vi.fn(), staffForceBreak: vi.fn(), staffForceResume: vi.fn(),
  staffForceEnd: vi.fn(), staffTransferSeat: vi.fn(), addSeatToTable: vi.fn(), removeSeatFromTable: vi.fn(),
}));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
import ShopDashboardPage from "./page";

function renderReader() {
  harness.begin();
  ShopDashboardPage();
  return harness.callbacks[0] as () => Promise<boolean>;
}
function deferred() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => { resolve = done; });
  return { promise, resolve };
}
beforeEach(() => {
  harness.reset();
  auth.user = { id: "staff-a", role: "shop_staff", scopeId: "room-a" };
  vi.stubGlobal("React", React);
  vi.stubGlobal("document", { hidden: false });
});
afterEach(() => { vi.unstubAllGlobals(); });

test("遅い初回取得が手動更新後の座席を上書きしない", async () => {
  const first = deferred();
  vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce(Response.json({ tables: ["new"] })));
  const read = renderReader();
  const oldRequest = read();
  expect(await read()).toBe(true);
  first.resolve(Response.json({ tables: ["old"] }));
  expect(await oldRequest).toBe(false);
  expect(harness.state(0)).toEqual(["new"]);
});

test("スタッフと店舗が変わった後に旧店舗の応答を適用しない", async () => {
  const first = deferred();
  vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce(Response.json({ tables: ["room-b"] })));
  const oldReader = renderReader();
  const oldRequest = oldReader();
  auth.user = { id: "staff-b", role: "shop_staff", scopeId: "room-b" };
  const currentReader = renderReader();
  first.resolve(Response.json({ tables: ["room-a"] }));
  expect(await oldRequest).toBe(false);
  expect(harness.state(0)).toEqual([]);
  expect(harness.state(2)).toBe(true);
  expect(await oldReader()).toBe(false);
  expect(await currentReader()).toBe(true);
  expect(harness.state(0)).toEqual(["room-b"]);
});

test("古い失敗応答で最新取得中のloadingを解除せず、最新取得失敗後は再試行できる", async () => {
  const old = deferred();
  const current = deferred();
  vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise)
    .mockResolvedValueOnce(Response.json({ tables: ["recovered"] })));
  const read = renderReader();
  const oldRequest = read();
  const currentRequest = read();
  old.resolve(new Response(null, { status: 500 }));
  expect(await oldRequest).toBe(false);
  expect(harness.state(2)).toBe(true);
  current.resolve(new Response(null, { status: 500 }));
  expect(await currentRequest).toBe(false);
  expect(harness.state(2)).toBe(false);
  expect(await read()).toBe(true);
  expect(harness.state(0)).toEqual(["recovered"]);
});

test("owner変更のeffect実行前から旧座席表と操作モーダルを描画しない", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ tables: [] })));
  expect(await renderReader()()).toBe(true);
  auth.user = { id: "staff-b", role: "shop_staff", scopeId: "room-b" };
  harness.begin();
  const tree = ShopDashboardPage();
  expect(JSON.stringify(tree)).toContain("loading");
  expect(JSON.stringify(tree)).not.toContain("floor_title");
  expect(harness.state(10)).toBe("staff-a:room-a");
});

test("手動取得より後に開始したpollの結果を、遅い手動応答で上書きしない", async () => {
  const manual = deferred();
  vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(manual.promise).mockResolvedValueOnce(Response.json({ tables: ["poll-new"] })));
  let poll!: () => Promise<void>;
  vi.stubGlobal("setInterval", (callback: () => Promise<void>) => { poll = callback; return 1; });
  const read = renderReader();
  harness.effects[3]();
  const oldRequest = read();
  await poll();
  expect(harness.state(2)).toBe(false);
  manual.resolve(Response.json({ tables: ["manual-old"] }));
  expect(await oldRequest).toBe(false);
  expect(harness.state(0)).toEqual(["poll-new"]);
});

test("初回取得失敗を空席と表示せず、エラーから再取得できる", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValueOnce(Response.json({ tables: [] })));
  expect(await renderReader()()).toBe(false);
  harness.begin();
  const tree = ShopDashboardPage();
  expect(JSON.stringify(tree)).toContain("座席状況を取得できませんでした");
  expect(JSON.stringify(tree)).toContain("再取得");
  expect(JSON.stringify(tree)).not.toContain("empty_seat");
  expect(await (harness.callbacks[0] as () => Promise<boolean>)()).toBe(true);
  expect(harness.state(10)).toBe("staff-a:room-a");
  expect(harness.state(11)).toBeNull();
});
