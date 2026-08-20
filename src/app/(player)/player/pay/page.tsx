"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import QRCode from "qrcode";
import {
  createPlayerPaymentCode,
  getMyPaymentCodeStatus,
  getPlayerWallet,
} from "@/lib/actions/point-payments";
import { toast } from "@/components/ui/toaster";
import {
  BORDER,
  INK,
  PINK,
  SURFACE_MUTED,
  headingEn,
} from "@/lib/theme";

type Wallet = {
  balance: number;
  player: {
    screenName: string;
  };
  products: {
    id: string;
    name: string;
    description: string | null;
    pricePoints: number;
    category: string;
    stockQuantity: number | null;
    room: {
      id: string;
      name: string;
    };
  }[];
  purchases: {
    id: string;
    productName: string;
    productCategory: string;
    pointsUsed: number;
    status: string;
    purchasedAt: string | Date;
    room: {
      id: string;
      name: string;
    };
  }[];
};
type PaymentCode = {
  token: string;
  shortCode: string;
  expiresAt: string | Date;
  playerName: string;
  balance: number;
};

type DisplayPaymentCode = PaymentCode & {
  qrDataUrl: string;
};

const QR_LIFETIME_SECONDS = 180;

const CATEGORY_LABELS: Record<string, string> = {
  lodging: "宿泊",
  meal: "食事",
  other: "その他",
};

function secondsUntil(value: string | Date): number {
  return Math.max(
    0,
    Math.ceil((new Date(value).getTime() - Date.now()) / 1000),
  );
}

function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function formatShortCode(value: string): string {
  const compact = value.replace(/\s/g, "");
  return compact.length === 8
    ? `${compact.slice(0, 4)} ${compact.slice(4)}`
    : compact;
}

function formatJst(value: string | Date): string {
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function LoadingView() {
  return (
    <div
      className="flex min-h-screen items-center justify-center"
      style={{ background: "#0B0E11", color: INK }}
    >
      <div
        className="h-8 w-8 animate-spin rounded-full border-4 border-t-transparent"
        style={{ borderColor: `${PINK} transparent transparent transparent` }}
      />
    </div>
  );
}

export default function PlayerPayPage() {
  const { data: sessionData, status: sessionStatus } = useSession();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [paymentCode, setPaymentCode] =
    useState<DisplayPaymentCode | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(
    QR_LIFETIME_SECONDS,
  );
  const [walletLoading, setWalletLoading] = useState(true);
  const [codeLoading, setCodeLoading] = useState(true);
  const [walletError, setWalletError] = useState("");
  const [codeError, setCodeError] = useState("");
  const walletRequestRef = useRef(false);
  const codeRequestRef = useRef(false);
  const codeStatusRequestRef = useRef(false);
  const autoRefreshedTokenRef = useRef<string | null>(null);

  const role = sessionData?.user?.role;
  const playerId = sessionData?.user?.id;

  const loadWallet = useCallback(async (showLoading = false) => {
    if (walletRequestRef.current) return;
    walletRequestRef.current = true;
    if (showLoading) setWalletLoading(true);
    try {
      const nextWallet = (await getPlayerWallet()) as Wallet;
      setWallet(nextWallet);
      setWalletError("");
    } catch {
      setWalletError("残高と利用履歴を読み込めませんでした。");
    } finally {
      walletRequestRef.current = false;
      setWalletLoading(false);
    }
  }, []);

  const issuePaymentCode = useCallback(async () => {
    if (codeRequestRef.current) return;
    codeRequestRef.current = true;
    setCodeLoading(true);
    setCodeError("");

    try {
      const result = await createPlayerPaymentCode();
      if (!result.success) {
        setCodeError(result.error);
        return;
      }

      const data = result.data as PaymentCode;
      const qrDataUrl = await QRCode.toDataURL(data.token, {
        width: 720,
        margin: 2,
        errorCorrectionLevel: "M",
        color: {
          dark: "#0B0E11",
          light: "#FFFFFF",
        },
      });

      setRemainingSeconds(secondsUntil(data.expiresAt));
      setPaymentCode({ ...data, qrDataUrl });
      setWallet((current) =>
        current ? { ...current, balance: data.balance } : current,
      );
    } catch {
      setCodeError("決済用QRを発行できませんでした。");
    } finally {
      codeRequestRef.current = false;
      setCodeLoading(false);
    }
  }, []);

  useEffect(() => {
    if (
      sessionStatus !== "authenticated" ||
      role !== "player" ||
      !playerId
    ) {
      if (sessionStatus !== "loading") setWalletLoading(false);
      return;
    }

    void loadWallet(true);
    void issuePaymentCode();
  }, [
    issuePaymentCode,
    loadWallet,
    playerId,
    role,
    sessionStatus,
  ]);

  useEffect(() => {
    if (!paymentCode) return;

    const updateCountdown = () => {
      const next = secondsUntil(paymentCode.expiresAt);
      setRemainingSeconds(next);

      if (
        next === 0 &&
        autoRefreshedTokenRef.current !== paymentCode.token
      ) {
        autoRefreshedTokenRef.current = paymentCode.token;
        void issuePaymentCode();
      }
    };

    updateCountdown();
    const timer = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [issuePaymentCode, paymentCode]);

  const [acquiredProduct, setAcquiredProduct] = useState<{
    name: string;
    points: number;
  } | null>(null);

  useEffect(() => {
    if (
      sessionStatus !== "authenticated" ||
      role !== "player" ||
      !paymentCode
    ) {
      return;
    }

    const token = paymentCode.token;
    const checkStatus = async () => {
      if (codeStatusRequestRef.current || document.visibilityState !== "visible") {
        return;
      }
      codeStatusRequestRef.current = true;
      try {
        const result = await getMyPaymentCodeStatus(token);
        if (
          result.success &&
          result.data.status === "used" &&
          autoRefreshedTokenRef.current !== token
        ) {
          autoRefreshedTokenRef.current = token;
          const productName = result.data.productName || "商品";
          const pointsUsed = result.data.pointsUsed || 0;
          setAcquiredProduct({ name: productName, points: pointsUsed });
          setPaymentCode((current) =>
            current?.token === token ? null : current,
          );
          await Promise.all([issuePaymentCode(), loadWallet()]);
        }
      } finally {
        codeStatusRequestRef.current = false;
      }
    };

    const timer = window.setInterval(() => void checkStatus(), 2_500);
    return () => window.clearInterval(timer);
  }, [
    issuePaymentCode,
    loadWallet,
    paymentCode,
    role,
    sessionStatus,
  ]);

  useEffect(() => {
    if (
      sessionStatus !== "authenticated" ||
      role !== "player" ||
      !playerId
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadWallet();
    }, 15_000);

    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void loadWallet();
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [loadWallet, playerId, role, sessionStatus]);

  const productsByRoom = useMemo(() => {
    if (!wallet) return [];
    const grouped = new Map<
      string,
      { room: { id: string; name: string }; products: Wallet["products"] }
    >();

    for (const product of wallet.products) {
      const current = grouped.get(product.room.id);
      if (current) {
        current.products.push(product);
      } else {
        grouped.set(product.room.id, {
          room: product.room,
          products: [product],
        });
      }
    }

    return Array.from(grouped.values());
  }, [wallet]);

  async function copyShortCode() {
    if (!paymentCode) return;
    try {
      await navigator.clipboard.writeText(paymentCode.shortCode);
      toast("受付コードをコピーしました", "success");
    } catch {
      toast("受付コードをコピーできませんでした", "danger");
    }
  }

  if (sessionStatus === "loading" || (walletLoading && !wallet)) {
    return <LoadingView />;
  }

  if (sessionStatus !== "authenticated" || role !== "player") {
    return (
      <div
        className="min-h-screen px-4 py-16 text-center"
        style={{ background: "#0B0E11", color: INK }}
      >
        <div
          className="mx-auto max-w-[520px] rounded-[8px] border p-8"
          style={{ borderColor: BORDER }}
        >
          <p className="text-[14px] font-bold">
            プレイヤーとしてログインしてください。
          </p>
        </div>
      </div>
    );
  }

  if (walletError && !wallet) {
    return (
      <div
        className="min-h-screen px-4 py-16 text-center"
        style={{ background: "#0B0E11", color: INK }}
      >
        <div
          className="mx-auto max-w-[520px] rounded-[8px] border p-8"
          style={{ borderColor: "rgba(232,25,44,0.3)" }}
        >
          <p className="text-[14px] font-bold">{walletError}</p>
          <button
            type="button"
            onClick={() => void loadWallet(true)}
            className="mt-5 h-11 rounded-full px-6 text-[12px] font-black"
            style={{ background: PINK, color: "#FFF8F6" }}
          >
            もう一度読み込む
          </button>
        </div>
      </div>
    );
  }

  const isExpired = remainingSeconds === 0;
  const currentBalance = wallet?.balance ?? paymentCode?.balance ?? 0;
  const playerName =
    paymentCode?.playerName ?? wallet?.player.screenName ?? "";

  return (
    <div
      className="min-h-screen"
      style={{ background: "#0B0E11", color: INK }}
    >
      <div className="mx-auto max-w-[560px] px-4 pb-16 pt-7">
        <header className="mb-5">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: PINK, color: "#FFF8F6" }}
          >
            POINT PAY
          </span>
          <h1
            className="mt-3"
            style={{
              ...headingEn,
              fontSize: "clamp(32px, 10vw, 48px)",
            }}
          >
            ポイントを使う
          </h1>
          <p className="mt-2 text-[13px] leading-6 opacity-70">
            会計時に、この画面を店舗スタッフへ見せてください。
          </p>
        </header>

        <section
          className="mb-4 overflow-hidden rounded-[12px] border"
          style={{
            borderColor: "rgba(255,255,255,0.12)",
            background:
              "linear-gradient(145deg, rgba(232,25,44,0.18), rgba(34,38,46,0.72) 42%, rgba(11,14,17,0.96))",
          }}
        >
          <div className="flex items-end justify-between gap-3 px-5 pb-4 pt-5">
            <div>
              <p
                className="text-[10px] font-black tracking-[0.18em]"
                style={{ color: "rgba(255,255,255,0.6)" }}
              >
                利用可能残高
              </p>
              <p className="mt-1 text-[38px] font-black leading-none tabular-nums">
                {currentBalance.toLocaleString()}
                <span className="ml-1.5 text-[14px] opacity-60">pt</span>
              </p>
            </div>
            <p className="max-w-[45%] truncate text-right text-[12px] font-bold opacity-60">
              {playerName}
            </p>
          </div>

          <div className="px-4 pb-4">
            <div
              className="relative mx-auto flex aspect-square w-full max-w-[330px] items-center justify-center overflow-hidden rounded-[12px] p-3"
              style={{ background: "#FFFFFF" }}
            >
              {paymentCode ? (
                <img
                  src={paymentCode.qrDataUrl}
                  alt="店舗スタッフが読み取るポイント決済用QRコード"
                  className="h-full w-full object-contain"
                />
              ) : codeLoading ? (
                <div
                  className="h-8 w-8 animate-spin rounded-full border-4 border-t-transparent"
                  style={{
                    borderColor: `${PINK} transparent transparent transparent`,
                  }}
                />
              ) : (
                <p className="px-6 text-center text-[13px] font-bold text-[#0B0E11]/60">
                  QRを表示できませんでした
                </p>
              )}

              {isExpired && paymentCode && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/95 px-6 text-center text-[#0B0E11]">
                  <p className="text-[18px] font-black">QRの期限が切れました</p>
                  <p className="mt-1 text-[12px] opacity-60">
                    更新して新しいQRを表示してください
                  </p>
                </div>
              )}

              {codeLoading && paymentCode && !isExpired && (
                <div className="absolute inset-0 flex items-center justify-center bg-white/90 text-[#0B0E11]">
                  <p className="text-[14px] font-black">新しいQRを発行中...</p>
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-white/10 px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-black tracking-[0.14em] opacity-50">
                  受付コード
                </p>
                <button
                  type="button"
                  onClick={() => void copyShortCode()}
                  disabled={!paymentCode || isExpired}
                  className="mt-1 font-mono text-[26px] font-black tracking-[0.08em] disabled:opacity-40"
                  aria-label="受付コードをコピー"
                >
                  {paymentCode
                    ? formatShortCode(paymentCode.shortCode)
                    : "---- ----"}
                </button>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-black tracking-[0.14em] opacity-50">
                  有効期限
                </p>
                <p
                  className="mt-1 font-mono text-[22px] font-black tabular-nums"
                  style={{
                    color:
                      remainingSeconds <= 30
                        ? "#FF7A85"
                        : "rgba(255,255,255,0.9)",
                  }}
                >
                  {paymentCode
                    ? formatCountdown(remainingSeconds)
                    : "--:--"}
                </p>
              </div>
            </div>

            {codeError && (
              <p
                className="mt-3 rounded-[6px] px-3 py-2 text-[12px] font-bold"
                style={{
                  background: "rgba(232,25,44,0.12)",
                  color: "#FF9AA3",
                }}
              >
                {codeError}
              </p>
            )}

            <button
              type="button"
              onClick={() => void issuePaymentCode()}
              disabled={codeLoading}
              className="mt-4 flex h-11 w-full items-center justify-center rounded-full border text-[12px] font-black tracking-[0.08em] disabled:opacity-50"
              style={{
                borderColor: "rgba(255,255,255,0.18)",
                background: codeLoading
                  ? "rgba(255,255,255,0.05)"
                  : "rgba(255,255,255,0.1)",
              }}
            >
              {codeLoading ? "QRを発行中..." : "QRと受付コードを更新"}
            </button>
          </div>
        </section>

        <div
          className="mb-9 rounded-[8px] border px-4 py-3 text-[12px] leading-5"
          style={{
            borderColor: "rgba(255,255,255,0.08)",
            background: "rgba(255,255,255,0.03)",
          }}
        >
          <p className="font-black">使い方</p>
          <ol className="mt-1 list-inside list-decimal space-y-0.5 opacity-65">
            <li>店舗スタッフにQRまたは受付コードを見せる</li>
            <li>商品と使用ポイントを一緒に確認する</li>
            <li>店舗側の完了画面を確認して会計完了</li>
          </ol>
        </div>

        <section className="mb-9">
          <div className="mb-4">
            <p
              className="text-[10px] font-black tracking-[0.18em]"
              style={{ color: PINK }}
            >
              SERVICES
            </p>
            <h2 className="mt-1 text-[24px] font-black">利用できるサービス</h2>
            <p className="mt-1 text-[12px] leading-5 opacity-55">
              購入操作は店舗スタッフが行います。
            </p>
          </div>

          {productsByRoom.length === 0 ? (
            <div
              className="rounded-[8px] border p-6 text-center text-[13px] font-bold opacity-55"
              style={{ borderColor: "rgba(255,255,255,0.08)" }}
            >
              現在利用できるサービスはありません
            </div>
          ) : (
            <div className="space-y-5">
              {productsByRoom.map(({ room, products }) => (
                <div key={room.id}>
                  <p className="mb-2 text-[12px] font-black opacity-60">
                    {room.name}
                  </p>
                  <div className="space-y-2">
                    {products.map((product) => {
                      const soldOut = product.stockQuantity === 0;
                      const insufficient =
                        !soldOut && currentBalance < product.pricePoints;
                      return (
                        <article
                          key={product.id}
                          className="flex items-center justify-between gap-4 rounded-[8px] border px-4 py-3.5"
                          style={{
                            borderColor: "rgba(255,255,255,0.08)",
                            background: "rgba(255,255,255,0.025)",
                            opacity: soldOut ? 0.55 : 1,
                          }}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className="rounded-full px-2 py-0.5 text-[9px] font-black"
                                style={{
                                  background: SURFACE_MUTED,
                                  color: INK,
                                }}
                              >
                                {CATEGORY_LABELS[product.category] ??
                                  product.category}
                              </span>
                              {soldOut && (
                                <span className="text-[10px] font-black text-[#FF7A85]">
                                  在庫なし
                                </span>
                              )}
                              {insufficient && (
                                <span className="text-[10px] font-black opacity-45">
                                  残高不足
                                </span>
                              )}
                            </div>
                            <h3 className="mt-1.5 truncate text-[14px] font-black">
                              {product.name}
                            </h3>
                            {product.description && (
                              <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 opacity-50">
                                {product.description}
                              </p>
                            )}
                          </div>
                          <p className="shrink-0 text-right text-[17px] font-black tabular-nums">
                            {product.pricePoints.toLocaleString()}
                            <span className="ml-1 text-[10px] opacity-50">
                              pt
                            </span>
                          </p>
                        </article>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <p
                className="text-[10px] font-black tracking-[0.18em]"
                style={{ color: PINK }}
              >
                RECENT
              </p>
              <h2 className="mt-1 text-[24px] font-black">最近の利用履歴</h2>
            </div>
            <button
              type="button"
              onClick={() => void loadWallet()}
              disabled={walletRequestRef.current}
              className="pb-1 text-[11px] font-black"
              style={{ color: PINK }}
            >
              更新
            </button>
          </div>

          {!wallet || wallet.purchases.length === 0 ? (
            <div
              className="rounded-[8px] border p-6 text-center text-[13px] font-bold opacity-55"
              style={{ borderColor: "rgba(255,255,255,0.08)" }}
            >
              まだ利用履歴はありません
            </div>
          ) : (
            <div
              className="overflow-hidden rounded-[8px] border"
              style={{ borderColor: "rgba(255,255,255,0.08)" }}
            >
              {wallet.purchases.map((purchase, index) => (
                <article
                  key={purchase.id}
                  className="flex items-center justify-between gap-4 px-4 py-3.5"
                  style={{
                    borderTop:
                      index === 0
                        ? undefined
                        : "1px solid rgba(255,255,255,0.06)",
                    opacity: purchase.status === "voided" ? 0.55 : 1,
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[13px] font-black">
                        {purchase.productName}
                      </span>
                      {purchase.status === "voided" && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[9px] font-black"
                          style={{ background: SURFACE_MUTED }}
                        >
                          取消
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] opacity-45">
                      {purchase.room.name} ・{" "}
                      {formatJst(purchase.purchasedAt)}
                    </p>
                  </div>
                  <p
                    className="shrink-0 text-[16px] font-black tabular-nums"
                    style={{
                      color:
                        purchase.status === "voided"
                          ? "rgba(255,255,255,0.45)"
                          : "#FF9AA3",
                    }}
                  >
                    {purchase.status === "voided" ? "" : "-"}
                    {purchase.pointsUsed.toLocaleString()}
                    <span className="ml-1 text-[10px] opacity-50">pt</span>
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 🎉 商品獲得・決済完了おめでとうダイアログモーダル */}
      {acquiredProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-fadeIn">
          <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-yellow-500/40 bg-[#12161F] p-6 text-center shadow-2xl shadow-yellow-500/25">
            {/* 装飾背景・トロフィー/クラッカーアイコン */}
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-yellow-400 to-amber-500 text-3xl shadow-lg shadow-yellow-400/40 animate-bounce">
              🎉
            </div>

            <div className="space-y-3">
              <h3 className="text-xl font-black text-yellow-400 tracking-tight">
                おめでとうございます！
              </h3>
              <p className="text-base font-black text-white leading-relaxed">
                <span className="inline-block text-yellow-300 underline decoration-yellow-400 decoration-2 underline-offset-4">
                  {acquiredProduct.name}
                </span>
                <br />
                を獲得しました
              </p>
            </div>

            {acquiredProduct.points > 0 && (
              <div className="mt-4 rounded-xl border border-white/10 bg-white/5 py-2.5 px-3 text-xs font-bold text-gray-300">
                利用ポイント: <span className="font-mono text-yellow-400 text-sm font-black">{acquiredProduct.points.toLocaleString()} pt</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setAcquiredProduct(null)}
              className="mt-6 w-full rounded-2xl bg-yellow-400 py-3.5 text-sm font-black text-black transition-all hover:bg-yellow-300 hover:scale-102 active:scale-98 shadow-xl shadow-yellow-400/25"
            >
              確認して閉じる
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
