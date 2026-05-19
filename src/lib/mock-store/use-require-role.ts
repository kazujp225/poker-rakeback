"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import type { Role } from "@/lib/types/role";

/**
 * NextAuth セッションの role が expected と一致しない場合にログインへ戻す。
 * admin は全ロールにアクセス可。
 */
export function useRequireRole(expected: Role) {
  const router = useRouter();
  const { data: session, status } = useSession();

  useEffect(() => {
    if (status === "loading") return;
    if (!session?.user) {
      router.replace("/login");
      return;
    }
    const role = (session.user as { role?: string }).role;
    if (role && role !== expected && role !== "admin") {
      router.replace("/login");
    }
  }, [session, status, expected, router]);
}
