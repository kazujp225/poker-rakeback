"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { MockResetButton } from "@/components/mock-reset-button";
import { Modal } from "@/components/ui/modal";
import { FormRow, FieldLabel, Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useMockStore } from "@/lib/mock-store/provider";
import { useAuth } from "@/lib/hooks/use-auth";
import { changeShopStaffPassword } from "@/lib/actions/auth";
import { toast } from "@/components/ui/toaster";

const items = [
  { href: "/shop/players", label: "プレイヤー", description: "自店舗のプレイヤー検索・詳細" },
  { href: "/shop/point-approvals", label: "ポイント承認", description: "自店舗のセッションに紐づく付与を承認" },
  { href: "/shop/promo-approvals", label: "プロモ認証", description: "自店舗へのプロモ申請を確認・認証" },
  { href: "/shop/products", label: "商品管理", description: "QR会計で販売する商品・サービスを登録" },
  { href: "/shop/billing", label: "支払金額", description: "個人別+合計の支払金額（地域通貨）" },
  { href: "/shop/tables", label: "テーブルマスタ", description: "自店舗のテーブル編集" },
];

export default function ShopMorePage() {
  const { state } = useMockStore();
  const { user } = useAuth();
  const [pendingPromo, setPendingPromo] = useState(0);
  const [pendingPoints, setPendingPoints] = useState(0);

  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    fetch("/api/promo/shop-list")
      .then((res) => res.json())
      .then((data) => {
        if (data?.records) setPendingPromo(data.records.filter((r: { shopStatus: string }) => r.shopStatus === "pending").length);
      })
      .catch(() => {});
    fetch("/api/points/shop-pending")
      .then((res) => res.json())
      .then((data) => {
        if (data?.entries) setPendingPoints(data.entries.length);
      })
      .catch(() => {});
  }, []);

  const handlePasswordChange = () => {
    if (!user?.id) return;
    if (newPassword !== confirmPassword) {
      alert("新しいパスワードと確認用パスワードが一致しません");
      return;
    }

    startTransition(async () => {
      const formData = new FormData();
      formData.append("currentPassword", currentPassword);
      formData.append("newPassword", newPassword);

      const res = await changeShopStaffPassword(user.id, formData);
      if (res.success) {
        toast("パスワードを変更しました", "success");
        setChangePasswordOpen(false);
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      } else {
        alert(res.error || "パスワードの変更に失敗しました");
      }
    });
  };

  return (
    <PageContainer>
      <PageHeader title="その他" description="各種管理機能" />
      <div className="space-y-2">
        {items.map((it) => {
          const badge =
            it.href === "/shop/point-approvals" && pendingPoints > 0
              ? pendingPoints
              : it.href === "/shop/promo-approvals" && pendingPromo > 0
                ? pendingPromo
                : null;
          return (
            <Link key={it.href} href={it.href}>
              <Card className="!p-4 hover:bg-[#22262E] transition-colors">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-bold text-[15px] text-[#E5E7EB]">{it.label}</div>
                    <div className="text-[12px] text-[#6B7280] mt-0.5">{it.description}</div>
                  </div>
                  {badge !== null && (
                    <span className="text-[11px] font-bold bg-[#dc1e32] text-white rounded-full h-5 min-w-5 px-1.5 flex items-center justify-center">
                      {badge}
                    </span>
                  )}
                </div>
              </Card>
            </Link>
          );
        })}

        {/* パスワード変更ボタン */}
        <div onClick={() => setChangePasswordOpen(true)} className="cursor-pointer">
          <Card className="!p-4 hover:bg-[#22262E] transition-colors">
            <div>
              <div className="font-bold text-[15px] text-[#E5E7EB]">パスワード変更</div>
              <div className="text-[12px] text-[#6B7280] mt-0.5">ログインパスワードをいつでも変更できます</div>
            </div>
          </Card>
        </div>

      </div>

      <Modal
        open={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
        title="パスワード変更"
        footer={
          <>
            <Button variant="ghost" onClick={() => setChangePasswordOpen(false)}>
              キャンセル
            </Button>
            <Button onClick={handlePasswordChange} disabled={isPending}>
              {isPending ? "変更中..." : "変更する"}
            </Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>現在のパスワード</FieldLabel>
          <Input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            disabled={isPending}
          />
        </FormRow>
        <FormRow>
          <FieldLabel required>新しいパスワード</FieldLabel>
          <Input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            disabled={isPending}
          />
        </FormRow>
        <FormRow>
          <FieldLabel required>新しいパスワード（確認）</FieldLabel>
          <Input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            disabled={isPending}
          />
        </FormRow>
      </Modal>

      <div className="mt-8">
        <MockResetButton />
      </div>
    </PageContainer>
  );
}
