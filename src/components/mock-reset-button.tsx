"use client";

import { useState } from "react";
import { useAuth } from "@/lib/hooks/use-auth";
import { Button } from "./ui/button";
import { ConfirmModal } from "./ui/modal";

/**
 * ローカルキャッシュ（localStorage）をクリアしてログアウトする。
 * DB上のデータには影響しない。
 */
export function MockResetButton() {
  const { signOut } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="mt-3">
        <Button variant="danger" fullWidth onClick={() => setOpen(true)}>
          ログアウト
        </Button>
      </div>
      <ConfirmModal
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          setOpen(false);
          await signOut();
        }}
        title="ログアウトしますか？"
        description="ブラウザのローカルキャッシュがクリアされ、ホーム画面に戻ります。"
        confirmLabel="ログアウト"
        confirmVariant="danger"
      />
    </>
  );
}
