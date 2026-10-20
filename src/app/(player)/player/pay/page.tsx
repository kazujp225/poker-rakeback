"use client";

import { publicImageUrl } from "@/lib/storage/public-image-url";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import {
  createPlayerPaymentCode,
  getMyPaymentCodeStatus,
  getPlayerWallet,
} from "@/lib/actions/point-payments";
import { toast } from "@/components/ui/toaster";
import { groupStoreProducts, productsForCountry } from "@/lib/store-products/group";
import { BORDER, INK, PINK, SURFACE_MUTED, headingEn, DARK, ACCENT } from "@/lib/theme";
import { ApprovedNotice, LineButton, UseServiceSheet, formatUseId, type ServiceProduct } from "./use-service-sheet";

type Wallet = {
  balance: number;
  player: {
    screenName: string;
  };
  products: {
    id: string;
    name: string;
    description: string | null;
    imageUrl: string | null;
    pricePoints: number;
    priceType: string;
    category: string;
    stockQuantity: number | null;
    room: {
      id: string;
      name: string;
      country: { id: string; name: string };
    };
  }[];
  purchases: {
    id: string;
    productName: string;
    productCategory: string;
    pointsUsed: number;
    status: string;
    purchasedAt: string | Date;
    useId: string;
    fromRequest: boolean;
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
      style={{ background: "var(--canvas)", color: INK }}
    >
      <div
        className="h-8 w-8 animate-spin rounded-full border-4 border-t-transparent"
        style={{ borderColor: `${ACCENT} transparent transparent transparent` }}
      />
    </div>
  );
}

export default function PlayerPayPage() {
  const { data: sessionData, status: sessionStatus } = useSession();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [serviceCountryId, setServiceCountryId] = useState("all");
  // 「使う」を押したサービス（同じ内容の店舗ごとの商品）。
  const [usingProducts, setUsingProducts] = useState<ServiceProduct[] | null>(null);
  // 画面を開いている間に申請が承認されたら、取引IDと公式LINEへの導線をすぐに出す。
  const pendingIdsRef = useRef<Set<string> | null>(null);
  const [approvedNotice, setApprovedNotice] = useState<{ productName: string; useId: string } | null>(null);

  useEffect(() => {
    if (!wallet) return;
    const previous = pendingIdsRef.current;
    if (previous) {
      const approved = wallet.purchases.find(
        (purchase) => previous.has(purchase.id) && purchase.status === "completed",
      );
      if (approved) setApprovedNotice({ productName: approved.productName, useId: approved.useId });
    }
    pendingIdsRef.current = new Set(
      wallet.purchases.filter((purchase) => purchase.status === "requested").map((purchase) => purchase.id),
    );
  }, [wallet]);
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
      // QR生成ライブラリは大きいため、画面遷移時のJSから分離して必要時にだけ読む。
      const { default: QRCode } = await import("qrcode");
      const qrDataUrl = await QRCode.toDataURL(data.token, {
        width: 720,
        margin: 2,
        errorCorrectionLevel: "M",
        // QRは読み取り精度のため、テーマに関わらず白地・黒で固定する
        // （CSS変数はqrcodeライブラリが解釈できない）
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

  // 全店舗・複数店舗で同じ内容のサービスは、店舗ごとに並べず1つにまとめて見せる。
  const serviceCountries = useMemo(() => {
    const countries = new Map<string, { id: string; name: string }>();
    for (const product of wallet?.products ?? []) countries.set(product.room.country.id, product.room.country);
    return [...countries.values()];
  }, [wallet]);

  const serviceGroups = useMemo(() => {
    return groupStoreProducts(productsForCountry(wallet?.products ?? [], serviceCountryId));
  }, [wallet, serviceCountryId]);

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
        style={{ background: "var(--canvas)", color: INK }}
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
        style={{ background: "var(--canvas)", color: INK }}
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
            style={{ background: ACCENT, color: DARK }}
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
      style={{ background: "var(--canvas)", color: INK }}
    >
      <div className="mx-auto max-w-[560px] px-4 pb-16 pt-7 lg:max-w-[720px] lg:pt-10">
        <header className="mb-5">
          <span
            className="inline-block rounded-full px-3 py-1 text-[10px] font-black tracking-[0.18em]"
            style={{ background: ACCENT, color: "#000000" }}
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
            borderColor: "rgba(250,204,21,0.3)",
            background:
              "linear-gradient(145deg, rgba(250,204,21,0.15), color-mix(in srgb, var(--surface-4) 72%, transparent) 42%, color-mix(in srgb, var(--canvas) 96%, transparent))",
          }}
        >
          <div className="flex items-end justify-between gap-3 px-5 pb-4 pt-5">
            <div>
              <p
                className="text-[10px] font-black tracking-[0.18em]"
                style={{ color: "rgba(var(--overlay-rgb),0.6)" }}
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
                    borderColor: `${ACCENT} transparent transparent transparent`,
                  }}
                />
              ) : (
                <p className="px-6 text-center text-[13px] font-bold text-[#0B0E11]/60">
                  QRを表示できませんでした
                </p>
              )}

              {isExpired && paymentCode && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[color:rgba(var(--overlay-rgb),0.95)] px-6 text-center text-[color:var(--canvas)]">
                  <p className="text-[18px] font-black">QRの期限が切れました</p>
                  <p className="mt-1 text-[12px] opacity-60">
                    更新して新しいQRを表示してください
                  </p>
                </div>
              )}

              {codeLoading && paymentCode && !isExpired && (
                <div className="absolute inset-0 flex items-center justify-center bg-[color:rgba(var(--overlay-rgb),0.9)] text-[color:var(--canvas)]">
                  <p className="text-[14px] font-black">新しいQRを発行中...</p>
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-[color:rgba(var(--overlay-rgb),0.1)] px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-black tracking-[0.14em] opacity-70">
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
                <p className="text-[10px] font-black tracking-[0.14em] opacity-70">
                  有効期限
                </p>
                <p
                  className="mt-1 font-mono text-[22px] font-black tabular-nums"
                  style={{
                    color:
                      remainingSeconds <= 30
                        ? "#FF7A85"
                        : "rgba(var(--overlay-rgb),0.9)",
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
                borderColor: "rgba(var(--overlay-rgb),0.18)",
                background: codeLoading
                  ? "rgba(var(--overlay-rgb),0.05)"
                  : "rgba(var(--overlay-rgb),0.1)",
              }}
            >
              {codeLoading ? "QRを発行中..." : "QRと受付コードを更新"}
            </button>
          </div>
        </section>

        <div
          className="mb-9 rounded-[8px] border px-4 py-3 text-[12px] leading-5"
          style={{
            borderColor: "rgba(var(--overlay-rgb),0.08)",
            background: "rgba(var(--overlay-rgb),0.03)",
          }}
        >
          <p className="font-black">使い方</p>
          <ol className="mt-1 list-inside list-decimal space-y-0.5 opacity-65">
            <li>店舗スタッフにQRまたは受付コードを見せる</li>
            <li>商品と使用ポイントを一緒に確認する</li>
            <li>店舗側の完了画面を確認して会計完了</li>
          </ol>
          <p className="mt-2 opacity-65">
            店舗に行かずに使う場合は、下の「利用できるサービス」から申請してください。管理者が承認すると取引IDが出るので、公式LINEに送って問い合わせてください。
          </p>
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
            <p className="mt-1 text-[12px] leading-5 opacity-70">
              「申請する」を押すと管理者が確認します。承認されると取引IDが出るので、公式LINEに送って問い合わせてください。
            </p>
          </div>

          {serviceCountries.length > 1 && (
            <label className="mb-4 flex items-center gap-2 text-[12px] font-bold">
              <span className="shrink-0 opacity-70">国</span>
              <select
                aria-label="サービスを国で絞り込む"
                value={serviceCountryId}
                onChange={(event) => setServiceCountryId(event.target.value)}
                className="min-w-0 flex-1 rounded-[8px] border bg-transparent px-3 py-2 text-[13px] font-bold"
                style={{ borderColor: "rgba(var(--overlay-rgb),0.15)", color: "inherit" }}
              >
                <option value="all">すべての国</option>
                {serviceCountries.map((country) => (
                  <option key={country.id} value={country.id}>
                    {country.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {serviceGroups.length === 0 ? (
            <div
              className="rounded-[8px] border p-6 text-center text-[13px] font-bold opacity-70"
              style={{ borderColor: "rgba(var(--overlay-rgb),0.08)" }}
            >
              現在利用できるサービスはありません
            </div>
          ) : (
            <div className="grid gap-2 lg:grid-cols-2">
              {serviceGroups.map(({ key, first: product, products }) => {
                const soldOut = products.every((item) => item.stockQuantity === 0);
                // 要見積りの商品は金額が決まっていないため、残高不足を出さない。
                const isQuote = product.priceType === "quote";
                const insufficient =
                  !soldOut && !isQuote && currentBalance < product.pricePoints;
                const countriesLabel = [...new Set(products.map((item) => item.room.country.name))].join("、");
                return (
                  <article
                    key={key}
                    className="flex items-center justify-between gap-4 rounded-[8px] border px-4 py-3.5"
                    style={{
                      borderColor: "rgba(var(--overlay-rgb),0.08)",
                      background: "rgba(var(--overlay-rgb),0.025)",
                      opacity: soldOut ? 0.55 : 1,
                    }}
                  >
                    {product.imageUrl && (
                      // 管理者が登録した商品写真（同一オリジンの /api/content/image）。
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={publicImageUrl(product.imageUrl, 160)}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-16 w-16 shrink-0 rounded-[6px] object-cover"
                      />
                    )}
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
                          <span className="text-[10px] font-black opacity-70">
                            残高不足
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1.5 line-clamp-2 break-words text-[14px] font-black">
                        {product.name}
                      </h3>
                      {product.description && (
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 opacity-70">
                          {product.description}
                        </p>
                      )}
                      <p className="mt-1 text-[10px] font-bold opacity-60">
                        {`利用できる国：${countriesLabel}`}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      {isQuote ? (
                        <div className="text-right">
                          <p className="text-[14px] font-black">要見積り</p>
                          <p className="mt-0.5 text-[10px] opacity-70">希望日などをご相談ください</p>
                        </div>
                      ) : (
                        <p className="text-right text-[17px] font-black tabular-nums">
                          {product.pricePoints.toLocaleString()}
                          <span className="ml-1 text-[10px] opacity-70">
                            pt
                          </span>
                        </p>
                      )}
                      {!soldOut && (
                        <button
                          type="button"
                          onClick={() => setUsingProducts(products)}
                          className="h-9 min-w-[72px] rounded-full px-4 text-[12px] font-black"
                          style={
                            isQuote || insufficient
                              ? { border: "1px solid rgba(var(--overlay-rgb),0.25)", color: "inherit" }
                              : { background: ACCENT, color: DARK }
                          }
                        >
                          {isQuote ? "相談する" : "申請する"}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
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
              className="inline-flex min-h-11 min-w-11 items-center justify-center pb-1 text-[11px] font-black"
              style={{ color: PINK }}
            >
              更新
            </button>
          </div>

          {!wallet || wallet.purchases.length === 0 ? (
            <div
              className="rounded-[8px] border p-6 text-center text-[13px] font-bold opacity-70"
              style={{ borderColor: "rgba(var(--overlay-rgb),0.08)" }}
            >
              まだ利用履歴はありません
            </div>
          ) : (
            <div
              className="overflow-hidden rounded-[8px] border"
              style={{ borderColor: "rgba(var(--overlay-rgb),0.08)" }}
            >
              {wallet.purchases.map((purchase, index) => {
                const requested = purchase.status === "requested";
                const voided = purchase.status === "voided";
                const approvedRequest = purchase.fromRequest && purchase.status === "completed";
                return (
                <article
                  key={purchase.id}
                  className="px-4 py-3.5"
                  style={{
                    borderTop:
                      index === 0
                        ? undefined
                        : "1px solid rgba(var(--overlay-rgb),0.06)",
                    opacity: voided ? 0.55 : 1,
                  }}
                >
                  <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[13px] font-black">
                        {purchase.productName}
                      </span>
                      {voided && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[9px] font-black"
                          style={{ background: SURFACE_MUTED }}
                        >
                          {purchase.fromRequest ? "却下" : "取消"}
                        </span>
                      )}
                      {requested && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[9px] font-black"
                          style={{ background: ACCENT, color: DARK }}
                        >
                          承認待ち
                        </span>
                      )}
                      {approvedRequest && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[9px] font-black"
                          style={{ background: "#06C755", color: "#FFFFFF" }}
                        >
                          承認済み
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] opacity-70">
                      {purchase.room.name} ・{" "}
                      {formatJst(purchase.purchasedAt)}
                    </p>
                    {voided && purchase.fromRequest ? (
                      <p className="mt-0.5 text-[11px] opacity-70">ポイントは返却されました</p>
                    ) : (
                      <p className="mt-0.5 font-mono text-[11px] opacity-70">
                        {`取引ID ${formatUseId(purchase.useId)}`}
                      </p>
                    )}
                  </div>
                  <p
                    className="shrink-0 text-[16px] font-black tabular-nums"
                    style={{
                      color: voided
                        ? "rgba(var(--overlay-rgb),0.45)"
                        : "#FF9AA3",
                    }}
                  >
                    {voided ? "" : "-"}
                    {purchase.pointsUsed.toLocaleString()}
                    <span className="ml-1 text-[10px] opacity-70">pt</span>
                  </p>
                  </div>
                  {approvedRequest && (
                    <div className="mt-2.5">
                      <LineButton label="公式LINEで取引IDを送って問い合わせる" compact />
                    </div>
                  )}
                </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {usingProducts && (
        <UseServiceSheet
          products={usingProducts}
          balance={currentBalance}
          onClose={() => setUsingProducts(null)}
          onUsed={(receipt) => {
            setWallet((current) =>
              current ? { ...current, balance: receipt.balanceAfter } : current,
            );
            void loadWallet();
          }}
        />
      )}

      {approvedNotice && (
        <ApprovedNotice
          productName={approvedNotice.productName}
          useId={approvedNotice.useId}
          onClose={() => setApprovedNotice(null)}
        />
      )}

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
              <div className="mt-4 rounded-xl border border-white/10 bg-white/5 py-2.5 px-3 text-xs font-bold text-[#D1D5DB]">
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
