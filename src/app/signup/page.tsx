"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FieldHelp, FieldLabel, FormRow, Input } from "@/components/ui/input";
import { PageContainer } from "@/components/ui/page";
import { useMockStore } from "@/lib/mock-store/provider";
import { toast } from "@/components/ui/toaster";
import { nanoid } from "nanoid";
import { z } from "zod";
import {
  flatten,
  zAlphaUpper,
  zEmail,
  zPassword,
  zScreenName,
} from "@/lib/validations/common";

const signupSchema = z.object({
  email: zEmail,
  realName: zAlphaUpper,
  screenName: zScreenName,
  password: zPassword,
});

export default function SignupPage() {
  const router = useRouter();
  const { signInAs, setState } = useMockStore();

  const [email, setEmail] = useState("");
  const [realName, setRealName] = useState("");
  const [screenName, setScreenName] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = signupSchema.safeParse({ email, realName, screenName, password });
    if (!parsed.success) {
      setErrors(flatten(parsed.error));
      return;
    }
    setErrors({});

    const id = `p-${nanoid(8)}`;
    setState((prev) => ({
      ...prev,
      players: [
        ...prev.players,
        {
          id,
          email,
          realNameAlpha: realName,
          screenName: screenName.trim(),
          status: "active",
          registrationStage: "tier1",
          createdAt: new Date().toISOString(),
        },
      ],
      auth: { role: "player", playerId: id },
    }));
    toast("登録しました（①仮登録）", "success");
    router.push("/player/home");
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f8f9fb]">
      <header className="bg-white border-b border-[#e7e7e7]">
        <div className="max-w-[560px] mx-auto px-4 h-14 flex items-center">
          <Link href="/" className="font-bold text-[16px] text-[#323232]">
            Poker Rakeback
          </Link>
        </div>
      </header>
      <PageContainer className="flex-1 max-w-[560px] mx-auto w-full">
        <div>
          <h1 className="text-[28px] font-bold mb-2">新規登録（①仮登録）</h1>
          <p className="text-[14px] text-[#595959] mb-6">
            プロモ利用前の第1段階の登録です。パスポート情報などはログイン後に追加できます。
          </p>
          <Card>
            <form onSubmit={onSubmit} noValidate>
              <FormRow>
                <FieldLabel required>メール</FieldLabel>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="taro@example.com"
                />
                {errors.email && <FieldHelp error>{errors.email}</FieldHelp>}
              </FormRow>

              <FormRow>
                <FieldLabel required>本名（アルファベット大文字）</FieldLabel>
                <Input
                  value={realName}
                  onChange={(e) => setRealName(e.target.value.toUpperCase())}
                  placeholder="TARO YAMADA"
                />
                {errors.realName ? (
                  <FieldHelp error>{errors.realName}</FieldHelp>
                ) : (
                  <FieldHelp>パスポート記載の英字と完全一致させてください</FieldHelp>
                )}
              </FormRow>

              <FormRow>
                <FieldLabel required>スクリーンネーム</FieldLabel>
                <Input
                  value={screenName}
                  onChange={(e) => setScreenName(e.target.value)}
                  placeholder="taro_poker"
                />
                {errors.screenName && <FieldHelp error>{errors.screenName}</FieldHelp>}
              </FormRow>

              <FormRow>
                <FieldLabel required>パスワード</FieldLabel>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="（モックなので適当でOK）"
                />
                {errors.password && <FieldHelp error>{errors.password}</FieldHelp>}
              </FormRow>

              <Button type="submit" fullWidth size="lg">
                登録する
              </Button>
            </form>
          </Card>

          <p className="text-[13px] text-[#595959] mt-6 text-center">
            既にアカウントをお持ちですか？{" "}
            <Link href="/login" className="text-[#2864f0] font-bold underline">
              ログイン
            </Link>
          </p>
        </div>
      </PageContainer>
    </div>
  );
}
