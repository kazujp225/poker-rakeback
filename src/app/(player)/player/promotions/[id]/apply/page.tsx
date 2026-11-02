"use client";

import { use, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { useMockStore } from "@/lib/mock-store/provider";
import type { Promotion } from "@/lib/mock-store/types";
import { BORDER, INK, PINK, SURFACE_MUTED, headingEn, inputCls, DARK, ACCENT } from "@/lib/theme";
import { validateImageFile } from "@/lib/utils/file-validation";
import { zAlphaUpper, zIsoDate } from "@/lib/validations/common";
import { KeyConsentChecklist, SingleConsentCheckbox, allKeyItemsChecked } from "@/components/terms/consent-checklist";
import { PROMO_CONSENT_KEY, PROMO_CONSENT_TEXT } from "@/lib/terms/banana-point";
import { isPromoApplicationPeriodOver, visitCountryToday } from "@/lib/promo/application-period";

type ExistingApplication = {
  id: string;
  promotionId: string | null;
  promotionTitle: string;
  visitStartDate: string;
  visitEndDate: string;
  adminStatus: "pending" | "approved";
  countryTimezone?: string | null;
};

// 別の特典の申込で提出済みの書類。同じ訪問国なら、画像を出し直さずに使い回せる。
type ReusableDocuments = {
  id: string;
  countryId: string;
  visitStartDate: string;
  visitEndDate: string;
};

function findPromotionCountryId(
  promotion: Promotion,
  rooms: Array<{ id: string; name: string; countryId: string; status: string }>,
) {
  const searchable = `${promotion.title}\n${promotion.summary ?? ""}\n${promotion.body ?? ""}`.toLowerCase();
  return rooms.find(
    (room) => room.status === "active" && searchable.includes(room.name.toLowerCase()),
  )?.countryId;
}

function promotionVenue(promotion: Promotion) {
  if (promotion.targetAllRooms) return "全店舗";
  if (promotion.rooms) return promotion.rooms;
  if (promotion.targetRooms?.length) {
    return promotion.targetRooms
      .map((room) => `${room.name}（${room.countryName}）`)
      .join("、");
  }
  if (promotion.targetAllRooms === false) return "会場未設定";
  return "全店舗";
}

export default function PromotionApplyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { state } = useMockStore();
  const [promotion, setPromotion] = useState<Promotion | null | undefined>(undefined);
  const [existing, setExisting] = useState<ExistingApplication | null | undefined>(undefined);
  const [reusable, setReusable] = useState<ReusableDocuments | null>(null);
  const [reuseDocuments, setReuseDocuments] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [countryId, setCountryId] = useState("");
  // 訪問予定国はDBの実データから引く。モックストアのシード定数を使うと、
  // DBに存在しない国(台湾・中国など)が選択肢に並び、送信時にサーバー側の
  // 実在チェックで 400「訪問予定国が見つかりません」になる。逆に管理画面から
  // 追加した国(cuid採番)は選択肢に出てこない。
  const [countries, setCountries] = useState<
    Array<{ id: string; name: string; status: string; timezone?: string }>
  >([]);
  const [realName, setRealName] = useState("");
  const [visitStart, setVisitStart] = useState("");
  const [visitEnd, setVisitEnd] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const submitErrorRef = useRef<HTMLParagraphElement>(null);
  // 利用規約への同意。現行版の重要事項に未同意なら6項目、同意済みなら規約・特典条件への同意1項目。
  const [needsKeyConsent, setNeedsKeyConsent] = useState(true);
  const [keyConsents, setKeyConsents] = useState<string[]>([]);
  const [promoConsent, setPromoConsent] = useState(false);
  const [consentError, setConsentError] = useState("");
  const [successOpen, setSuccessOpen] = useState(false);
  const passportRef = useRef<HTMLInputElement>(null);
  const flightRef = useRef<HTMLInputElement>(null);

  const playerId = state.auth.role === "player" ? state.auth.playerId : null;
  const player = playerId
    ? state.players.find((item) => item.id === playerId)
    : undefined;

  useEffect(() => {
    if (player?.realNameAlpha) setRealName(player.realNameAlpha);
  }, [player?.realNameAlpha]);

  useEffect(() => {
    if (submitError) submitErrorRef.current?.focus();
  }, [submitError]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/countries/list", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (cancelled || !data?.countries) return;
        setCountries(data.countries);
      })
      .catch(() => {
        // 取得できないときは選択肢を空のままにする。
        // 実在しない国を並べて送信時に必ず失敗させるより、原因が分かる方が良い。
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      fetch(`/api/content/${id}`, { cache: "no-store" }).then((response) =>
        response.ok ? response.json() : null,
      ),
      fetch(`/api/promo/me?promotionId=${encodeURIComponent(id)}`, {
        cache: "no-store",
      }).then((response) => {
        // 非2xx を未申込として扱うと、申込済みユーザーへ再申込フォームを出してしまう。
        if (!response.ok) throw new Error("申込状況を取得できませんでした");
        return response.json();
      }),
    ])
      .then(([promoData, applicationData]: [Promotion | null, { application?: ExistingApplication | null; reusableDocuments?: ReusableDocuments | null; termsConsent?: { needsKeyConsent?: boolean } }]) => {
        if (cancelled) return;
        setNeedsKeyConsent(applicationData?.termsConsent?.needsKeyConsent !== false);
        setPromotion(promoData?.kind === "promo" ? promoData : null);
        // 訪問期間が終わった承認済みの申込は「申込済み」画面を出さず、再申込フォームを出す。
        const latest = applicationData?.application ?? null;
        // 訪問期間は訪問国の暦日なので、申込の訪問国の「今日」で期間終了を判定する。
        setExisting(latest && !isPromoApplicationPeriodOver(latest, visitCountryToday(latest.countryTimezone)) ? latest : null);
        setReusable(applicationData?.reusableDocuments ?? null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error("[player/promotions/apply] load", error);
        setLoadFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (!promotion || countryId) return;
    if (promotion.targetAllRooms === false && !promotion.targetRooms?.length) {
      setCountryId("");
      return;
    }
    const firstTargetCountryId = promotion.targetRooms?.[0]?.countryId;
    const inferredCountryId = findPromotionCountryId(promotion, state.rooms);
    const firstCountryId = countries.find((country) => country.status === "active")?.id;
    setCountryId(firstTargetCountryId ?? inferredCountryId ?? firstCountryId ?? "");
  }, [countries, countryId, promotion, state.rooms]);

  // 訪問期間は訪問国の暦日。開始日の下限は選択中の訪問国の「今日」（サーバー側も同じ基準で確認する）。
  const visitToday = visitCountryToday(countries.find((country) => country.id === countryId)?.timezone);

  // 提出済みの書類は、同じ訪問国の申込でだけ使い回せる（サーバー側でも同じ条件で確認する）。
  const reuse = reuseDocuments && reusable?.countryId === countryId ? reusable : null;

  async function submitApplication(formData: FormData) {
    setSubmitting(true);
    try {
      const response = await fetch("/api/promo/submit", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json().catch(() => null)) as
        | { success?: boolean; error?: string }
        | null;

      if (!response.ok || !data?.success) {
        setSubmitError(data?.error ?? `申込に失敗しました (${response.status})`);
        return;
      }

      setSuccessOpen(true);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "通信エラー");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitError("");

    const passportFile = passportRef.current?.files?.[0];
    const flightFile = flightRef.current?.files?.[0];
    const parsedRealName = zAlphaUpper.safeParse(realName);

    if (!parsedRealName.success) {
      setSubmitError(parsedRealName.error.issues[0]?.message ?? "本名を確認してください");
      return;
    }
    const consentOk = needsKeyConsent ? allKeyItemsChecked(keyConsents) : promoConsent;
    if (!consentOk) {
      const message = needsKeyConsent
        ? "重要事項をすべて確認し、チェックしてください"
        : "利用規約と本特典の提供条件を確認し、チェックしてください";
      setConsentError(message);
      setSubmitError(message);
      return;
    }
    const consents = JSON.stringify(needsKeyConsent ? [...keyConsents, PROMO_CONSENT_KEY] : [PROMO_CONSENT_KEY]);
    if (reuse) {
      const formData = new FormData();
      formData.append("promotionId", id);
      formData.append("realName", parsedRealName.data);
      formData.append("countryId", countryId);
      formData.append("reuseApplicationId", reuse.id);
      formData.append("consents", consents);
      await submitApplication(formData);
      return;
    }
    if (!countryId || !visitStart || !visitEnd || (promotion?.requiresPassport !== false && !passportFile) || (promotion?.requiresFlightTicket !== false && !flightFile)) {
      const missingFields = [
        !countryId && "訪問予定国",
        !visitStart && "訪問開始日",
        !visitEnd && "訪問終了日",
        promotion?.requiresPassport !== false && !passportFile && "パスポート顔写真",
        promotion?.requiresFlightTicket !== false && !flightFile && "航空券画像",
      ].filter(Boolean);
      setSubmitError(`${missingFields.join("・")}を入力・選択してください`);
      return;
    }
    if (!zIsoDate.safeParse(visitStart).success || !zIsoDate.safeParse(visitEnd).success) {
      setSubmitError("日付形式が正しくありません");
      return;
    }
    if (visitEnd <= visitStart) {
      setSubmitError("終了日は開始日より後にしてください");
      return;
    }
    if (visitStart < visitToday) {
      setSubmitError("訪問予定日は今日以降を指定してください");
      return;
    }

    for (const [label, file] of [
      ["パスポート", passportFile],
      ["フライトチケット", flightFile],
    ] as const) {
      if (!file) continue;
      const check = validateImageFile(file);
      if (!check.valid) {
        setSubmitError(`${label}: ${check.message}`);
        return;
      }
    }

    const formData = new FormData();
    formData.append("promotionId", id);
    formData.append("realName", parsedRealName.data);
    formData.append("countryId", countryId);
    formData.append("visitStartDate", visitStart);
    formData.append("visitEndDate", visitEnd);
    if (passportFile) formData.append("passport", passportFile);
    if (flightFile) formData.append("flight", flightFile);
    formData.append("consents", consents);
    await submitApplication(formData);
  }

  function closeSuccessDialog() {
    setSuccessOpen(false);
    router.push("/player/home?promoApplied=1");
    router.refresh();
  }

  if (loadFailed) {
    return (
      <div className="mx-auto min-h-screen max-w-[640px] px-4 py-12" style={{ color: INK }}>
        <p role="alert" className="text-center text-[13px] font-bold text-[color:var(--tone-danger-ink)]">
          申込状況を取得できませんでした。時間をおいて再度お試しください。
        </p>
      </div>
    );
  }

  if (promotion === undefined || existing === undefined) {
    return (
      <div className="mx-auto min-h-screen max-w-[640px] px-4 py-12" style={{ color: INK }}>
        <p className="text-center text-[13px] opacity-60">読み込み中...</p>
      </div>
    );
  }

  if (!promotion) {
    return (
      <div className="mx-auto min-h-screen max-w-[640px] px-4 py-12" style={{ color: INK }}>
        <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
          ENTRY
        </p>
        <h1 className="mt-2 text-[30px] font-black">申込対象が見つかりません</h1>
        <Link href="/player/home" className="mt-6 inline-flex text-[13px] font-black" style={{ color: PINK }}>
          ← ホームに戻る
        </Link>
      </div>
    );
  }

  if (existing) {
    return (
      <div className="mx-auto min-h-screen max-w-[640px] px-4 py-10" style={{ color: INK }}>
        <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>
          ENTRY COMPLETE
        </p>
        <h1 className="mt-2 text-[28px] font-black">{promotion.title}</h1>
        <div
          className="mt-6 rounded-[6px] border p-5"
          style={{ borderColor: BORDER, background: "rgba(var(--overlay-rgb),0.02)" }}
        >
          <span
            className="inline-flex rounded-full px-3 py-1 text-[10px] font-black"
            style={{
              background: existing.adminStatus === "approved" ? "#00772f" : SURFACE_MUTED,
              color: existing.adminStatus === "approved" ? "#fff" : INK,
            }}
          >
            {existing.adminStatus === "approved" ? "管理者承認済み" : "管理者承認待ち"}
          </span>
          <h2 className="mt-4 text-[18px] font-black">この特典には申し込み済みです</h2>
          <p className="mt-2 text-[13px] opacity-65">
            訪問予定: {existing.visitStartDate} 〜 {existing.visitEndDate}
          </p>
          <p className="mt-1 text-[13px] font-bold" style={{ color: PINK }}>
            会場：{promotionVenue(promotion)}
          </p>
          {existing.adminStatus === "pending" && (
            <p className="mt-3 text-[12px] leading-5 opacity-65">
              管理者の承認後、対象店舗の来店予定一覧へ情報が共有されます。
            </p>
          )}
          <Link
            href="/player/home"
            className="mt-5 inline-flex h-11 items-center rounded-full px-5 text-[12px] font-black"
            style={{ background: ACCENT, color: DARK }}
          >
            ホームで適用状況を見る
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-screen max-w-[640px] px-4 pb-20 pt-8" style={{ color: INK }}>
      <Link href={`/promotions/${id}`} className="text-[12px] font-black" style={{ color: PINK }}>
        ← 特典詳細へ戻る
      </Link>

      <header className="mt-7">
        <p className="text-[10px] font-black tracking-[0.2em]" style={{ color: PINK }}>
          MEMBER BENEFIT ENTRY
        </p>
        <h1 className="mt-2" style={{ ...headingEn, color: INK, fontSize: "clamp(34px, 10vw, 52px)" }}>
          MEMBER BENEFIT ENTRY.
        </h1>
        <h2 className="mt-3 text-[20px] font-black leading-7">{promotion.title}</h2>
        {promotion.summary && (
          <p className="mt-2 text-[13px] leading-6 opacity-65">{promotion.summary}</p>
        )}
        <p className="mt-2 text-[13px] font-black leading-6" style={{ color: PINK }}>
          会場：{promotionVenue(promotion)}
        </p>
      </header>

      {promotion.imageKey && (
        <div className="relative mt-6 aspect-[16/8] overflow-hidden rounded-[6px]">
          <Image
            src={promotion.imageKey}
            alt=""
            fill
            sizes="(max-width: 640px) 100vw, 640px"
            className="object-cover"
          />
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="mt-6 space-y-5 rounded-[6px] border p-5"
        style={{ borderColor: BORDER, background: "rgba(var(--overlay-rgb),0.02)" }}
      >
        <div>
          <label htmlFor="promo-entry-name" className="mb-2 block text-[10px] font-black tracking-[0.16em]" style={{ color: PINK }}>
            本名（パスポート表記）*
          </label>
          <input
            className={inputCls}
            id="promo-entry-name"
            value={realName}
            onChange={(event) => setRealName(event.target.value.toUpperCase())}
            placeholder="TARO YAMADA"
          />
        </div>

        <div>
          <label htmlFor="promo-entry-country" className="mb-2 block text-[10px] font-black tracking-[0.16em]" style={{ color: PINK }}>
            訪問予定国 *
          </label>
          <select
            className={`${inputCls} appearance-none`}
            id="promo-entry-country"
            value={countryId}
            onChange={(event) => setCountryId(event.target.value)}
          >
            {countries
              .filter(
                (country) =>
                  country.status === "active" &&
                  (promotion.targetAllRooms !== false ||
                    promotion.targetRooms?.some((room) => room.countryId === country.id)),
              )
              .map((country) => (
                <option key={country.id} value={country.id}>
                  {country.name}
                </option>
              ))}
          </select>
        </div>

        {reusable?.countryId === countryId && (
          <label
            className="flex cursor-pointer items-start gap-3 rounded-[4px] border-2 px-4 py-4 text-[13px] leading-6"
            style={{ borderColor: reuseDocuments ? ACCENT : "var(--surface-5)" }}
          >
            <input
              type="checkbox"
              className="mt-1 h-5 w-5 shrink-0"
              checked={reuseDocuments}
              onChange={(event) => setReuseDocuments(event.target.checked)}
            />
            <span>
              <span className="block font-black">提出済みのパスポートと航空券を使う</span>
              <span className="block opacity-80">
                訪問予定: {reusable.visitStartDate} 〜 {reusable.visitEndDate}（前回の申込と同じ期間で申し込みます）
              </span>
              <span className="block text-[11px] opacity-70">期間や書類が違う場合は、チェックを外して入力してください。</span>
            </span>
          </label>
        )}

        {!reuse && (<>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="promo-entry-start" className="mb-2 block text-[10px] font-black tracking-[0.16em]" style={{ color: PINK }}>
              訪問開始日 *
            </label>
            <input
              type="date"
              min={visitToday}
              className={inputCls}
              id="promo-entry-start"
              value={visitStart}
              onChange={(event) => setVisitStart(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="promo-entry-end" className="mb-2 block text-[10px] font-black tracking-[0.16em]" style={{ color: PINK }}>
              訪問終了日 *
            </label>
            <input
              type="date"
              min={visitStart || visitToday}
              className={inputCls}
              id="promo-entry-end"
              value={visitEnd}
              onChange={(event) => setVisitEnd(event.target.value)}
            />
          </div>
        </div>

        <div>
          <label htmlFor="promo-entry-passport" className="mb-2 block text-[10px] font-black tracking-[0.16em]" style={{ color: PINK }}>
            パスポート顔写真 {promotion.requiresPassport !== false ? "（必須）" : "（任意）"}
          </label>
          <div className="rounded-[4px] border-2 border-dashed px-4 py-6" style={{ borderColor: "var(--surface-5)" }}>
            <input
              id="promo-entry-passport"
              ref={passportRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="w-full min-w-0 max-w-full text-[12px]"
            />
          </div>
          <p className="mt-1 text-[11px] opacity-70">JPEG / PNG / WebP、最大10MB</p>
        </div>

        <div>
          <label htmlFor="promo-entry-flight" className="mb-2 block text-[10px] font-black tracking-[0.16em]" style={{ color: PINK }}>
            航空券画像 {promotion.requiresFlightTicket !== false ? "（必須）" : "（任意）"}
          </label>
          <div className="rounded-[4px] border-2 border-dashed px-4 py-6" style={{ borderColor: "var(--surface-5)" }}>
            <input
              id="promo-entry-flight"
              ref={flightRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="w-full min-w-0 max-w-full text-[12px]"
            />
          </div>
          <p className="mt-1 text-[11px] opacity-70">JPEG / PNG / WebP、最大10MB</p>
        </div>
        </>)}

        <section aria-label="利用規約への同意" className="space-y-3">
          <div
            data-i18n-content
            className="rounded-[4px] px-4 py-3 text-[12px] leading-6"
            style={{ background: "rgba(var(--overlay-rgb),0.04)" }}
          >
            <p className="font-black">この特典の提供条件</p>
            <p className="mt-1 opacity-80">
              {promotion.title}（会場：{promotionVenue(promotion)}）。対象ゲーム・レート・必要プレイ時間・付与ポイントなどの条件は
              <Link href={`/promotions/${promotion.id}`} target="_blank" className="font-bold underline underline-offset-2">
                特典の詳細
              </Link>
              をご確認ください。
            </p>
          </div>
          {needsKeyConsent ? (
            <KeyConsentChecklist
              checked={keyConsents}
              onChange={(next) => {
                setKeyConsents(next);
                if (allKeyItemsChecked(next)) setConsentError("");
              }}
              disabled={submitting}
              error={consentError}
            />
          ) : (
            <div
              className="rounded-[6px] border p-4"
              style={{ borderColor: consentError ? "#dc1e32" : "rgba(var(--overlay-rgb),0.15)" }}
            >
              <SingleConsentCheckbox
                text={PROMO_CONSENT_TEXT}
                checked={promoConsent}
                onChange={(next) => {
                  setPromoConsent(next);
                  if (next) setConsentError("");
                }}
                disabled={submitting}
              />
              {consentError && <p className="mt-2 text-[12px] font-bold" style={{ color: "#dc1e32" }}>{consentError}</p>}
            </div>
          )}
        </section>

        {submitError && (
          <p
            ref={submitErrorRef}
            role="alert"
            tabIndex={-1}
            className="rounded-[4px] p-3 text-[13px] font-bold leading-6"
            style={{ color: "var(--tone-danger-ink)", background: "var(--tone-danger-bg)" }}
          >
            {submitError}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="flex h-13 w-full items-center justify-center rounded-full text-[14px] font-black tracking-[0.08em] disabled:opacity-50"
          style={{ background: ACCENT, color: DARK }}
        >
          {submitting ? "送信中..." : "同意して申し込む"}
        </button>
      </form>

      <Modal
        open={successOpen}
        onClose={closeSuccessDialog}
        title="申し込みが完了しました"
        footer={
          <button
            type="button"
            onClick={closeSuccessDialog}
            className="flex min-h-11 w-full items-center justify-center rounded-full px-6 text-[13px] font-black sm:w-auto"
            style={{ background: ACCENT, color: DARK }}
          >
            ホームで申込状況を見る
          </button>
        }
      >
        <div className="py-2 text-center">
          <div
            className="mx-auto flex h-16 w-16 items-center justify-center rounded-full text-[30px] font-black"
            style={{ background: `color-mix(in srgb, var(--accent) 12%, transparent)`, color: PINK }}
            aria-hidden="true"
          >
            ✓
          </div>
          <p className="mt-5 text-[18px] font-black">会員限定特典への申し込みを受け付けました。</p>
          <p className="mt-2 text-[13px] leading-6 opacity-65">
            管理者が内容を確認します。承認状況はプレイヤーホームから確認できます。
          </p>
        </div>
      </Modal>
    </div>
  );
}
