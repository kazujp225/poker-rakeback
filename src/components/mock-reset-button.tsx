"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { useMockStore } from "@/lib/mock-store/provider";
import { Button } from "./ui/button";
import { ConfirmModal } from "./ui/modal";
import { toast } from "./ui/toaster";

/**
 * ローカルキャッシュ（localStorage）をクリアしてログアウトする。
 * DB上のデータには影響しない。
 */
export function MockResetButton() {
  const router = useRouter();
  const { resetAll } = useMockStore();
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="mt-3">
        <Button variant="danger" fullWidth onClick={() => setOpen(true)}>
          ログアウトしてキャッシュをクリア
        </Button>
      </div>
      <ConfirmModal
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          resetAll();
          setOpen(false);
          await signOut({ redirect: false });
          toast("ログアウトしました", "info");
          router.push("/login");
        }}
        title="ログアウトしますか？"
        description="ブラウザのローカルキャッシュがクリアされ、ログイン画面に戻ります。"
        confirmLabel="ログアウト"
        confirmVariant="danger"
      />
    </>
  );
}
