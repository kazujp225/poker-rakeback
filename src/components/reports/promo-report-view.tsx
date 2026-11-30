"use client";

import { useState } from "react";
import Link from "next/link";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { toast } from "@/components/ui/toaster";

export interface ReportRecord {
  date: string;
  month: string;
  name: string;
  startTime: string;
  endTime: string;
  playTime: number;
  buyinCount: number;
  reward: number;
  roomName: string;
  rateLabel?: string;
  promoId?: string;
  promoTitle?: string;
  note?: string;
  sessionId?: string;
  tableName?: string | null;
  seatNo?: number | null;
}

interface PlayerSummary {
  name: string;
  hours: number;
  reward: number;
}
export const REWARD_PER_HOUR = 300;

type ReportCell = {
  text: string;
  isHeader: boolean;
  align?: string;
  isMono?: boolean;
  isBold?: boolean;
  isGreen?: boolean;
  isPink?: boolean;
  isTotal?: boolean;
  isClickable?: boolean;
  isSubHeaderDate?: boolean;
  /** 管理画面で書かれた特典名など。UI 文言向けの訳（{value} 入り）を当てない。 */
  isContent?: boolean;
};

/** レート変更のある稼働は「レート 時刻-時刻 (時間)」を「 → 」でつないで届くので、画面ではレートごとに改行する。 */
const rateLines = (label: string | undefined) => (label ?? "未記録").split(" → ").join("\n");

/**
 * 会員限定特典の稼働レポート（標準テーブル・プロモ別シート・プレイヤー別シート・CSV）。
 * 管理者は全店舗分、店舗スタッフは自店舗分のレコードを渡して同じ画面で見る。
 */
export function PromoReportView({
  title,
  promoRecords,
  roomNames: knownRoomNames,
  backHref,
  showRoomFilter = true,
  showPromoColumn = false,
  description = "プロモごとの稼働詳細と集計結果を表示します。",
  onDeleteRow,
}: {
  title: string;
  pointGrantType: string | null | undefined;
  promoRecords: ReportRecord[];
  roomNames: string[];
  backHref: string;
  showRoomFilter?: boolean;
  showPromoColumn?: boolean;
  description?: string;
  onDeleteRow?: (record: ReportRecord) => void;
}) {
  const [selectedRoomName, setSelectedRoomName] = useState<string>("all");
  const [selectedPromoId, setSelectedPromoId] = useState<string>("all");
  const [selectedMonth, setSelectedMonth] = useState<string>("all");
  const [selectedDay, setSelectedDay] = useState<string>("all");
  // ダウンロード範囲（月単位）。"all" は端を指定しない。
  const [downloadFrom, setDownloadFrom] = useState<string>("all");
  const [downloadTo, setDownloadTo] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"room" | "date" | "name" | "playTime">(showRoomFilter ? "room" : "date");

  // 表示モードのステート（デフォルトをスプレッドシート・プロモ別シートに設定）
  const [viewMode, setViewMode] = useState<"standard" | "spreadsheet-promo" | "spreadsheet-players">("spreadsheet-promo");
  // スプレッドシートモード用のアクティブセルステート
  const [activeCell, setActiveCell] = useState<{ row: number; col: number } | null>(null);
  // 詳細表示用の選択されたプレイヤー名
  const [selectedPlayerForDetail, setSelectedPlayerForDetail] = useState<string | null>(null);

  // モードや詳細プレイヤー選択の切り替え時にアクティブセルをクリア
  const handleViewModeChange = (mode: "standard" | "spreadsheet-promo" | "spreadsheet-players") => {
    setViewMode(mode);
    setActiveCell(null);
    setSelectedPlayerForDetail(null);
  };

  const handlePlayerDetailClose = () => {
    setSelectedPlayerForDetail(null);
    setActiveCell(null);
  };

  const formatReward = (value: number) => `${value.toLocaleString()} pt`;
  const promoOptions = [...new Map(promoRecords.map((record) => [record.promoId, record.promoTitle])).entries()];
  const scopedRecords = promoRecords.filter((record) => (selectedPromoId === "all" || record.promoId === selectedPromoId) && (selectedRoomName === "all" || record.roomName === selectedRoomName));
  const months = [...new Set(scopedRecords.map((r) => r.month))].sort().reverse();
  const monthRecords = selectedMonth === "all" ? scopedRecords : scopedRecords.filter((r) => r.month === selectedMonth);
  // date は年を持たない（MM/DD）ので、日の選択は月を選んだ時だけ出す。
  const days = selectedMonth === "all" ? [] : [...new Set(monthRecords.map((r) => r.date))].sort();
  const records = selectedDay === "all" ? monthRecords : monthRecords.filter((r) => r.date === selectedDay);
  const handleDownload = () => {
    const rows = scopedRecords
      .filter((r) => (downloadFrom === "all" || r.month >= downloadFrom) && (downloadTo === "all" || r.month <= downloadTo))
      .slice()
      .sort((a, b) => a.month.localeCompare(b.month) || a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    if (rows.length === 0) {
      toast("指定した範囲にデータがありません", "warning");
      return;
    }
    const escape = (v: string | number) => {
      const t = String(v);
      const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
      return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const lines = [
      ["年月", "日付", "名前", "開始時間", "終了時間", "プレイ時間(切捨て)", "報酬", "店舗", "備考", "承認済みバイイン数", "レート", "テーブル", "席", "報酬単位", ...(showPromoColumn ? ["特典"] : [])],
      ...rows.map((r) => [r.month, r.date, r.name, r.startTime, r.endTime, Math.floor(r.playTime), r.reward, r.roomName, r.note ?? "", r.buyinCount, r.rateLabel ?? "未記録", r.tableName ?? "", r.seatNo ?? "", "pt", ...(showPromoColumn ? [r.promoTitle ?? ""] : [])]),
    ].map((row) => row.map(escape).join(","));
    // Excel で文字化けしないよう BOM を付ける。
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const range = downloadFrom === "all" && downloadTo === "all" ? "全期間" : `${downloadFrom === "all" ? "" : downloadFrom}〜${downloadTo === "all" ? "" : downloadTo}`;
    a.download = `${title}_${range}.csv`;
    // リンクを画面に置いてから押し、ダウンロードが始まってから解放する（すぐ解放するとファイル名が失われるブラウザがある）。
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // アーカイブされた国・店舗の履歴も引き続き絞り込めるようにする。
  const roomNames = [...new Set([...knownRoomNames, ...records.map((record) => record.roomName)])]
    .sort((a, b) => a.localeCompare(b, "ja"));

  // フィルター ＆ 並べ替え処理
  const filteredRecords = (selectedRoomName === "all"
    ? records
    : records.filter((r: ReportRecord) => r.roomName === selectedRoomName)
  ).slice().sort((a: ReportRecord, b: ReportRecord) => {
    if (sortBy === "room") {
      return a.roomName.localeCompare(b.roomName, "ja") || a.month.localeCompare(b.month) || a.date.localeCompare(b.date);
    }
    if (sortBy === "name") {
      return a.name.localeCompare(b.name, "ja") || a.month.localeCompare(b.month) || a.date.localeCompare(b.date);
    }
    if (sortBy === "playTime") {
      return b.playTime - a.playTime;
    }
    return a.month.localeCompare(b.month) || a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime);
  });

  // 集計は表示中の行と同じ範囲を使う。報酬の計算値は呼び出し側の値を保持する。
  const playerSummaryMap = new Map<string, PlayerSummary>();
  for (const record of filteredRecords) {
    const summary = playerSummaryMap.get(record.name) ?? { name: record.name, hours: 0, reward: 0 };
    summary.hours += record.playTime;
    summary.reward += record.reward;
    playerSummaryMap.set(record.name, summary);
  }
  const playerSummaries = [...playerSummaryMap.values()].sort((a, b) => b.hours - a.hours);
  const totalHours = playerSummaries.reduce((sum, player) => sum + player.hours, 0);
  const totalReward = playerSummaries.reduce((sum, player) => sum + player.reward, 0);
  const playerDetails = filteredRecords.filter((record) => record.name === selectedPlayerForDetail);
  const displayDate = (record: ReportRecord) => showPromoColumn ? `${record.month.slice(0, 4)}/${record.date}` : record.date;
  const latestRecord = [...filteredRecords].sort((a, b) => b.month.localeCompare(a.month) || b.date.localeCompare(a.date))[0];
  const latestRecordDate = latestRecord ? displayDate(latestRecord) : "";
  const hoursLabel = "プレイ時間";
  const detailHeaders = ["日付", ...(showPromoColumn ? ["特典"] : []), "名前", "開始時間", "終了時間", "レート", "テーブル", "席", `${hoursLabel}(h)`, "報酬", "店舗・備考", "承認済みバイイン数", ...(onDeleteRow ? ["操作"] : [])];
  const summaryHeaders = ["日付", "名前", `${hoursLabel}(h)`, "合計報酬(pt)"];
  const playerHeaders = ["名前", `${hoursLabel}(h)`, "合計報酬(pt)"];
  const spreadsheetCols = Array.from({ length: detailHeaders.length + summaryHeaders.length + 1 }, (_, index) => index === 0 ? "" : String.fromCharCode(64 + index));
  const playerSheetCols = spreadsheetCols.slice(1, (selectedPlayerForDetail ? detailHeaders.length : playerHeaders.length) + 1);
  const detailWidths = ["w-28", ...(showPromoColumn ? ["w-72"] : []), "w-40", "w-24", "w-24", "w-56", "w-28", "w-16", "w-32", "w-36", "w-64", "w-32", ...(onDeleteRow ? ["w-24"] : [])];

  const recordCell = (record: ReportRecord | undefined, index: number): ReportCell => {
    if (!record) return { text: "", isHeader: false };
    const cells: ReportCell[] = [
      { text: displayDate(record), isHeader: false, isMono: true },
      ...(showPromoColumn ? [{ text: record.promoTitle ?? "", isHeader: false, isContent: true }] : []),
      { text: record.name, isHeader: false, isBold: true },
      { text: record.startTime, isHeader: false, align: "center", isMono: true },
      { text: record.endTime, isHeader: false, align: "center", isMono: true },
      { text: rateLines(record.rateLabel), isHeader: false },
      { text: record.tableName ?? "", isHeader: false },
      { text: record.seatNo == null ? "" : String(record.seatNo), isHeader: false, align: "right", isMono: true },
      { text: record.playTime.toFixed(2), isHeader: false, align: "right", isMono: true },
      { text: formatReward(record.reward), isHeader: false, align: "right", isMono: true, isGreen: record.reward > 0 },
      { text: [record.roomName, record.note].filter(Boolean).join(" / "), isHeader: false },
      { text: String(record.buyinCount), isHeader: false, align: "right", isMono: true },
      ...(onDeleteRow ? [{ text: "削除", isHeader: false, isClickable: true }] : []),
    ];
    return cells[index] ?? { text: "", isHeader: false };
  };

  const getPromoCellContent = (rowNum: number, colChar: string): ReportCell => {
    const column = colChar.charCodeAt(0) - 65;
    if (column < detailHeaders.length) {
      if (rowNum === 1) return { text: detailHeaders[column], isHeader: true };
      return recordCell(filteredRecords[rowNum - 2], column);
    }
    const summaryColumn = column - detailHeaders.length;
    if (rowNum === 2 && summaryColumn === 0) return { text: latestRecordDate, isHeader: false, isSubHeaderDate: true };
    if (rowNum === 3) return { text: summaryHeaders[summaryColumn], isHeader: true };
    const summary = rowNum >= 4 ? playerSummaries[rowNum - 4] : undefined;
    if (!summary) return { text: "", isHeader: false };
    if (summaryColumn === 0) return { text: latestRecordDate, isHeader: false, isMono: true };
    if (summaryColumn === 1) return { text: summary.name, isHeader: false, isBold: true };
    if (summaryColumn === 2) return { text: summary.hours.toFixed(2), isHeader: false, align: "right", isMono: true };
    return { text: formatReward(summary.reward), isHeader: false, align: "right", isMono: true, isPink: true };
  };

  const spreadsheetRowCount = Math.max(filteredRecords.length + 2, playerSummaries.length + 5, 25);

  const getPlayerCellContent = (rowNum: number, colChar: string): ReportCell => {
    const column = colChar.charCodeAt(0) - 65;
    if (selectedPlayerForDetail) {
      if (rowNum === 1) return { text: detailHeaders[column], isHeader: true };
      return recordCell(playerDetails[rowNum - 2], column);
    }
    if (rowNum === 1) return { text: playerHeaders[column], isHeader: true };
    const isTotal = rowNum === playerSummaries.length + 2;
    const summary = isTotal ? { name: "総計", hours: totalHours, reward: totalReward } : playerSummaries[rowNum - 2];
    if (!summary) return { text: "", isHeader: false };
    if (column === 0) return { text: summary.name, isHeader: false, isBold: true, isClickable: !isTotal && Boolean(summary.name), isTotal };
    if (column === 1) return { text: summary.hours.toFixed(2), isHeader: false, align: "right", isMono: true, isTotal };
    return { text: formatReward(summary.reward), isHeader: false, align: "right", isMono: true, isGreen: summary.reward > 0, isTotal };
  };

  return (
    <PageContainer>
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4 mb-6">
        <PageHeader
          title={<><span data-i18n-content>{title}</span>{" - 稼働レポート"}</>}
          description={description}
        />
        <div className="flex flex-wrap items-center gap-2">
          {/* 表示モード切り替えトグル（ダーク背景テーマ調） */}
          <div className="flex flex-wrap bg-[color:var(--surface-1)] rounded-md p-1 border border-[color:rgba(var(--overlay-rgb),0.1)] shadow-inner">
            <button
              aria-pressed={viewMode === "standard"}
              onClick={() => handleViewModeChange("standard")}
              className={`px-3 py-1.5 text-[11px] font-bold rounded transition-colors ${
                viewMode === "standard"
                  ? "bg-[#be185d] text-white"
                  : "text-[color:var(--ink-3)] hover:text-[color:var(--ink-1)]"
              }`}
            >
              標準テーブル
            </button>
            <button
              aria-pressed={viewMode === "spreadsheet-promo"}
              onClick={() => handleViewModeChange("spreadsheet-promo")}
              className={`px-3 py-1.5 text-[11px] font-bold rounded transition-colors ${
                viewMode === "spreadsheet-promo"
                  ? "bg-[#be185d] text-white"
                  : "text-[color:var(--ink-3)] hover:text-[color:var(--ink-1)]"
              }`}
            >
              {showPromoColumn ? "全特典シート" : "プロモ別シート"}
            </button>
            <button
              aria-pressed={viewMode === "spreadsheet-players"}
              onClick={() => handleViewModeChange("spreadsheet-players")}
              className={`px-3 py-1.5 text-[11px] font-bold rounded transition-colors ${
                viewMode === "spreadsheet-players"
                  ? "bg-[#be185d] text-white"
                  : "text-[color:var(--ink-3)] hover:text-[color:var(--ink-1)]"
              }`}
            >
              プレイヤー別シート
            </button>
          </div>
          <Link href={backHref}>
            <Button variant="secondary" size="sm">一覧に戻る</Button>
          </Link>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-4">
        {showPromoColumn && (
          <div className="w-full sm:w-80">
            <label htmlFor="report-promo" className="mb-1 block text-[11px] font-bold text-[color:var(--ink-3)]">特典</label>
            <Select id="report-promo" value={selectedPromoId} onChange={(event) => {
              setSelectedPromoId(event.target.value);
              setSelectedMonth("all");
              setSelectedDay("all");
              setDownloadFrom("all");
              setDownloadTo("all");
              handlePlayerDetailClose();
            }}>
              <option value="all">全特典</option>
              {promoOptions.map(([id, name]) => <option key={id} value={id} data-i18n-content>{name}</option>)}
            </Select>
          </div>
        )}
        {showRoomFilter && (
        <div className="w-full sm:w-64">
          <label htmlFor="report-room" className="block text-[11px] font-bold text-[color:var(--ink-3)] mb-1 uppercase tracking-wider">
            店舗（外地）選択
          </label>
          <Select
            id="report-room"
            value={selectedRoomName}
            onChange={(e) => {
              setSelectedRoomName(e.target.value);
              setSelectedMonth("all");
              setSelectedDay("all");
              setDownloadFrom("all");
              setDownloadTo("all");
              handlePlayerDetailClose();
            }}
          >
            <option value="all">全店舗表示</option>
            {roomNames.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </Select>
        </div>
        )}

        <div className="w-full sm:w-64">
          <label htmlFor="report-month" className="block text-[11px] font-bold text-[color:var(--ink-3)] mb-1 uppercase tracking-wider">
            月
          </label>
          <Select
            id="report-month"
            value={selectedMonth}
            onChange={(e) => {
              setSelectedMonth(e.target.value);
              setSelectedDay("all");
              setActiveCell(null);
            }}
          >
            <option value="all">全期間</option>
            {months.map((m) => (
              <option key={m} value={m}>{m.replace("-", "/")}</option>
            ))}
          </Select>
        </div>

        <div className="w-full sm:w-64">
          <label htmlFor="report-day" className="block text-[11px] font-bold text-[color:var(--ink-3)] mb-1 uppercase tracking-wider">
            日
          </label>
          <Select
            id="report-day"
            value={selectedDay}
            disabled={selectedMonth === "all"}
            onChange={(e) => {
              setSelectedDay(e.target.value);
              setActiveCell(null);
            }}
          >
            <option value="all">{selectedMonth === "all" ? "先に月を選択" : "全日"}</option>
            {days.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </Select>
        </div>

        <div className="flex w-full flex-wrap items-end gap-2">
          <div className="w-full sm:w-40">
            <label htmlFor="download-from" className="block text-[11px] font-bold text-[color:var(--ink-3)] mb-1 uppercase tracking-wider">
              ダウンロード 開始月
            </label>
            <Select id="download-from" value={downloadFrom} onChange={(e) => setDownloadFrom(e.target.value)}>
              <option value="all">最初から</option>
              {[...months].reverse().map((m) => (
                <option key={m} value={m}>{m.replace("-", "/")}</option>
              ))}
            </Select>
          </div>
          <div className="w-full sm:w-40">
            <label htmlFor="download-to" className="block text-[11px] font-bold text-[color:var(--ink-3)] mb-1 uppercase tracking-wider">
              終了月
            </label>
            <Select id="download-to" value={downloadTo} onChange={(e) => setDownloadTo(e.target.value)}>
              <option value="all">最後まで</option>
              {[...months].reverse().map((m) => (
                <option key={m} value={m}>{m.replace("-", "/")}</option>
              ))}
            </Select>
          </div>
          <Button size="sm" variant="secondary" onClick={handleDownload}>
            CSVダウンロード
          </Button>
        </div>

        <div className="w-full sm:w-64">
          <label htmlFor="report-sort" className="block text-[11px] font-bold text-[color:var(--ink-3)] mb-1 uppercase tracking-wider">
            並べ替え（ソート順）
          </label>
          <Select
            id="report-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
          >
            {showRoomFilter && <option value="room">店舗別順（店舗名あいうえお順）</option>}
            <option value="date">日付順</option>
            <option value="name">プレイヤー名前順</option>
            <option value="playTime">プレイ時間順（長い順）</option>
          </Select>
        </div>
      </div>

      {showPromoColumn && <p className="mb-4 text-[12px] text-[color:var(--ink-3)]">1回の稼働は1行で数えます（複数の特典にかかる稼働も重ねて数えません）。</p>}
      {filteredRecords.length === 0 && viewMode !== "standard" && <p role="status" className="mb-4 text-[13px] text-[color:var(--ink-3)]">該当する稼働データはありません</p>}
      {viewMode === "standard" ? (
        /* 通常テーブル表示 */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* 稼働詳細テーブル (左側 2/3) */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-[13px] font-bold text-[color:var(--ink-1)] border-l-2 border-[#ff007f] pl-2 flex items-center justify-between">
              <span>稼働詳細一覧</span>
              <span className="text-[10px] text-[color:var(--ink-3)] font-normal font-mono">
                {`件数: ${filteredRecords.length} 件`}
              </span>
            </h3>
            <div className="overflow-x-auto">
              <DataTable paginated>
                <THead>
                  <TR>
                    <TH className="w-16">日付</TH>
                    {showPromoColumn && <TH>特典</TH>}
                    <TH>名前</TH>
                    <TH className="w-20 text-center">開始時間</TH>
                    <TH className="w-20 text-center">終了時間</TH>
                    <TH>レート</TH>
                    <TH>テーブル</TH>
                    <TH className="text-right">席</TH>
                    <TH className="w-24 text-right">プレイ時間</TH>
                    <TH className="w-24 text-right">報酬</TH>
                    <TH>店舗・備考</TH>
                    <TH className="text-right">承認済みバイイン数</TH>
                    {onDeleteRow && <TH className="text-right">操作</TH>}
                  </TR>
                </THead>
                <TBody>
                  {filteredRecords.length === 0 ? (
                    <EmptyRow colSpan={(showPromoColumn ? 10 : 9) + 2 + (onDeleteRow ? 1 : 0)}>該当する稼働データはありません</EmptyRow>
                  ) : (
                    filteredRecords.map((r, i) => (
                      <TR key={i} className={r.note === "注目" ? "bg-[#ff007f]/5" : ""}>
                        <TD className="font-mono text-[12px]">{displayDate(r)}</TD>
                        {showPromoColumn && <TD className="text-[12px]" data-i18n-content>{r.promoTitle}</TD>}
                        <TD className="font-bold text-[13px]">{r.name}</TD>
                        <TD className="text-center font-mono text-[12px]">{r.startTime}</TD>
                        <TD className="text-center font-mono text-[12px]">{r.endTime}</TD>
                        <TD className="whitespace-pre-line text-[12px]">{rateLines(r.rateLabel)}</TD>
                        <TD className="text-[12px]">{r.tableName || "-"}</TD>
                        <TD className="text-right tabular-nums">{r.seatNo ?? "-"}</TD>
                        <TD className="text-right font-mono text-[13px]">{r.playTime.toFixed(2)}h</TD>
                        <TD className="text-right font-bold text-[13px] text-[color:var(--pink-ink)]">
                          {formatReward(r.reward)}
                        </TD>
                        <TD className="text-[11px] text-[color:var(--ink-3)]">
                          <div className="flex items-center gap-1.5">
                            {r.note === "注目" && (
                              <span className="inline-block bg-[#be185d] text-white text-[9px] font-black px-1 py-0.2 rounded-sm leading-tight">
                                {r.note}
                              </span>
                            )}
                            <span>{r.roomName}</span>
                          </div>
                        </TD>
                        <TD className="text-right tabular-nums">{r.buyinCount}</TD>
                        {onDeleteRow && (
                          <TD className="text-right">
                            <Button size="sm" variant="danger" onClick={() => onDeleteRow(r)}>削除</Button>
                          </TD>
                        )}
                      </TR>
                    ))
                  )}
                </TBody>
              </DataTable>
            </div>
          </div>

          {/* プレイヤー別集計テーブル (右側 1/3) */}
          <div className="space-y-3">
            <h3 className="text-[13px] font-bold text-[color:var(--ink-1)] border-l-2 border-[#ff007f] pl-2">
              プレイヤー別集計
            </h3>
            <DataTable paginated>
              <THead>
                <TR>
                  <TH>プレイヤー名</TH>
                  <TH className="w-20 text-right">合計時間</TH>
                  <TH className="w-24 text-right">合計報酬(pt)</TH>
                </TR>
              </THead>
              <TBody>
                {playerSummaries.length === 0 ? (
                  <EmptyRow colSpan={3}>データなし</EmptyRow>
                ) : (
                  playerSummaries.map((stat, i) => (
                    <TR key={i}>
                      <TD className="font-bold text-[13px]">{stat.name}</TD>
                      <TD className="text-right font-mono text-[13px]">{stat.hours.toFixed(2)}h</TD>
                      <TD className="text-right font-black text-[13px] text-[color:var(--pink-ink)]">{formatReward(stat.reward)}</TD>
                    </TR>
                  ))
                )}
              </TBody>
            </DataTable>
          </div>
        </div>
      ) : viewMode === "spreadsheet-promo" ? (
        /* 1. Googleスプレッドシート風（ダークテーマ）：プロモ別表示 */
        <div tabIndex={0} role="region" aria-label="稼働レポートのシート" className="w-full bg-[#0B0E14] border border-[color:var(--line-strong)] rounded-lg p-2 overflow-auto max-h-[750px] shadow-2xl">
          <div className="inline-block min-w-full">
            <table className="border-collapse bg-[color:var(--surface-1)] text-[color:var(--ink-1)] font-sans text-[12px] table-fixed w-full min-w-[1200px]">
              <colgroup>
                <col className="w-10" />
                {detailWidths.map((width, index) => <col key={`detail-${index}`} className={width} />)}
                {summaryHeaders.map((header) => <col key={header} className="w-40" />)}
              </colgroup>
              <thead>
                <tr className="bg-[color:var(--tone-info-bg)] h-6 text-center select-none text-[color:var(--ink-3)] font-normal">
                  <th className="border border-[color:var(--line-strong)] bg-[color:var(--tone-info-bg)]"></th>
                  {spreadsheetCols.slice(1).map((col, idx) => (
                    <th key={idx} className="border border-[color:var(--line-strong)] font-normal text-[11px]">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: spreadsheetRowCount }).map((_, rIdx) => {
                  const rowNum = rIdx + 1;
                  return (
                    <tr key={rIdx} className="h-7 hover:bg-[#182130]/60 transition-colors">
                      <td className="border border-[color:var(--line-strong)] bg-[color:var(--tone-info-bg)] text-center select-none text-[color:var(--ink-3)] text-[11px] font-normal font-mono">{rowNum}</td>
                      {spreadsheetCols.slice(1).map((colChar, cIdx) => {
                        const cellColIndex = cIdx + 1;
                        const cell = getPromoCellContent(rowNum, colChar);
                        const isActive = activeCell?.row === rowNum && activeCell?.col === cellColIndex;

                        let cellClasses = "border border-[color:var(--line-strong)] px-2 py-1 relative select-none cursor-cell transition-all";
                        if (cell.isHeader) {
                          cellClasses += " bg-[#1B2A4A] text-[#F3F4F6] font-bold text-center border-[#334155]";
                        } else if (cell.isSubHeaderDate) {
                          cellClasses += " bg-[#151D2A] text-[#38BDF8] font-bold text-center border-b-[#334155]";
                        } else {
                          cellClasses += " text-[color:var(--ink-1)] bg-[color:var(--surface-1)]";
                        }

                        if (cell.align === "center") cellClasses += " text-center";
                        if (cell.align === "right") cellClasses += " text-right";
                        if (cell.isMono) cellClasses += " font-mono";
                        if (cell.isBold) cellClasses += " font-bold";
                        if (cell.isGreen) cellClasses += " text-[color:var(--success-ink)] font-bold";
                        if (cell.isPink) cellClasses += " text-[color:var(--pink-ink)] font-black";
                        if (isActive) cellClasses += " outline outline-2 outline-[#ff007f] -outline-offset-2 z-10";

                        return (
                          <td
                            key={cIdx}
                            className={cellClasses}
                            onClick={() => {
                              const record = filteredRecords[rowNum - 2]
                              if (cell.isClickable && record && onDeleteRow) onDeleteRow(record)
                              else setActiveCell({ row: rowNum, col: cellColIndex })
                            }}
                          >
                            <span className="block whitespace-pre-line break-words" title={cell.isContent ? undefined : cell.text} data-i18n-content={cell.isContent || undefined}>{cell.text}</span>
                            {isActive && <div className="absolute w-1.5 h-1.5 bg-[#ff007f] -right-[3.5px] -bottom-[3.5px] border border-white cursor-crosshair z-20" />}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* 2. Googleスプレッドシート風（ダークテーマ）：プレイヤー別表示 */
        <div className="space-y-4">
          {selectedPlayerForDetail && (
            <div className="flex items-center justify-between bg-[#151D2A] p-3 rounded-lg border border-white/10">
              <span className="text-[13px] font-bold text-[#ff70b8]">{selectedPlayerForDetail} の詳細稼働履歴を表示中</span>
              <button
                onClick={handlePlayerDetailClose}
                className="text-[12px] bg-[color:var(--surface-6)] hover:bg-[color:var(--surface-5)] text-[color:var(--ink-1)] font-bold px-3 py-1 rounded border border-[color:rgba(var(--overlay-rgb),0.1)] transition-colors"
              >
                ← プレイヤー一覧に戻る
              </button>
            </div>
          )}

          <div tabIndex={0} role="region" aria-label="稼働レポートのシート" className="w-full bg-[#0B0E14] border border-[color:var(--line-strong)] rounded-lg p-2 overflow-auto max-h-[700px] shadow-2xl">
            <div className="inline-block min-w-full">
              <table className="border-collapse bg-[color:var(--surface-1)] text-[color:var(--ink-1)] font-sans text-[12px] table-fixed w-full min-w-[900px]">
                <colgroup>
                  <col className="w-10" />
                  {(selectedPlayerForDetail ? detailWidths : playerHeaders.map(() => "w-48")).map((width, index) => <col key={index} className={width} />)}
                </colgroup>
                <thead>
                  <tr className="bg-[color:var(--tone-info-bg)] h-6 text-center select-none text-[color:var(--ink-3)] font-normal">
                    <th className="border border-[color:var(--line-strong)] bg-[color:var(--tone-info-bg)]"></th>
                    {playerSheetCols.map((col, idx) => (
                      <th key={idx} className="border border-[color:var(--line-strong)] font-normal text-[11px]">{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({
                    length: selectedPlayerForDetail
                      ? Math.max(playerDetails.length + 3, 25)
                      : Math.max(playerSummaries.length + 5, 25)
                  }).map((_, rIdx) => {
                    const rowNum = rIdx + 1;
                    return (
                      <tr key={rIdx} className="h-7 hover:bg-[#182130]/60 transition-colors">
                        <td className="border border-[color:var(--line-strong)] bg-[color:var(--tone-info-bg)] text-center select-none text-[color:var(--ink-3)] text-[11px] font-normal font-mono">{rowNum}</td>
                        {playerSheetCols.map((colChar, cIdx) => {
                          const cellColIndex = cIdx + 1;
                          const cell = getPlayerCellContent(rowNum, colChar);
                          const isActive = activeCell?.row === rowNum && activeCell?.col === cellColIndex;

                          let cellClasses = "border border-[color:var(--line-strong)] px-2 py-1 relative select-none transition-all";

                          if (cell.isHeader) {
                            cellClasses += " bg-[#1B2A4A] text-[#F3F4F6] font-bold text-center border-[#334155]";
                          } else if (cell.isTotal) {
                            cellClasses += " bg-[#1E293B] text-white font-bold border-t-2 border-t-[#ff007f]";
                          } else {
                            cellClasses += ` bg-[color:var(--surface-1)] ${cell.isClickable ? "" : "text-[color:var(--ink-1)]"}`;
                          }

                          if (cell.isClickable) cellClasses += " text-[color:var(--info-ink)] hover:underline cursor-pointer font-bold";
                          else cellClasses += " cursor-cell";

                          if (cell.align === "center") cellClasses += " text-center";
                          if (cell.align === "right") cellClasses += " text-right";
                          if (cell.isMono) cellClasses += " font-mono";
                          if (cell.isBold) cellClasses += " font-bold";
                          if (cell.isGreen) cellClasses += " text-[color:var(--success-ink)] font-bold";
                          if (isActive) cellClasses += " outline outline-2 outline-[#ff007f] -outline-offset-2 z-10";

                          return (
                            <td
                              key={cIdx}
                              className={cellClasses}
                              onClick={() => {
                                setActiveCell({ row: rowNum, col: cellColIndex });
                                if (cell.isClickable && cell.text) {
                                  setSelectedPlayerForDetail(cell.text);
                                  setActiveCell(null); // 詳細に移るため一旦クリア
                                }
                              }}
                            >
                              {cell.isClickable ? (
                                <button type="button" className="block w-full truncate text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-current">
                                  {cell.text}
                                </button>
                              ) : (
                                <span className="block whitespace-pre-line break-words" title={cell.isContent ? undefined : cell.text} data-i18n-content={cell.isContent || undefined}>{cell.text}</span>
                              )}
                              {isActive && <div className="absolute w-1.5 h-1.5 bg-[#ff007f] -right-[3.5px] -bottom-[3.5px] border border-white cursor-crosshair z-20" />}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
