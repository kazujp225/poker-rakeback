"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMockStore } from "@/lib/mock-store/provider";
import { Button } from "./ui/button";
import { Alert } from "./ui/alert";
import { ConfirmModal } from "./ui/modal";
import { toast } from "./ui/toaster";

/**
 * 個人情報（メール/本名/電話/プレイヤーズカード番号）を含む全モックデータを
 * localStorage から削除し、初期シードに戻す破壊的操作のトリガ。
 */
export function MockResetButton() {
  const router = useRouter();
  const { resetAll } = useMockStore();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Alert tone="warning" title="モック環境の注意">
        このアプリはデモ用モックで、メール / 本名 / プレイヤーズカード番号などを
        ブラウザの localStorage に平文保存します。共有端末で使う場合は終了時に
        下のボタンでデータをリセットしてください。
      </Alert>
      <div className="mt-3">
        <Button variant="danger" fullWidth onClick={() => setOpen(true)}>
          モックデータをリセット（localStorage を初期化）
        </Button>
      </div>
      <ConfirmModal
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={() => {
          resetAll();
          setOpen(false);
          toast("モックデータをリセットしました", "info");
          router.push("/login");
        }}
        title="モックデータをリセットしますか？"
        description="localStorage に保存されている全データが削除され、初期シードに戻ります。ログアウトもされます。"
        confirmLabel="リセットする"
        confirmVariant="danger"
      />
    </>
  );
}
