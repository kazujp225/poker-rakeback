"use client";

import Link from "next/link";
import { useMockStore } from "@/lib/mock-store/provider";
import { Button } from "../ui/button";

export function RoleSwitcher() {
  const { state, signOut } = useMockStore();
  const { auth } = state;

  if (auth.role === null) {
    return (
      <div className="flex items-center gap-2">
        <Link href="/login"><Button variant="secondary" size="sm">ログイン</Button></Link>
        <Link href="/signup"><Button size="sm">新規登録</Button></Link>
      </div>
    );
  }

  let roleLabel = "";
  let name = "";
  if (auth.role === "player") {
    const player = state.players.find((p) => p.id === auth.playerId);
    roleLabel = "プレイヤー";
    name = player?.screenName ?? "-";
  } else if (auth.role === "admin") {
    roleLabel = "管理者";
    const admin = state.admins.find((a) => a.id === auth.adminId);
    name = admin?.name ?? "-";
  } else if (auth.role === "shop_staff") {
    roleLabel = "店舗スタッフ";
    const staff = state.shopStaffs.find((s) => s.id === auth.staffId);
    name = staff?.name ?? "-";
  }

  return (
    <div className="flex items-center gap-3">
      <div className="text-right">
        <div className="text-[11px] text-[#6B7280] leading-none">{roleLabel}</div>
        <div className="text-[13px] font-bold text-[#E5E7EB] leading-tight mt-0.5">{name}</div>
      </div>
      <Link href="/login"><Button variant="ghost" size="sm" onClick={signOut}>ログアウト</Button></Link>
    </div>
  );
}
