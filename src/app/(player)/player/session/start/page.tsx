"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  startSession,
  getActiveSession,
  getApprovedRoomsForPlayer,
  getTablesForRoom,
  getPlayerOccupiedSeats,
  reportSeatConflict,
  type PlayerOccupiedSeat,
} from "@/lib/actions/sessions";
import { INK, PINK, headingEn, BORDER, inputCls, DARK, ACCENT } from "@/lib/theme";
import { SeatMap } from "@/components/ui/seat-map";
import { toast } from "@/components/ui/toaster";
import { Modal } from "@/components/ui/modal";
import { fetchJson } from "@/lib/api/fetch-json";
import { addDays, dateKey, FALLBACK_TIMEZONE } from "@/lib/time/zoned-date";
import { startTimeOptions, type StartTimeOption } from "@/lib/sessions/start-backdate";
import { isTimedCash, type TimedCashCampaign } from "@/lib/sessions/timed-cash";
import { parseStoreEndTime, validateScheduledEnd } from "@/lib/sessions/scheduled-end";

type Room = Awaited<ReturnType<typeof getApprovedRoomsForPlayer>>[number];
type Table = Awaited<ReturnType<typeof getTablesForRoom>>[number];

type MyPromoApp = {
  id: string;
  promotionId: string;
  promotionTitle: string;
  promotionVenue: string | null;
  targetAllRooms: boolean;
  targetRoomIds: string[];
  adminStatus: string;
  visitEndDate: string;
  countryId: string;
  promotionDisplayStart: string | null;
  promotionDisplayEnd: string | null;
  timedCashCampaign: TimedCashCampaign | null;
};

export default function SessionStartPage() {
  const router = useRouter();
  const { data: sessionData, status } = useSession();

  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomData, setRoomData] = useState<{
    roomId: string; tables: Table[]; occupied: PlayerOccupiedSeat[]; loading: boolean; error: string;
  }>({ roomId: "", tables: [], occupied: [], loading: false, error: "" });
  const roomLoadVersion = useRef(0);
  const [roomLoadAttempt, setRoomLoadAttempt] = useState(0);
  const [roomsError, setRoomsError] = useState("");
  const [roomsLoadAttempt, setRoomsLoadAttempt] = useState(0);
  const [startCheckRequired, setStartCheckRequired] = useState(false);
  const [startError, setStartError] = useState("");
  const [isLoadingRooms, setIsLoadingRooms] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitting = useRef(false);
  const reporting = useRef(false);
  const [conflictTarget, setConflictTarget] = useState<PlayerOccupiedSeat | null>(null);
  const [isReportingConflict, setIsReportingConflict] = useState(false);

  // 特典選択（このアプリで管理する稼働は特典稼働のみ。通常稼働は廃止）
  const [myPromotions, setMyPromotions] = useState<MyPromoApp[]>([]);
  const [selectedPromoId, setSelectedPromoId] = useState("");

  // 稼働開始ダイアログ & 時間調整
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [specifyStartTime, setSpecifyStartTime] = useState(false);
  const [startTimeInput, setStartTimeInput] = useState("");
  const [normalStartedMinutesAgo, setNormalStartedMinutesAgo] = useState(0);
  const [normalStartOptions, setNormalStartOptions] = useState<StartTimeOption[]>([]);
  const [endBaseDate, setEndBaseDate] = useState("");
  const [endDayOffset, setEndDayOffset] = useState(0);
  const [endHour, setEndHour] = useState("");
  const [endMinute, setEndMinute] = useState("");

  // 選択状態
  const [countryId, setCountryId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [tableId, setTableId] = useState("");
  const [seatNo, setSeatNo] = useState<number | null>(null);
  const [selectedRateId, setSelectedRateId] = useState("");

  const playerId = sessionData?.user?.id ?? "";
  const isPlayer = status === "authenticated" && sessionData?.user?.role === "player";

  // 取得済みのテーブル・空席は、取得対象の店舗が現在の選択と一致するときだけ使う。
  const currentRoomData = roomData.roomId === roomId ? roomData : null;
  const tables = currentRoomData?.tables ?? [];
  const occupiedSeats = currentRoomData?.occupied ?? [];
  const tablesLoading = Boolean(roomId) && (!currentRoomData || currentRoomData.loading);
  const tablesError = currentRoomData?.error ?? "";

  useEffect(() => {
    if (!isPlayer || !playerId) return;
    let cancelled = false;
    setIsLoadingRooms(true);
    setRoomsError("");
    async function load() {
      try {
        // 既存稼働への遷移を、特典や店舗の取得障害で妨げない。
        const activeSession = await getActiveSession(playerId);
        if (cancelled) return;
        if (activeSession) {
          router.replace("/player/session/active");
          return;
        }
        const [r, promoRes] = await Promise.all([
          getApprovedRoomsForPlayer(playerId),
          fetchJson<{ applications?: MyPromoApp[] }>("/api/promo/me"),
        ]);
        if (cancelled) return;
        const apps = (promoRes.applications ?? []).filter(
          (application) => application.adminStatus === "approved" && application.promotionId
            && r.some((room) => {
              const today = dateKey(Date.now(), room.country?.timezone ?? FALLBACK_TIMEZONE);
              const appliesToRoom = application.targetAllRooms
                ? room.countryId === application.countryId
                : application.targetRoomIds.includes(room.id);
              return appliesToRoom && application.visitEndDate >= today
                && (!application.promotionDisplayStart || application.promotionDisplayStart <= today)
                && (!application.promotionDisplayEnd || application.promotionDisplayEnd >= today);
            }),
        );
        setRooms(r);
        setMyPromotions(apps);
        setSelectedPromoId(apps[0]?.id ?? "");
        setCountryId("");
        setRoomId("");
        setIsLoadingRooms(false);
      } catch (error) {
        if (cancelled) return;
        console.error("[player/session/start] initial data", error);
        setRoomsError("稼働開始に必要な情報を取得できませんでした。");
        setIsLoadingRooms(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [isPlayer, playerId, router, roomsLoadAttempt]);

  useEffect(() => {
    let cancelled = false;
    const version = ++roomLoadVersion.current;
    setTableId("");
    setSeatNo(null);
    setSelectedRateId("");
    setConflictTarget(null);
    setRoomData({ roomId, tables: [], occupied: [], loading: Boolean(roomId), error: "" });
    if (roomId) {
      Promise.all([getTablesForRoom(roomId), getPlayerOccupiedSeats(roomId)])
        .then(([loadedTables, occupied]) => {
          if (!cancelled) setRoomData({ roomId, tables: loadedTables, occupied, loading: false, error: "" });
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          console.error("[player/session/start] tables and seats", error);
          setRoomData({ roomId, tables: [], occupied: [], loading: false, error: "テーブル・空席情報を取得できませんでした。" });
        });
    }
    return () => { cancelled = true; roomLoadVersion.current = version + 1; };
  }, [roomId, roomLoadAttempt]);

  async function refreshOccupiedSeats() {
    if (!roomId) return [];
    const version = roomLoadVersion.current;
    try {
      const occupied = await getPlayerOccupiedSeats(roomId);
      if (version !== roomLoadVersion.current) return [];
      setRoomData(current => current.roomId === roomId ? { ...current, occupied } : current);
      return occupied;
    } catch (error) {
      if (version !== roomLoadVersion.current) return [];
      console.error("[player/session/start] refresh seats", error);
      setRoomData(current => current.roomId === roomId
        ? { ...current, tables: [], occupied: [], loading: false, error: "テーブル・空席情報を取得できませんでした。" }
        : current);
      return [];
    }
  }

  // 国フィルター
  const countries = useMemo(() => {
    const seen = new Set<string>();
    return rooms
      .filter((r) => r.country && !seen.has(r.countryId) && seen.add(r.countryId))
      .map((r) => r.country!);
  }, [rooms]);

  // 選択中特典 & その対象店舗（rooms内に存在するもの）
  const selectedPromo = useMemo(
    () => myPromotions.find((a) => a.id === selectedPromoId) ?? null,
    [myPromotions, selectedPromoId]
  );
  const promoRooms = useMemo(() => {
    if (!selectedPromo || selectedPromo.targetAllRooms) return [] as Room[];
    const ids = new Set(selectedPromo.targetRoomIds);
    return rooms.filter((r) => ids.has(r.id));
  }, [selectedPromo, rooms]);
  // 特典が特定店舗を対象にしていて、店舗が1つに定まるなら自動選択する
  const promoLocksRoom = Boolean(selectedPromo && !selectedPromo.targetAllRooms && promoRooms.length === 1);

  useEffect(() => {
    if (!selectedPromo || selectedPromo.targetAllRooms) return;
    if (promoRooms.length === 1) {
      // 訪問国・ポーカールームを特典の対象店舗から自動設定（毎回選ぶ必要をなくす）
      setCountryId(promoRooms[0].countryId);
      setRoomId(promoRooms[0].id);
    } else if (promoRooms.length > 1) {
      // 複数対象: 国はその範囲に寄せ、店舗は特典対象内から選ばせる
      setCountryId((prev) => (promoRooms.some((r) => r.countryId === prev) ? prev : promoRooms[0].countryId));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPromoId, promoRooms.length]);

  const filteredRooms = useMemo(() => {
    // 特典が特定店舗を対象にしている場合は、その店舗だけを選択肢にする
    if (selectedPromo && !selectedPromo.targetAllRooms && promoRooms.length > 0) return promoRooms;
    return countryId ? rooms.filter((r) => r.countryId === countryId) : rooms;
  }, [rooms, countryId, selectedPromo, promoRooms]);

  const selectedTable = tables.find((t) => t.id === tableId);
  // 複数レート対応: rateOptionsがあればそちらを優先、なければrateOptionのみ
  const availableRates = selectedTable
    ? ((selectedTable as any).rateOptions?.length > 0
      ? (selectedTable as any).rateOptions.filter((r: any) => r.status === "active")
      : selectedTable.rateOption?.status === "active" ? [selectedTable.rateOption] : [])
    : [];
  const selectedRate = availableRates.find((r: any) => r.id === selectedRateId)
    ?? (availableRates.length === 1 ? availableRates[0] : null);
  const selectedRoom = rooms.find((r) => r.id === roomId);
  const roomTimezone = selectedRoom?.country?.timezone ?? FALLBACK_TIMEZONE;
  const timedCash = isTimedCash(selectedPromo?.timedCashCampaign, roomId, selectedRate?.label ?? "", dateKey(Date.now(), roomTimezone));
  const endDate = endBaseDate ? addDays(endBaseDate, endDayOffset) : "";
  const hasValidEndTime = /^(?:[01]?\d|2[0-3])$/.test(endHour) && /^[0-5]?\d$/.test(endMinute);
  const endTimeInput = hasValidEndTime && endDate ? `${endDate}T${endHour.padStart(2, "0")}:${endMinute.padStart(2, "0")}` : "";
  const scheduledEndAt = timedCash ? parseStoreEndTime(endTimeInput, roomTimezone) : null;
  const endTimePassed = scheduledEndAt !== null && scheduledEndAt.getTime() <= Date.now();
  // 入力欄の見本（placeholder）を入力済みと見間違えて開始できないことがあったため、足りない欄を名指しで示す。
  const endTimeHint = !endHour && !endMinute
    ? "終了する「時」と「分」を入力してください"
    : !endHour
      ? "「時」が未入力です（例：夜9時なら 21）"
      : !endMinute
        ? "「分」が未入力です（ちょうどなら 0）"
        : !/^(?:[01]?\d|2[0-3])$/.test(endHour)
          ? "「時」は 0〜23 で入力してください"
          : !/^[0-5]?\d$/.test(endMinute)
            ? "「分」は 0〜59 で入力してください"
            : "終了する時・分を確認してください";
  const selectedTableSeats = selectedTable
    ? Array.from({ length: selectedTable.seatCount }, (_, index) => {
        const occupied = occupiedSeats.find(
          (item) => item.tableId === selectedTable.id && item.seatNo === index + 1,
        );
        return {
          seatNo: index + 1,
          status: occupied?.status ?? ("empty" as const),
          playerName: occupied ? (occupied.isOwnSession ? "自分" : "使用中") : undefined,
        };
      })
    : [];

  if (status === "loading" || (isPlayer && isLoadingRooms)) {
    return (
      <div className="min-h-screen px-4 py-10 flex justify-center items-center" style={{ background: "var(--canvas)", color: INK }}>
        <div className="animate-spin h-8 w-8 rounded-full border-4 border-t-transparent" style={{ borderColor: `${ACCENT} transparent transparent transparent` }} />
      </div>
    );
  }

  if (status !== "authenticated" || sessionData?.user?.role !== "player") {
    return (
      <div className="min-h-screen px-4 py-10" style={{ background: "var(--canvas)", color: INK }}>
        <div className="rounded-[6px] border px-6 py-8" style={{ borderColor: BORDER, background: "transparent" }}>
          プレイヤーとしてログインしてください。
        </div>
      </div>
    );
  }

  if (roomsError) {
    return (
      <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "var(--canvas)", color: INK }}>
        <h1 className="text-[40px] md:text-[56px] leading-none mb-6" style={headingEn}>Start</h1>
        <div role="alert" className="rounded-[6px] border px-6 py-5 space-y-4" style={{ borderColor: BORDER }}>
          <p className="text-[14px]">{roomsError}</p>
          <button type="button" className="rounded-full border px-5 py-2 text-[13px] font-bold" style={{ borderColor: BORDER, background: ACCENT, color: DARK }} onClick={() => setRoomsLoadAttempt(value => value + 1)}>
            再試行
          </button>
        </div>
      </div>
    );
  }

  if (rooms.length === 0 && !isLoadingRooms) {
    return (
      <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "var(--canvas)", color: INK }}>
        <h1 className="text-[40px] md:text-[56px] leading-none mb-6" style={headingEn}>Start</h1>
        <div className="rounded-[6px] border px-6 py-5" style={{ borderColor: BORDER, background: "transparent" }}>
          <p className="text-[10px] font-black tracking-[0.18em] mb-1" style={{ color: PINK }}>WARNING</p>
          <p className="text-[14px]">利用できる店舗がありません。特典申込を送信し、管理者の承認を受けてください。</p>
        </div>
      </div>
    );
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!roomId || !selectedTable || seatNo === null || tablesLoading || tablesError) {
      toast("店舗・テーブル・席を選択してください", "danger");
      return;
    }
    if (!selectedRate) {
      toast("選択したテーブルに固定レートが設定されていません", "danger");
      return;
    }
    if (!startCheckRequired) setStartError("");
    setSpecifyStartTime(false);
    setStartTimeInput("");
    setNormalStartedMinutesAgo(0);
    setNormalStartOptions(startTimeOptions(Date.now(), roomTimezone));
    setEndBaseDate(dateKey(Date.now(), roomTimezone));
    setEndDayOffset(0);
    setEndHour("");
    setEndMinute("");
    setConfirmOpen(true);
  }

  async function reconcileStart() {
    try {
      const activeSession = await getActiveSession(playerId);
      setStartCheckRequired(false);
      if (activeSession) {
        setStartError("");
        setConfirmOpen(false);
        router.push("/player/session/active");
      } else {
        setStartError("現在進行中の稼働は見つかりませんでした。必要であれば、もう一度開始してください。");
      }
    } catch (error) {
      console.error("[player/session/start] reconcile start", error);
      setStartCheckRequired(true);
      setStartError("開始結果を確認できませんでした。稼働状況を再確認してください。");
    }
  }

  async function executeStartSession() {
    if (submitting.current) return;
    submitting.current = true;
    setIsSubmitting(true);
    try {
      if (startCheckRequired) {
        await reconcileStart();
        return;
      }
      if (!roomId || !selectedTable || seatNo === null || tablesLoading || tablesError) return;
      setStartError("");
      if (timedCash && !scheduledEndAt) {
        setStartError("終了予定日時を入力してください");
        return;
      }
      const now = new Date();
      const requestedStart = timedCash && specifyStartTime ? parseStoreEndTime(startTimeInput, roomTimezone) : now;
      if (!requestedStart || requestedStart > now || now.getTime() - requestedStart.getTime() > 60 * 60_000) {
        setStartError("開始時刻は現在から1時間前までで入力してください");
        return;
      }
      const startedMinutesAgo = timedCash ? (specifyStartTime ? Math.floor((now.getTime() - requestedStart.getTime()) / 60_000) : 0) : normalStartedMinutesAgo;
      const endError = scheduledEndAt ? validateScheduledEnd(scheduledEndAt, new Date(now.getTime() - startedMinutesAgo * 60_000), now) : null;
      if (endError) { setStartError(endError); return; }
      // 開始時刻はサーバー側の現在時刻から「何分前か」で確定する（端末時計は使わない）。
      const result = await startSession({ roomId, tableId, seatNo, startedAt: new Date().toISOString(), startedMinutesAgo, rateOptionId: selectedRate?.id, promoApplicationId: selectedPromoId, scheduledEndAt: scheduledEndAt?.toISOString() });
      if (result.success) {
        setConfirmOpen(false);
        toast("稼働を開始しました", "success");
        router.push("/player/session/active");
      } else {
        if (result.error.includes("既にアクティブなセッション")) {
          setStartCheckRequired(true);
          await reconcileStart();
          return;
        }
        setStartError(result.error);
        if (result.error.includes("使用中") || result.error.includes("重複")) {
          toast(result.error, "danger");
          setConfirmOpen(false);
          const occupied = await refreshOccupiedSeats();
          const target = occupied.find(item => item.tableId === tableId && item.seatNo === seatNo);
          if (target) setConflictTarget(target);
        }
      }
    } catch (error) {
      console.error("[player/session/start] submit", error);
      // 応答を失った場合も保存済みの可能性がある。現在の稼働状況を再確認するまで再送しない。
      setStartCheckRequired(true);
      await reconcileStart();
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  }

  async function submitConflictReport() {
    if (!conflictTarget || reporting.current) return;
    reporting.current = true;
    setIsReportingConflict(true);
    try {
      const result = await reportSeatConflict({
        sessionId: conflictTarget.sessionId,
        tableId: conflictTarget.tableId,
        seatNo: conflictTarget.seatNo,
      });
      if (result.success) {
        toast("店舗へ終了押し忘れを報告しました", "success");
        setConflictTarget(null);
      } else {
        toast(result.error, "danger");
        if (result.error.includes("解放")) setConflictTarget(null);
      }
      const occupied = await refreshOccupiedSeats();
      if (!result.success) {
        setConflictTarget(occupied.find(item => item.sessionId === conflictTarget.sessionId && item.tableId === conflictTarget.tableId && item.seatNo === conflictTarget.seatNo) ?? null);
      }
    } catch (error) {
      console.error("[player/session/start] report conflict", error);
      toast("報告結果を確認できませんでした。空席情報を再取得します。", "danger");
      const occupied = await refreshOccupiedSeats();
      const current = occupied.find(item => item.sessionId === conflictTarget.sessionId && item.tableId === conflictTarget.tableId && item.seatNo === conflictTarget.seatNo);
      if (current) setConflictTarget(current);
      else setConflictTarget(null);
    } finally {
      reporting.current = false;
      setIsReportingConflict(false);
    }
  }

  return (
    <div className="min-h-screen px-4 py-10 max-w-3xl mx-auto" style={{ background: "var(--canvas)", color: INK }}>
      <div className="mb-8">
        <h1 className="text-[40px] md:text-[56px] leading-none" style={headingEn}>Start</h1>
        {/* opacity で薄めるとコントラスト比が 4.5 を割るため、ink トークンで落とす。 */}
        <p className="text-[13px] mt-2 text-[color:var(--ink-3)]">店舗・テーブル・席を選択</p>
      </div>

      <div
        className="rounded-[6px] border px-6 py-8 max-w-[560px]"
        style={{ borderColor: BORDER, background: "transparent" }}
      >
        <form onSubmit={handleFormSubmit} className="space-y-5">
          {/* 適用する特典（このアプリで管理する稼働は特典稼働のみ） */}
          <div className="rounded-[6px] border p-4" style={{ borderColor: `${BORDER}88`, background: "rgba(var(--overlay-rgb),0.02)" }}>
            <label htmlFor="session-start-promotion" className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              適用する特典 <span className="text-[#c62828]">*</span>
            </label>
            {myPromotions.length > 0 ? (
              <select
                className={inputCls + " appearance-none text-[13px]"}
                id="session-start-promotion"
                disabled={isSubmitting || isReportingConflict}
                value={selectedPromoId}
                onChange={(e) => setSelectedPromoId(e.target.value)}
              >
                {myPromotions.map((app) => (
                  <option key={app.id} value={app.id}>
                    {app.promotionTitle}
                    {app.promotionVenue ? `（${app.promotionVenue}）` : ""}
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-[12px] font-bold text-[color:var(--danger-ink)]">
                現在、承認済みの適用中特典がありません。特典に申し込み・承認されると稼働を開始できます。
              </p>
            )}
            {promoLocksRoom && promoRooms[0] && (
              <p className="mt-2 text-[11px] font-bold" style={{ color: "var(--ink-3)" }}>
                会場：{promoRooms[0].name}（{promoRooms[0].country?.name}）— 特典から自動選択
              </p>
            )}
          </div>

          {/* 訪問国（特典で店舗が確定する場合は非表示） */}
          {!promoLocksRoom && (
            <div>
              <label htmlFor="session-start-country" className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
                訪問国 <span className="text-[#c62828]">*</span>
              </label>
              <select
                className={inputCls + " appearance-none"}
                id="session-start-country"
                disabled={isSubmitting || isReportingConflict}
                value={countryId}
                onChange={(e) => { setCountryId(e.target.value); setRoomId(""); setTableId(""); }}
              >
                <option value="">選択してください</option>
                {countries.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* ポーカールーム（特典で店舗が確定する場合は非表示） */}
          {!promoLocksRoom && (
          <div>
            <label htmlFor="session-start-room" className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              ポーカールーム <span className="text-[#c62828]">*</span>
            </label>
            <select
              className={inputCls + " appearance-none"}
              id="session-start-room"
                disabled={isSubmitting || isReportingConflict}
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
            >
              <option value="">選択してください</option>
              {filteredRooms.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>
          )}

          {tablesLoading && <p role="status" className="text-[13px]">テーブル・空席情報を読み込み中...</p>}
          {tablesError && (
            <div role="alert" className="rounded border p-4 space-y-3" style={{ borderColor: BORDER }}>
              <p className="text-[13px]">{tablesError}</p>
              <button type="button" className="rounded-full border px-5 py-2 text-[13px] font-bold" style={{ borderColor: BORDER, background: ACCENT, color: DARK }} onClick={() => setRoomLoadAttempt(value => value + 1)}>
                再試行
              </button>
            </div>
          )}

          {/* テーブル */}
          <div>
            <label htmlFor="session-start-table" className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              テーブル <span className="text-[#c62828]">*</span>
            </label>
            <select
              className={inputCls + " appearance-none disabled:opacity-40"}
              id="session-start-table"
              value={tableId}
              onChange={(e) => { setTableId(e.target.value); setSeatNo(null); }}
              disabled={isSubmitting || isReportingConflict || !roomId || tablesLoading || !!tablesError}
            >
              <option value="">選択してください</option>
              {tables.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>

          {/* テーブルレート */}
          <div>
            <label htmlFor="session-start-rate" className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              レート <span className="text-[#c62828]">*</span>
            </label>
            {availableRates.length > 1 ? (
              <select
                className="w-full rounded-[4px] border border-[color:var(--surface-5)] bg-[color:var(--surface-4)] px-3 py-3 text-[14px] font-black text-[color:var(--ink-1)]"
                id="session-start-rate"
                disabled={isSubmitting || isReportingConflict}
                value={selectedRateId}
                onChange={(e) => setSelectedRateId(e.target.value)}
              >
                <option value="">レートを選択してください</option>
                {availableRates.map((r: any) => (
                  <option key={r.id} value={r.id}>{r.label}</option>
                ))}
              </select>
            ) : selectedRate ? (
              <div
                className="rounded-[4px] border px-3 py-3"
                style={{ borderColor: "rgba(232, 25, 44, 0.3)" }}
                aria-live="polite"
              >
                <div className="text-[14px] font-black">{selectedRate.label}</div>
                <div className="mt-0.5 text-[11px]" style={{ opacity: 0.6 }}>
                  {selectedRate.amountMinor > 0 ? `${selectedRate.amountMinor.toLocaleString()} ${selectedRate.currencyCode}` : selectedRate.currencyCode}
                </div>
              </div>
            ) : (
              <p className="text-[12px]" style={{ opacity: 0.7 }}>
                {selectedTable
                  ? "このテーブルのレートが未設定です。店舗スタッフへ確認してください"
                  : "テーブルを選択するとレートが表示されます"}
              </p>
            )}
          </div>

          {/* 席番号 */}
          <div>
            <label className="text-[10px] font-black tracking-[0.18em] mb-2 block" style={{ color: PINK }}>
              席番号 <span className="text-[#c62828]">*</span>
            </label>
            {selectedTable ? (
              <>
                <SeatMap
                  seatCount={selectedTable.seatCount}
                  seats={selectedTableSeats}
                  selectedSeat={seatNo}
                  allowOccupied
                  onSelect={(selectedSeatNo) => {
                    if (submitting.current || reporting.current) return;
                    const occupied = occupiedSeats.find(
                      (item) =>
                        item.tableId === selectedTable.id &&
                        item.seatNo === selectedSeatNo,
                    );
                    if (occupied) {
                      setConflictTarget(occupied);
                      return;
                    }
                    setSeatNo(selectedSeatNo);
                  }}
                />
              </>
            ) : (
              <p className="text-[12px]" style={{ opacity: 0.7 }}>テーブルを選択してください</p>
            )}
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={isSubmitting || isReportingConflict || tablesLoading || !!tablesError || !selectedRate}
            className="w-full rounded-full border-2 px-6 py-4 text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
            style={{ borderColor: BORDER, background: ACCENT, color: DARK }}
          >
            {isSubmitting ? "処理中..." : "稼働を開始する"}
          </button>
        </form>
      </div>

      {/* 稼働開始確認・時間調整モーダル */}
      <Modal
        open={confirmOpen}
        onClose={() => {
          if (!isSubmitting) setConfirmOpen(false);
        }}
        title="稼働開始の確認"
        footer={
          <div className="flex items-center justify-end gap-3 w-full">
            <button
              type="button"
              className="rounded-full border px-5 py-2 text-[13px] font-bold"
              style={{ borderColor: BORDER, background: "transparent", color: INK }}
              onClick={() => setConfirmOpen(false)}
              disabled={isSubmitting}
            >
              キャンセル
            </button>
            <button
              type="button"
              className="rounded-full border px-6 py-2.5 text-[13px] font-black disabled:opacity-50"
              style={{ borderColor: BORDER, background: ACCENT, color: DARK }}
              onClick={executeStartSession}
              disabled={isSubmitting || (!startCheckRequired && timedCash && !scheduledEndAt)}
            >
              {isSubmitting ? "確認中..." : startCheckRequired ? "稼働状況を再確認" : "この時刻で稼働開始"}
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-[13px]">
          {startError && <p role="alert" className="rounded border p-3" style={{ borderColor: BORDER }}>{startError}</p>}
          <div className="rounded border p-3 space-y-1.5" style={{ borderColor: `${BORDER}66`, background: "rgba(var(--overlay-rgb),0.02)" }}>
            <div className="flex justify-between text-[12px]">
              <span className="text-[color:var(--ink-2)]">ポーカールーム:</span>
              <span className="font-bold text-[color:var(--ink-1)]">{selectedRoom?.name ?? "-"}</span>
            </div>
            <div className="flex justify-between text-[12px]">
              <span className="text-[color:var(--ink-2)]">座席:</span>
              <span className="font-bold text-[color:var(--ink-1)]">
                {selectedTable?.name ?? "-"} ／ 席 #{seatNo ?? "-"}
              </span>
            </div>
            <div className="flex justify-between text-[12px]">
              <span className="text-[color:var(--ink-2)]">適用レート:</span>
              <span className="font-bold text-[color:var(--info-ink)]">
                {selectedRate?.label ?? "-"} ({selectedRate?.amountMinor.toLocaleString()} {selectedRate?.currencyCode})
              </span>
            </div>
          </div>

          <div className="border-t pt-3" style={{ borderColor: `${BORDER}44` }}>
            <div className="rounded border p-3" style={{ borderColor: `${BORDER}66`, background: "var(--surface-5)" }}>
              {!timedCash ? <>
                <label htmlFor="session-start-time" className="block text-[12px] font-bold text-[color:var(--ink-2)]">稼働開始時刻</label>
                <select id="session-start-time" className={inputCls + " mt-1"}
                  disabled={isSubmitting || startCheckRequired} value={normalStartedMinutesAgo}
                  onChange={event => setNormalStartedMinutesAgo(Number(event.target.value))}>
                  {normalStartOptions.map(option => <option key={option.minutesAgo} value={option.minutesAgo}>{option.label}</option>)}
                </select>
                <p className="mt-2 text-[11px] text-[color:var(--ink-2)]">開始を押し忘れた場合は、1時間前までの開始時刻を選べます。</p>
              </> : <>
              <p className="text-[12px] font-bold text-[color:var(--ink-2)]">稼働開始時刻</p>
              <p className="mt-2 text-[15px] font-bold">{specifyStartTime ? "開始時刻を指定" : "今すぐ（開始ボタンを押した時刻）"}</p>
              <label className="mt-3 flex items-center gap-2 text-[12px]">
                <input type="checkbox" checked={specifyStartTime}
                  disabled={isSubmitting || startCheckRequired}
                  onChange={event => setSpecifyStartTime(event.target.checked)} />
                押し忘れた開始時刻を入力する
              </label>
              {specifyStartTime && <>
                <label htmlFor="session-start-time" className="mt-3 block text-[12px]">開始日時（{roomTimezone}）</label>
                <input id="session-start-time" type="datetime-local" required
                  className={inputCls + " mt-1 tabular-nums"}
                  value={startTimeInput} onChange={event => setStartTimeInput(event.target.value)}
                  disabled={isSubmitting || startCheckRequired} />
                <p className="mt-2 text-[11px] text-[color:var(--ink-2)]">
                  1時間前までの開始時刻を指定できます。店舗の現地時刻で入力してください。サーバー時刻を基準に1分単位で記録します。
                </p>
              </>}
              </>}
            </div>
          </div>
          {timedCash && <div className="rounded border p-3" style={{ borderColor: `${BORDER}66`, background: "var(--surface-5)" }}>
            <p className="text-[13px] font-bold">何時に終了しますか？ <span style={{ color: PINK }}>必須</span></p>
            <p className="mt-1 text-[11px] text-[color:var(--ink-2)]">{selectedRoom?.name}の現地時刻で入力してください</p>
            <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label="終了日">
              {[0, 1].map(offset => <button key={offset} type="button"
                aria-pressed={endDayOffset === offset}
                disabled={isSubmitting || startCheckRequired}
                onClick={() => setEndDayOffset(offset)}
                className="rounded-lg border px-3 py-3 text-[14px] font-bold disabled:opacity-50"
                style={{ borderColor: endDayOffset === offset ? ACCENT : `${BORDER}66`, background: endDayOffset === offset ? ACCENT : "transparent", color: endDayOffset === offset ? DARK : INK }}>
                {offset === 0 ? "今日" : "明日"}
                <span className="ml-2 text-[12px] font-normal">{endBaseDate ? addDays(endBaseDate, offset).slice(5).replace("-", "/") : ""}</span>
              </button>)}
            </div>
            <div className="mt-4 flex items-end justify-center gap-3">
              <label className="w-28 text-[12px] font-bold" htmlFor="session-end-hour">
                時（0〜23）
                <input id="session-end-hour" type="text" inputMode="numeric" autoComplete="off" maxLength={2} required
                  className={inputCls + " mt-1 text-center text-[28px] font-bold tabular-nums"}
                  placeholder="--" value={endHour} onChange={event => setEndHour(event.target.value.replace(/[^0-9]/g, ""))}
                  disabled={isSubmitting || startCheckRequired} aria-describedby="session-end-help" />
              </label>
              <span className="pb-3 text-[28px] font-bold" aria-hidden="true">:</span>
              <label className="w-28 text-[12px] font-bold" htmlFor="session-end-minute">
                分（0〜59）
                <input id="session-end-minute" type="text" inputMode="numeric" autoComplete="off" maxLength={2} required
                  className={inputCls + " mt-1 text-center text-[28px] font-bold tabular-nums"}
                  placeholder="--" value={endMinute} onChange={event => setEndMinute(event.target.value.replace(/[^0-9]/g, ""))}
                  disabled={isSubmitting || startCheckRequired} aria-describedby="session-end-help" />
              </label>
            </div>
            <div className="mt-4 rounded-lg border p-3 text-center" style={{ borderColor: `${BORDER}44`, background: "var(--canvas)" }} aria-live="polite">
              {scheduledEndAt ? <>
                <p className="text-[18px] font-bold tabular-nums">{endDate.slice(5).replace("-", "/")} {endHour.padStart(2, "0")}:{endMinute.padStart(2, "0")}</p>
                <p className="mt-1 text-[12px]">{endTimePassed ? "この時刻は過ぎています。日付または時刻を変更してください。" : "この時刻に自動終了します"}</p>
              </> : <p className="text-[13px] font-bold" style={{ color: PINK }}>{endTimeHint}</p>}
            </div>
            <p id="session-end-help" className="mt-3 text-[11px] text-[color:var(--ink-2)]">
              例：夜9時30分なら「21：30」。日付をまたぐ場合は「明日」を選択してください。休憩中や画面を閉じても自動終了します（開始から24時間以内）。
            </p>
          </div>}
        </div>
      </Modal>

      <Modal
        open={conflictTarget !== null}
        onClose={() => {
          if (!isReportingConflict) setConflictTarget(null);
        }}
        title={`席 #${conflictTarget?.seatNo ?? "-"} は使用中です`}
        footer={
          conflictTarget?.isOwnSession ? (
            <>
              <button
                type="button"
                className="rounded-full border px-5 py-2 text-[13px] font-bold"
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
                onClick={() => setConflictTarget(null)}
              >
                閉じる
              </button>
              <button
                type="button"
                className="rounded-full border px-5 py-2 text-[13px] font-bold"
                style={{ borderColor: BORDER, background: ACCENT, color: DARK }}
                onClick={() => router.push("/player/session/active")}
              >
                自分の稼働を確認
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="rounded-full border px-5 py-2 text-[13px] font-bold"
                style={{ borderColor: BORDER, background: "transparent", color: INK }}
                onClick={() => setConflictTarget(null)}
                disabled={isReportingConflict}
              >
                別の席を選ぶ
              </button>
              <button
                type="button"
                className="rounded-full border px-5 py-2 text-[13px] font-bold disabled:opacity-50"
                style={{ borderColor: BORDER, background: ACCENT, color: DARK }}
                onClick={submitConflictReport}
                disabled={isReportingConflict || !!conflictTarget?.conflictReported}
              >
                {isReportingConflict
                  ? "報告中..."
                  : conflictTarget?.conflictReported
                    ? "店舗へ報告済み"
                    : "終了押し忘れを報告"}
              </button>
            </>
          )
        }
      >
        {conflictTarget?.isOwnSession ? (
          <div className="space-y-3 text-[13px]">
            <p>この席は現在の自分の稼働で使用しています。</p>
            <p className="text-[color:var(--ink-3)]">
              終了を押し忘れていた場合は、稼働画面で「稼働を終了する」を押すと席が解放されます。終了時刻の誤りは店舗スタッフまたは運営へご連絡ください。
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-[13px]">
            <p>別のプレイヤーの稼働が残っているため、この席では開始できません。</p>
            <p className="text-[color:var(--ink-3)]">
              終了の押し忘れと思われる場合は店舗へ報告してください。店舗画面に重複警告が表示され、スタッフが確認して席を解放できます。
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
