"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useMockStore } from "./provider";
import type { Role } from "./types";

/**
 * auth.role が `expected` と一致しない場合にログインへ戻す共通フック。
 * `role === null`（未ログイン）はリダイレクトしないで UI 側で案内する余地を残す。
 */
export function useRequireRole(expected: Role) {
  const router = useRouter();
  const { state } = useMockStore();

  useEffect(() => {
    if (state.auth.role && state.auth.role !== expected) {
      router.replace("/login");
    }
  }, [state.auth.role, expected, router]);
}
