"use client";

import { useEffect, useState } from "react";
import { playerPurchaseProduct } from "@/lib/actions/point-payments";
import { SingleConsentCheckbox } from "@/components/terms/consent-checklist";
import { POINT_EXCHANGE_CONSENT_TEXT } from "@/lib/terms/banana-point";
import { toast } from "@/components/ui/toaster";
import { OFFICIAL_LINE_URL } from "@/lib/line";
import { ACCENT, DARK, INK } from "@/lib/theme";

export type ServiceProduct = {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  pricePoints: number;
  priceType: string;
  stockQuantity: number | null;
  room: { id: string; name: string; country: { id: string; name: string } };
};

export type UseReceipt = {
  productName: string;
  roomName: string;
  countryName: string;
  pointsUsed: number;
  balanceAfter: number;
  useId: string;
};

/** 商品写真（登録されているときだけ表示する）。 */
function ProductImage({ src }: { src: string | null }) {
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className="aspect-[16/9] w-full rounded-[8px] object-cover" />
  );
}

export function formatUseId(value: string): string {
  return value.length === 8 ? `${value.slice(0, 4)} ${value.slice(4)}` : value;
}

function newKey() {
  return globalThis.crypto.randomUUID();
}

export function LineButton({ label, compact = false }: { label: string; compact?: boolean }) {
  return (
    <a
      href={OFFICIAL_LINE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex w-full items-center justify-center gap-2 rounded-full font-black text-white ${
        compact ? "h-10 text-[12px]" : "h-12 text-[14px]"
      }`}
      style={{ background: "#06C755" }}
    >
      {label}
    </a>
  );
}

/** 申請が承認されたときに出す。取引IDをコピーして公式LINEへ送ってもらう。 */
export function ApprovedNotice({
  productName,
  useId,
  onClose,
}: {
  productName: string;
  useId: string;
  onClose: () => void;
}) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(useId);
      toast("取引IDをコピーしました", "success");
    } catch {
      toast("取引IDをコピーできませんでした", "danger");
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="申請が承認されました"
        className="w-full max-w-[460px] rounded-t-[20px] border px-5 pt-5 sm:rounded-[20px]"
        style={{
          background: "var(--canvas)",
          color: INK,
          borderColor: "rgba(var(--overlay-rgb),0.12)",
          paddingBottom: "calc(24px + env(safe-area-inset-bottom, 0px))",
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-[18px] font-black">申請が承認されました</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="-mr-2 -mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[20px] opacity-60"
          >
            ×
          </button>
        </div>
        <div className="space-y-4">
          <p className="text-[14px] font-bold">{productName}</p>
          <div
            className="rounded-[12px] border p-4 text-center"
            style={{ borderColor: "rgba(250,204,21,0.4)", background: "rgba(250,204,21,0.08)" }}
          >
            <p className="text-[11px] font-black tracking-[0.14em] opacity-70">取引ID</p>
            <button
              type="button"
              onClick={() => void copy()}
              aria-label="取引IDをコピー"
              className="mt-1 font-mono text-[34px] font-black tracking-[0.08em] tabular-nums"
            >
              {formatUseId(useId)}
            </button>
            <p className="mt-1 text-[11px] opacity-60">タップでコピーできます</p>
          </div>
          <p className="rounded-[8px] px-3 py-2.5 text-[12px] font-bold leading-5" style={{ background: "rgba(var(--overlay-rgb),0.05)" }}>
            公式LINEを開いて、この取引IDを送って問い合わせてください。取引IDは「最近の利用履歴」でも確認できます。
          </p>
          <LineButton label="公式LINEで取引IDを送って問い合わせる" />
        </div>
      </div>
    </div>
  );
}

/**
 * プレイヤーがサービスを選んでポイントの利用を申請するシート。
 * ポイントは申請時に預かり、管理者が承認すると取引IDが出る。プレイヤーはそれを公式LINEへ送って手配してもらう。
 * 要見積りのサービスは金額が決まっていないため、公式LINEで相談する案内だけを出す。
 */
export function UseServiceSheet({
  products,
  balance,
  onClose,
  onUsed,
}: {
  products: ServiceProduct[];
  balance: number;
  onClose: () => void;
  onUsed: (receipt: UseReceipt) => void;
}) {
  const first = products[0];
  const isQuote = first.priceType === "quote";
  const available = products.filter((product) => product.stockQuantity !== 0);
  const countries = [...new Map(available.map((product) => [product.room.country.id, product.room.country])).values()];
  const [countryId, setCountryId] = useState(countries.length === 1 ? countries[0].id : "");
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<UseReceipt | null>(null);
  // 利用規約第6条（交換条件・キャンセル規定）への同意
  const [agreed, setAgreed] = useState(false);

  const selected = available.find((product) => product.room.country.id === countryId) ?? null;
  const price = first.pricePoints;
  const insufficient = !isQuote && balance < price;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !paying) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, paying]);

  async function use() {
    if (!selected || paying) return;
    setPaying(true);
    setError("");
    try {
      const result = await playerPurchaseProduct({
        productId: selected.id,
        expectedPricePoints: selected.pricePoints,
        idempotencyKey,
        agreedToExchangeTerms: agreed,
      });
      if (!result.success) {
        setError(result.error);
        setIdempotencyKey(newKey());
        return;
      }
      const next = {
        productName: result.data.productName,
        roomName: selected.room.name,
        countryName: selected.room.country.name,
        pointsUsed: result.data.pointsUsed,
        balanceAfter: result.data.balanceAfter,
        useId: result.data.useId,
      };
      setReceipt(next);
      onUsed(next);
    } catch {
      setError("申請できませんでした。通信状況を確認して、もう一度お試しください");
      setIdempotencyKey(newKey());
    } finally {
      setPaying(false);
    }
  }

  const title = receipt ? "申請しました" : isQuote ? "公式LINEで相談する" : "このサービスを申請する";

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={() => {
        if (!paying) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[92vh] w-full max-w-[460px] overflow-y-auto rounded-t-[20px] border px-5 pb-6 pt-5 sm:rounded-[20px]"
        style={{
          background: "var(--canvas)",
          color: INK,
          borderColor: "rgba(var(--overlay-rgb),0.12)",
          paddingBottom: "calc(24px + env(safe-area-inset-bottom, 0px))",
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-[18px] font-black">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={paying}
            aria-label="閉じる"
            className="-mr-2 -mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[20px] opacity-60 disabled:opacity-30"
          >
            ×
          </button>
        </div>

        {receipt ? (
          <div className="space-y-4">
            <div
              className="rounded-[12px] border p-4 text-center"
              style={{ borderColor: "rgba(250,204,21,0.4)", background: "rgba(250,204,21,0.08)" }}
            >
              <p className="text-[11px] font-black tracking-[0.14em] opacity-70">取引ID</p>
              <p className="mt-1 font-mono text-[34px] font-black tracking-[0.08em] tabular-nums">{formatUseId(receipt.useId)}</p>
              <p className="mt-1 text-[12px] font-bold">管理者の承認待ちです</p>
              <p className="mt-1 text-[12px] leading-5 opacity-70">
                取引IDは「最近の利用履歴」でも確認できます。
              </p>
            </div>
            <div className="rounded-[12px] border-2 p-3.5" style={{ borderColor: "#06C755", background: "rgba(6,199,85,0.1)" }}>
              <p className="text-[14px] font-black">【必須】この画面をスクリーンショットして、公式LINEに送ってください</p>
              <p className="mt-1 text-[12px] font-bold leading-5 opacity-80">
                公式LINEに取引IDが届かないと、手配を進められません。下のボタンから公式LINEを開いて送ってください。
              </p>
            </div>
            <LineButton label="公式LINEを開いてスクショを送る" />
            <dl className="space-y-1.5 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="opacity-60">サービス</dt>
                <dd className="text-right font-bold">{receipt.productName}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="opacity-60">国</dt>
                <dd className="text-right font-bold">{receipt.countryName}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="opacity-60">申請したポイント</dt>
                <dd className="font-bold tabular-nums">{`${receipt.pointsUsed.toLocaleString()}pt`}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="opacity-60">残りのポイント</dt>
                <dd className="font-bold tabular-nums">{`${receipt.balanceAfter.toLocaleString()}pt`}</dd>
              </div>
            </dl>
            <p className="rounded-[8px] px-3 py-2.5 text-[12px] font-bold leading-5" style={{ background: "rgba(var(--overlay-rgb),0.05)" }}>
              申請したポイントは残高から差し引いて預かります。却下された場合はポイントが戻ります。
            </p>
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-full items-center justify-center text-[12px] font-bold underline opacity-60"
            >
              公式LINEに送ったので閉じる
            </button>
          </div>
        ) : isQuote ? (
          <div className="space-y-4">
            <ProductImage src={first.imageUrl} />
            <p className="text-[15px] font-black">{first.name}</p>
            {first.description && <p className="text-[12px] leading-5 opacity-70">{first.description}</p>}
            <p className="rounded-[8px] px-3 py-2.5 text-[12px] font-bold leading-5" style={{ background: "rgba(var(--overlay-rgb),0.05)" }}>
              このサービスは要見積りです。公式LINEでサービス名と希望日をお送りください。金額が決まったら、店舗または運営がポイントで決済します。
            </p>
            <LineButton label="公式LINEで相談する" />
          </div>
        ) : (
          <div className="space-y-4">
            <ProductImage src={first.imageUrl} />
            <div>
              <p className="text-[15px] font-black">{first.name}</p>
              {first.description && <p className="mt-1 text-[12px] leading-5 opacity-70">{first.description}</p>}
            </div>

            {countries.length > 1 && (
              <label className="block">
                <span className="mb-1 block text-[12px] font-bold opacity-70">利用する国</span>
                <select
                  aria-label="利用する国"
                  value={countryId}
                  onChange={(event) => {
                    setCountryId(event.target.value);
                    setIdempotencyKey(newKey());
                    setError("");
                  }}
                  disabled={paying}
                  className="w-full rounded-[8px] border bg-transparent px-3 py-2.5 text-[14px] font-bold"
                  style={{ borderColor: "rgba(var(--overlay-rgb),0.2)", color: "inherit" }}
                >
                  <option value="">国を選んでください</option>
                  {countries.map((country) => (
                    <option key={country.id} value={country.id}>
                      {country.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {countries.length === 1 && (
              <p className="text-[12px] font-bold opacity-70">{`利用する国：${countries[0].name}`}</p>
            )}

            <dl className="space-y-1.5 rounded-[8px] px-3 py-3 text-[13px]" style={{ background: "rgba(var(--overlay-rgb),0.05)" }}>
              <div className="flex justify-between gap-3">
                <dt className="opacity-60">申請するポイント</dt>
                <dd className="font-black tabular-nums">{`${price.toLocaleString()}pt`}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="opacity-60">今のポイント</dt>
                <dd className="font-bold tabular-nums">{`${balance.toLocaleString()}pt`}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="opacity-60">申請後のポイント</dt>
                <dd className="font-bold tabular-nums">
                  {insufficient ? "—" : `${(balance - price).toLocaleString()}pt`}
                </dd>
              </div>
            </dl>

            {insufficient && (
              <p className="text-[12px] font-bold text-[#FF7A85]">
                {`ポイントが不足しています（不足 ${(price - balance).toLocaleString()}pt）`}
              </p>
            )}
            {error && (
              <p role="alert" className="rounded-[6px] px-3 py-2 text-[12px] font-bold" style={{ background: "rgba(232,25,44,0.12)", color: "#FF7A85" }}>
                {error}
              </p>
            )}

            <p className="text-[11px] leading-5 opacity-60">
              申請すると、管理者が内容を確認して承認します。承認されると取引IDが出るので、公式LINEに送って問い合わせてください。
            </p>

            <div className="rounded-[8px] border px-3 py-3" style={{ borderColor: "rgba(var(--overlay-rgb),0.15)" }}>
              <SingleConsentCheckbox
                text={POINT_EXCHANGE_CONSENT_TEXT}
                checked={agreed}
                onChange={setAgreed}
                disabled={paying}
                label="交換条件・キャンセル規定への同意"
              />
            </div>

            <button
              type="button"
              onClick={() => void use()}
              disabled={!selected || paying || insufficient || !agreed}
              className="flex h-12 w-full items-center justify-center rounded-full text-[14px] font-black disabled:opacity-40"
              style={{ background: ACCENT, color: DARK }}
            >
              {paying ? "申請中..." : `${price.toLocaleString()}ptで申請する`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
