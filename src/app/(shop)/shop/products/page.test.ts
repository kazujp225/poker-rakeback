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
const mocks = vi.hoisted(() => ({ read: vi.fn(), create: vi.fn(), save: vi.fn(), status: vi.fn(), remove: vi.fn(), session: { user: { id: "A", role: "shop_staff", scopeId: "roomA" } } }));
vi.mock("react", async () => ({
  ...await vi.importActual<typeof import("react")>("react"),
  useState: harness.useState, useRef: harness.useRef, useCallback: harness.useCallback,
  useEffect: harness.useEffect, useMemo: (calculate: () => unknown) => calculate(),
}));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: mocks.session, status: "authenticated" }) }));
vi.mock("@/lib/actions/store-products", () => ({ getStoreProducts: mocks.read, createStoreProduct: mocks.create, updateStoreProduct: mocks.save, updateStoreProductStatus: mocks.status, deleteStoreProduct: mocks.remove }));
import ShopProductsPage from "./page";
const product = { id: "product", name: "商品A", description: null, category: "meal", pricePoints: 100, priceType: "fixed", stockQuantity: null, sortOrder: 1, status: "active" };
function render() { harness.begin(); return ShopProductsPage(); }
function nodes(node: unknown): React.ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (!React.isValidElement<Record<string, unknown>>(node)) return [];
  return [node, ...Object.values(node.props).flatMap(nodes)];
}
function button(tree: unknown, label: string) {
  const found = nodes(tree).find(node => node.props.children === label && typeof node.props.onClick === "function");
  if (!found) throw new Error(`missing button ${label}`);
  return found.props as { disabled?: boolean; onClick: () => unknown };
}
beforeEach(() => { harness.reset(); vi.resetAllMocks(); mocks.session.user.id = "A"; mocks.session.user.scopeId = "roomA"; vi.stubGlobal("React", React); });
afterEach(() => { vi.unstubAllGlobals(); });

test("旧店舗の保存完了が新店舗の読込と編集中フォームに干渉しない", async () => {
  mocks.read.mockResolvedValue([product]);
  render();
  const oldLoad = harness.callbacks[0] as () => Promise<void>;
  const cleanup = harness.effects[0]() as () => void;
  await vi.waitFor(() => expect(mocks.read).toHaveBeenCalledTimes(1));
  button(render(), "編集").onClick();
  let resolve!: (value: { success: boolean }) => void;
  mocks.save.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  const saving = button(render(), "保存").onClick() as Promise<void>;
  expect(mocks.save).toHaveBeenCalledTimes(1);
  cleanup();
  mocks.session.user.id = "B"; mocks.session.user.scopeId = "roomB";
  mocks.read.mockResolvedValue([{ ...product, id: "B-product", name: "商品B" }]);
  render(); harness.effects[0]();
  await vi.waitFor(() => expect(mocks.read).toHaveBeenCalledTimes(2));
  button(render(), "編集").onClick();
  await oldLoad();
  expect(mocks.read).toHaveBeenCalledTimes(2);
  resolve({ success: true }); await saving;
  const tree = render();
  expect(mocks.read).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(tree)).toContain("商品B");
  expect(button(tree, "再取得").disabled).toBe(false);
  const modal = nodes(tree).find(node => node.props.title === "商品を編集");
  expect(modal?.props.open).toBe(true);
  expect(button(tree, "保存").disabled).toBe(false);
});
