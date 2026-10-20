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
    callbacks, effects,
    reset() { states = []; refs = []; },
    begin() { stateIndex = 0; refIndex = 0; callbacks.length = 0; effects.length = 0; },
    useState<T>(initial: T) {
      const index = stateIndex++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (next: T | ((previous: T) => T)) => {
        states[index] = typeof next === "function" ? (next as (previous: T) => T)(states[index] as T) : next;
      }];
    },
    useRef<T>(initial: T) { const index = refIndex++; return refs[index] ??= { current: initial }; },
    useCallback<T extends Function>(callback: T) { callbacks.push(callback); return callback; },
    useEffect(effect: Function) { effects.push(effect); },
  };
});
const mocks = vi.hoisted(() => ({ read: vi.fn(), create: vi.fn(), save: vi.fn(), status: vi.fn(), remove: vi.fn(), reorder: vi.fn() }));
vi.mock("react", async () => ({
  ...await vi.importActual<typeof import("react")>("react"),
  useState: harness.useState, useRef: harness.useRef, useCallback: harness.useCallback,
  useEffect: harness.useEffect, useMemo: (calculate: () => unknown) => calculate(),
}));
vi.mock("@/lib/api/fetch-json", () => ({ fetchJson: mocks.read }));
vi.mock("@/lib/actions/store-products", () => ({
  adminCreateStoreProducts: mocks.create, adminSaveStoreProductGroup: mocks.save,
  adminUpdateStoreProductStatus: mocks.status, adminUpdateStoreProductGroupStatus: mocks.status,
  adminDeleteStoreProduct: mocks.remove, adminDeleteStoreProductGroup: mocks.remove,
  adminReorderStoreProducts: mocks.reorder,
}));
import AdminStoreProductsPage from "./page";

const product = { id: "product", name: "見える商品", description: null, category: "meal", pricePoints: 100, priceType: "fixed", stockQuantity: null, sortOrder: 1, status: "active", room: { id: "room", name: "店舗" } };
const data = { products: [product], rooms: [{ id: "room", name: "店舗", countryId: "JP", country: { name: "日本" } }] };
function render() { harness.begin(); return AdminStoreProductsPage(); }
function nodes(node: unknown): React.ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (!React.isValidElement<Record<string, unknown>>(node)) return [];
  return [node, ...Object.values(node.props).flatMap(nodes)];
}
function button(tree: unknown, label: string) {
  const found = nodes(tree).find((node) => node.props.children === label && typeof node.props.onClick === "function");
  if (!found) throw new Error(`missing button ${label}`);
  return found.props as { disabled?: boolean; onClick: () => unknown };
}
function deferred() {
  let resolve!: (value: typeof data) => void;
  const promise = new Promise<typeof data>((done) => { resolve = done; });
  return { promise, resolve };
}
async function mount() { render(); const cleanup = harness.effects[0]() as () => void; await vi.waitFor(() => expect(mocks.read).toHaveBeenCalled()); return cleanup; }
beforeEach(() => { harness.reset(); vi.resetAllMocks(); vi.stubGlobal("React", React); });
afterEach(() => { vi.unstubAllGlobals(); });

test("初回取得失敗は空一覧と区別し、再試行の正常0件だけを空一覧とする", async () => {
  mocks.read.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ products: [], rooms: [] });
  await mount();
  let tree = render();
  expect(JSON.stringify(tree)).toContain("商品を取得できませんでした");
  expect(JSON.stringify(tree)).not.toContain("条件に一致する商品はありません");
  expect(button(tree, "＋ 商品を追加").disabled).toBe(true);
  await button(tree, "再取得").onClick();
  tree = render();
  expect(JSON.stringify(tree)).toContain("条件に一致する商品はありません");
});

test("更新中と失敗後も取得済みカードを残し、変更操作を停止し、復旧後に再開する", async () => {
  const twoProducts = { ...data, products: [product, { ...product, id: "second", name: "別の商品", sortOrder: 2 }] };
  mocks.read.mockResolvedValueOnce(twoProducts);
  await mount();
  let tree = render();
  expect(button(tree, "編集").disabled).toBe(false);
  button(tree, "編集").onClick();
  button(tree, "公開を停止").onClick();
  button(tree, "削除").onClick();
  const update = deferred();
  mocks.read.mockReturnValueOnce(update.promise);
  const loading = (harness.callbacks[0] as () => Promise<void>)();
  tree = render();
  expect(JSON.stringify(tree)).toContain("見える商品");
  expect(JSON.stringify(tree)).toContain("更新中...");
  expect(button(tree, "編集").disabled).toBe(true);
  update.resolve(twoProducts);
  await loading;
  mocks.read.mockRejectedValueOnce(new Error("offline"));
  await (harness.callbacks[0] as () => Promise<void>)();
  tree = render();
  expect(JSON.stringify(tree)).toContain("最後に取得した商品を表示しています");
  expect(button(tree, "編集").disabled).toBe(true);
  expect(button(tree, "保存").disabled).toBe(true);
  await button(tree, "保存").onClick();
  await button(tree, "↓ 下へ").onClick();
  for (const title of ["商品を削除しますか？", "商品の公開を停止しますか？"]) {
    const modal = nodes(tree).find((node) => node.props.title === title)!;
    await (modal.props.onConfirm as () => Promise<void>)();
  }
  expect(mocks.remove).not.toHaveBeenCalled();
  expect(mocks.status).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.reorder).not.toHaveBeenCalled();
  mocks.read.mockResolvedValueOnce(data);
  await button(tree, "再取得").onClick();
  expect(button(render(), "編集").disabled).toBe(false);
});

test("逆順の応答とアンマウント後の応答で最新一覧を上書きしない", async () => {
  const old = deferred();
  mocks.read.mockReturnValueOnce(old.promise).mockResolvedValueOnce(data);
  const cleanup = await mount();
  await (harness.callbacks[0] as () => Promise<void>)();
  old.resolve({ products: [], rooms: [] });
  await Promise.resolve(); await Promise.resolve();
  expect(JSON.stringify(render())).toContain("見える商品");
  const pending = deferred();
  mocks.read.mockReturnValueOnce(pending.promise);
  const request = (harness.callbacks[0] as () => Promise<void>)();
  cleanup();
  pending.resolve({ products: [], rooms: [] });
  await request;
  expect(JSON.stringify(render())).toContain("見える商品");
});

test("取得失敗後の再描画前でも旧確認callbackで変更できず、復旧後も古い確認を再表示しない", async () => {
  const twoProducts = { ...data, products: [product, { ...product, id: "second", name: "別の商品", sortOrder: 2 }] };
  mocks.read.mockResolvedValueOnce(twoProducts);
  await mount();
  let tree = render();
  button(tree, "公開を停止").onClick();
  button(tree, "削除").onClick();
  button(tree, "編集").onClick();
  tree = render();
  const oldStatus = nodes(tree).find((node) => node.props.title === "商品の公開を停止しますか？")!.props.onConfirm as () => Promise<void>;
  const oldDelete = nodes(tree).find((node) => node.props.title === "商品を削除しますか？")!.props.onConfirm as () => Promise<void>;
  const oldSave = button(tree, "保存").onClick;
  const oldMove = button(tree, "↓ 下へ").onClick;
  const load = harness.callbacks[0] as () => Promise<void>;
  mocks.read.mockRejectedValueOnce(new Error("offline"));
  await load();
  // Keep callbacks from the last successful render: state updates have not rendered yet.
  await oldStatus(); await oldDelete(); await oldSave(); await oldMove();
  expect(mocks.status).not.toHaveBeenCalled();
  expect(mocks.remove).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.reorder).not.toHaveBeenCalled();
  mocks.read.mockResolvedValueOnce(twoProducts);
  await load();
  tree = render();
  for (const title of ["商品の公開を停止しますか？", "商品を削除しますか？"]) {
    expect(nodes(tree).find((node) => node.props.title === title)!.props.open).toBe(false);
  }
});
