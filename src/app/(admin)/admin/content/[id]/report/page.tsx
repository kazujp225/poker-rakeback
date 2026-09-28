"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { getRooms } from "@/lib/actions/master";
import { getContentItem, getPromoReportData, type ContentItem } from "@/lib/actions/content";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { toast } from "@/components/ui/toaster";

interface ReportRecord {
  date: string;
  month: string;
  name: string;
  startTime: string;
  endTime: string;
  playTime: number;
  buyinCount: number;
  reward: number;
  roomName: string;
  note?: string;
}

// ユーザー提示のプレイヤー別集計（画像1）のモック
interface PlayerSummary {
  name: string;
  hours: number;
  reward: number;
}
const REWARD_PER_HOUR = 300;
const spreadsheetCols = ["", "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"];

export default function PromoReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [promo, setPromo] = useState<ContentItem | null>(null);
  const [rooms, setRoomsList] = useState<{ id: string; name: string }[]>([]);
  const [selectedRoomName, setSelectedRoomName] = useState<string>("all");
  const [selectedMonth, setSelectedMonth] = useState<string>("all");
  const [selectedDay, setSelectedDay] = useState<string>("all");
  // ダウンロード範囲（月単位）。"all" は端を指定しない。
  const [downloadFrom, setDownloadFrom] = useState<string>("all");
  const [downloadTo, setDownloadTo] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"room" | "date" | "name" | "playTime">("room");
  const [loading, setLoading] = useState(true);

  // 表示モードのステート（デフォルトをスプレッドシート・プロモ別シートに設定）
  const [viewMode, setViewMode] = useState<"standard" | "spreadsheet-promo" | "spreadsheet-players">("spreadsheet-promo");
  // スプレッドシートモード用のアクティブセルステート
  const [activeCell, setActiveCell] = useState<{ row: number; col: number } | null>(null);
  // 詳細表示用の選択されたプレイヤー名
  const [selectedPlayerForDetail, setSelectedPlayerForDetail] = useState<string | null>(null);

  // DBからフェッチする動的データ用のステート
  const [promoRecords, setPromoRecords] = useState<ReportRecord[]>([]);

  useEffect(() => {
    async function loadData() {
      try {
        const p = await getContentItem(id);
        setPromo(p);
        const rList = await getRooms();
        setRoomsList(rList);

        // 動的データ取得
        const reportData = await getPromoReportData(id);
        const formattedRecords: ReportRecord[] = reportData.records.map((r) => ({
          date: r.date,
          month: r.month,
          name: r.name,
          startTime: r.startTime,
          endTime: r.endTime,
          playTime: r.playTime,
          buyinCount: r.buyinCount,
          // 時限式は承認時の台帳ポイント、従来型はプレイ時間（切り捨て）× 300。
          reward: p?.pointGrant?.type === "per_buyin" ? r.reward : Math.floor(r.playTime) * REWARD_PER_HOUR,
          roomName: r.roomName,
          note: r.note || undefined,
        }));
        setPromoRecords(formattedRecords);
      } catch (err) {
        console.error(err);
        toast("データの読み込みに失敗しました", "warning");
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [id]);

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

  if (loading) {
    return (
      <PageContainer>
        <div className="flex items-center justify-center h-64">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-[color:rgba(var(--overlay-rgb),0.1)] border-t-white/60" />
        </div>
      </PageContainer>
    );
  }

  if (!promo) {
    return (
      <PageContainer>
        <PageHeader title="エラー" description="プロモーションが見つかりませんでした。" />
        <Link href="/admin/content">
          <Button variant="secondary">一覧に戻る</Button>
        </Link>
      </PageContainer>
    );
  }

  const months = [...new Set(promoRecords.map((r) => r.month))].sort().reverse();
  const monthRecords = selectedMonth === "all" ? promoRecords : promoRecords.filter((r) => r.month === selectedMonth);
  // date は年を持たない（MM/DD）ので、日の選択は月を選んだ時だけ出す。
  const days = selectedMonth === "all" ? [] : [...new Set(monthRecords.map((r) => r.date))].sort();
  const records = selectedDay === "all" ? monthRecords : monthRecords.filter((r) => r.date === selectedDay);
  const playerSummaries: PlayerSummary[] = Object.values(records.reduce<Record<string, PlayerSummary>>((acc, r) => {
        const cur = acc[r.name] ?? { name: r.name, hours: 0, reward: 0 };
        acc[r.name] = { name: r.name, hours: cur.hours + r.playTime, reward: cur.reward + r.reward };
        return acc;
      }, {})).sort((a, b) => b.hours - a.hours);
  const handleDownload = () => {
    const rows = promoRecords
      .filter((r) => selectedRoomName === "all" || r.roomName === selectedRoomName)
      .filter((r) => (downloadFrom === "all" || r.month >= downloadFrom) && (downloadTo === "all" || r.month <= downloadTo))
      .slice()
      .sort((a, b) => a.month.localeCompare(b.month) || a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    if (rows.length === 0) {
      toast("指定した範囲にデータがありません", "warning");
      return;
    }
    const escape = (v: string | number) => {
      const t = String(v);
      return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const lines = [
      ["年月", "日付", "名前", "開始時間", "終了時間", "プレイ時間(切捨て)", "報酬", "店舗", "備考", "承認済みバイイン数"],
      ...rows.map((r) => [r.month, r.date, r.name, r.startTime, r.endTime, Math.floor(r.playTime), r.reward, r.roomName, r.note ?? "", r.buyinCount]),
    ].map((row) => row.map(escape).join(","));
    // Excel で文字化けしないよう BOM を付ける。
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const range = downloadFrom === "all" && downloadTo === "all" ? "全期間" : `${downloadFrom === "all" ? "" : downloadFrom}〜${downloadTo === "all" ? "" : downloadTo}`;
    a.download = `${promo.title}_${range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // アーカイブされた国・店舗の履歴も引き続き絞り込めるようにする。
  const roomNames = [...new Set([...rooms.map((room) => room.name), ...records.map((record) => record.roomName)])]
    .sort((a, b) => a.localeCompare(b, "ja"));

  // フィルター ＆ 並べ替え処理
  const filteredRecords = (selectedRoomName === "all"
    ? records
    : records.filter((r: ReportRecord) => r.roomName === selectedRoomName)
  ).slice().sort((a: ReportRecord, b: ReportRecord) => {
    if (sortBy === "room") {
      return a.roomName.localeCompare(b.roomName, "ja") || a.date.localeCompare(b.date);
    }
    if (sortBy === "name") {
      return a.name.localeCompare(b.name, "ja") || a.date.localeCompare(b.date);
    }
    if (sortBy === "playTime") {
      return b.playTime - a.playTime;
    }
    return a.date.localeCompare(b.date);
  });

  // プレイヤー別の集計処理
  const playerStatsMap: Record<string, { totalPlayTime: number; totalReward: number }> = {};
  filteredRecords.forEach((r) => {
    if (!playerStatsMap[r.name]) {
      playerStatsMap[r.name] = { totalPlayTime: 0, totalReward: 0 };
    }
    playerStatsMap[r.name].totalPlayTime += r.playTime;
    playerStatsMap[r.name].totalReward += r.reward;
  });

  const playerStats = Object.entries(playerStatsMap).map(([name, stats]) => ({
    name,
    ...stats,
  })).sort((a, b) => b.totalPlayTime - a.totalPlayTime);

  // プレイヤー別集計サブヘッダーの日付欄: レポート対象データの最終日を表示する（固定値は使わない）。
  // filteredRecordsはsortBy(room/name/playTime)で並ぶため、配列の末尾ではなく実際の最大日付を求める。
  const latestRecordDate = filteredRecords.reduce((max, r) => (r.date > max ? r.date : max), "");

  // ─── スプレッドシート：プロモ別レポートのセル内容生成 ───
  const getPromoCellContent = (rowNum: number, colChar: string) => {
    if (["A", "B", "C", "D", "E", "F", "G", "H"].includes(colChar)) {
      if (rowNum === 1) {
        const headers: Record<string, string> = {
          A: "日付", B: "名前", C: "開始時間", D: "終了時間", E: "プレイ時間(切捨て)", F: "報酬", G: "備考欄", H: "承認済みバイイン数"
        };
        return { text: headers[colChar], isHeader: true };
      }

      const record = filteredRecords[rowNum - 2];
      if (!record) return { text: "", isHeader: false };

      const rewardValue = record.reward;

      switch (colChar) {
        case "A": return { text: record.date, isHeader: false, align: "left", isMono: true };
        case "B": return { text: record.name, isHeader: false, align: "left", isBold: true };
        case "C": return { text: record.startTime, isHeader: false, align: "center", isMono: true };
        case "D": return { text: record.endTime, isHeader: false, align: "center", isMono: true };
        case "E": return { text: record.playTime.toFixed(2), isHeader: false, align: "right", isMono: true };
        case "F": return { text: rewardValue.toLocaleString(), isHeader: false, align: "right", isMono: true, isGreen: rewardValue > 0 };
        case "H": return { text: String(record.buyinCount), isHeader: false, align: "right", isMono: true };
        case "G": return { text: record.roomName, isHeader: false, align: "left", color: "text-[color:var(--ink-3)]" };
        default: return { text: "", isHeader: false };
      }
    }

    if (["I", "J", "K", "L"].includes(colChar)) {
      if (rowNum === 1) return { text: "", isHeader: false };
      if (rowNum === 2) {
        if (colChar === "I") return { text: latestRecordDate, isHeader: false, isSubHeaderDate: true };
        return { text: "", isHeader: false };
      }
      if (rowNum === 3) {
        const headers: Record<string, string> = {
          I: "日付", J: "名前", K: "sum プレイ時間", L: "sum 報酬"
        };
        return { text: headers[colChar], isHeader: true };
      }

      const statIndex = rowNum - 4;
      const stat = playerStats[statIndex];
      if (!stat) return { text: "", isHeader: false };

      switch (colChar) {
        case "I": return { text: latestRecordDate.replace("/", "-"), isHeader: false, align: "left", isMono: true };
        case "J": return { text: stat.name, isHeader: false, align: "left", isBold: true };
        case "K": return { text: stat.totalPlayTime.toFixed(0), isHeader: false, align: "right", isMono: true };
        case "L": return { text: stat.totalReward > 0 ? stat.totalReward.toLocaleString() : "", isHeader: false, align: "right", isMono: true, isPink: true };
        default: return { text: "", isHeader: false };
      }
    }
    return { text: "", isHeader: false };
  };

  // スプレッドシート全体の行数決定
  const spreadsheetRowCount = Math.max(filteredRecords.length + 2, playerStats.length + 5, 25);

  // ─── スプレッドシート：プレイヤー別集計＆個人詳細のセル内容生成 ───
  const getPlayerCellContent = (rowNum: number, colChar: string) => {
    // 1. 個人の詳細履歴を表示中
    if (selectedPlayerForDetail) {
      const details = records.filter(r => r.name === selectedPlayerForDetail);
      if (["A", "B", "C", "D", "E", "F", "G", "H"].includes(colChar)) {
        if (rowNum === 1) {
          const headers: Record<string, string> = {
            A: "日付", B: "名前", C: "開始時間", D: "終了時間", E: "プレイ時間(切捨て)", F: "報酬", G: "備考欄", H: "承認済みバイイン数"
          };
          return { text: headers[colChar], isHeader: true };
        }

        const record = details[rowNum - 2];
        if (!record) return { text: "", isHeader: false };

        const rewardValue = record.reward;

        switch (colChar) {
          case "A": return { text: record.date, isHeader: false, align: "left", isMono: true };
          case "B": return { text: record.name, isHeader: false, align: "left", isBold: true };
          case "C": return { text: record.startTime, isHeader: false, align: "center", isMono: true };
          case "D": return { text: record.endTime, isHeader: false, align: "center", isMono: true };
          case "E": return { text: record.playTime.toFixed(2), isHeader: false, align: "right", isMono: true };
          case "F": return { text: rewardValue.toLocaleString(), isHeader: false, align: "right", isMono: true, isGreen: rewardValue > 0 };
          case "H": return { text: String(record.buyinCount), isHeader: false, align: "right", isMono: true };
          case "G": return { text: record.note || record.roomName, isHeader: false, align: "left", color: "text-[color:var(--ink-3)]" };
          default: return { text: "", isHeader: false };
        }
      }
      return { text: "", isHeader: false };
    }

    // 2. プレイヤー一覧を集計表示中
    if (["A", "B", "C"].includes(colChar)) {
      if (rowNum === 1) {
        const headers: Record<string, string> = {
          A: "名前",
          B: "プレイ時間(切捨",
          C: "rakeback"
        };
        return { text: headers[colChar], isHeader: true };
      }

      // 「総計」行の判定
      const isTotalRow = rowNum === playerSummaries.length + 2;
      if (isTotalRow) {
        const totalHours = playerSummaries.reduce((sum, p) => sum + p.hours, 0);
        const totalRakeback = playerSummaries.reduce((sum, p) => sum + p.reward, 0);
        switch (colChar) {
          case "A": return { text: "総計", isHeader: false, isBold: true, isTotal: true };
          case "B": return { text: totalHours.toFixed(2), isHeader: false, align: "right", isMono: true, isBold: true, isTotal: true };
          case "C": return { text: totalRakeback.toLocaleString(), isHeader: false, align: "right", isMono: true, isBold: true, isTotal: true };
          default: return { text: "", isHeader: false };
        }
      }

      const pSummary = playerSummaries[rowNum - 2];
      if (!pSummary) return { text: "", isHeader: false };

      switch (colChar) {
        case "A": return {
          text: pSummary.name,
          isHeader: false,
          align: "left",
          isBold: pSummary.name !== "",
          isClickable: pSummary.name !== "",
          color: pSummary.name !== "" ? "text-[color:var(--info-ink)]" : "text-[color:var(--ink-1)]"
        };
        case "B": return { text: pSummary.hours.toFixed(2), isHeader: false, align: "right", isMono: true };
        case "C": return { text: pSummary.reward.toLocaleString(), isHeader: false, align: "right", isMono: true, isGreen: pSummary.reward > 0 };
        default: return { text: "", isHeader: false };
      }
    }

    return { text: "", isHeader: false };
  };

  return (
    <PageContainer>
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-4 mb-6">
        <PageHeader
          title={<>{promo.title}{" - 稼働レポート"}</>}
          description="プロモごとの稼働詳細と集計結果を表示します。"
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
              プロモ別シート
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
          <Link href="/admin/content">
            <Button variant="secondary" size="sm">一覧に戻る</Button>
          </Link>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-4">
        <div className="w-full sm:w-64">
          <label htmlFor="report-room" className="block text-[11px] font-bold text-[color:var(--ink-3)] mb-1 uppercase tracking-wider">
            店舗（外地）選択
          </label>
          <Select
            id="report-room"
            value={selectedRoomName}
            onChange={(e) => setSelectedRoomName(e.target.value)}
          >
            <option value="all">全店舗表示</option>
            {roomNames.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </Select>
        </div>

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
              <option key={m} value={m}>{m.replace("-", "年")}月</option>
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
                <option key={m} value={m}>{m.replace("-", "年")}月</option>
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
                <option key={m} value={m}>{m.replace("-", "年")}月</option>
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
            <option value="room">店舗別順（店舗名あいうえお順）</option>
            <option value="date">日付順</option>
            <option value="name">プレイヤー名前順</option>
            <option value="playTime">プレイ時間順（長い順）</option>
          </Select>
        </div>
      </div>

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
              <DataTable>
                <THead>
                  <TR>
                    <TH className="w-16">日付</TH>
                    <TH>名前</TH>
                    <TH className="w-20 text-center">開始時間</TH>
                    <TH className="w-20 text-center">終了時間</TH>
                    <TH className="w-24 text-right">プレイ時間</TH>
                    <TH className="w-24 text-right">報酬</TH>
                    <TH>店舗・備考</TH>
                    <TH className="text-right">承認済みバイイン数</TH>
                  </TR>
                </THead>
                <TBody>
                  {filteredRecords.length === 0 ? (
                    <EmptyRow colSpan={8}>該当する稼働データはありません</EmptyRow>
                  ) : (
                    filteredRecords.map((r, i) => (
                      <TR key={i} className={r.note === "注目" ? "bg-[#ff007f]/5" : ""}>
                        <TD className="font-mono text-[12px]">{r.date}</TD>
                        <TD className="font-bold text-[13px]">{r.name}</TD>
                        <TD className="text-center font-mono text-[12px]">{r.startTime}</TD>
                        <TD className="text-center font-mono text-[12px]">{r.endTime}</TD>
                        <TD className="text-right font-mono text-[13px]">{r.playTime.toFixed(2)}h</TD>
                        <TD className="text-right font-bold text-[13px] text-[color:var(--pink-ink)]">
                          {promo.pointGrant?.type === "per_buyin" ? `${r.reward.toLocaleString()} pt` : `¥${r.reward.toLocaleString()}`}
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
            <DataTable>
              <THead>
                <TR>
                  <TH>プレイヤー名</TH>
                  <TH className="w-20 text-right">合計時間</TH>
                  <TH className="w-24 text-right">合計報酬</TH>
                </TR>
              </THead>
              <TBody>
                {playerStats.length === 0 ? (
                  <EmptyRow colSpan={3}>データなし</EmptyRow>
                ) : (
                  playerStats.map((stat, i) => (
                    <TR key={i}>
                      <TD className="font-bold text-[13px]">{stat.name}</TD>
                      <TD className="text-right font-mono text-[13px]">{stat.totalPlayTime.toFixed(2)}h</TD>
                      <TD className="text-right font-black text-[13px] text-[color:var(--pink-ink)]">
                        {promo.pointGrant?.type === "per_buyin" ? `${stat.totalReward.toLocaleString()} pt` : `¥${stat.totalReward.toLocaleString()}`}
                      </TD>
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
                <col className="w-24" />
                <col className="w-40" />
                <col className="w-24" />
                <col className="w-24" />
                <col className="w-32" />
                <col className="w-24" />
                <col className="w-48" />
                <col className="w-32" />
                <col className="w-24" />
                <col className="w-40" />
                <col className="w-32" />
                <col className="w-28" />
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
                            onClick={() => setActiveCell({ row: rowNum, col: cellColIndex })}
                          >
                            <span className="truncate block">{cell.text}</span>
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
                  <col className="w-32" />
                  <col className="w-48" />
                  <col className="w-48" />
                  <col className="w-48" />
                  <col className="w-48" />
                  <col className="w-48" />
                  <col className="w-64" />
                  {selectedPlayerForDetail && <col className="w-32" />}
                </colgroup>
                <thead>
                  <tr className="bg-[color:var(--tone-info-bg)] h-6 text-center select-none text-[color:var(--ink-3)] font-normal">
                    <th className="border border-[color:var(--line-strong)] bg-[color:var(--tone-info-bg)]"></th>
                    {spreadsheetCols.slice(1, selectedPlayerForDetail ? 9 : 4).map((col, idx) => (
                      <th key={idx} className="border border-[color:var(--line-strong)] font-normal text-[11px]">{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({
                    length: selectedPlayerForDetail
                      ? Math.max(records.filter(r => r.name === selectedPlayerForDetail).length + 3, 25)
                      : Math.max(playerSummaries.length + 5, 25)
                  }).map((_, rIdx) => {
                    const rowNum = rIdx + 1;
                    return (
                      <tr key={rIdx} className="h-7 hover:bg-[#182130]/60 transition-colors">
                        <td className="border border-[color:var(--line-strong)] bg-[color:var(--tone-info-bg)] text-center select-none text-[color:var(--ink-3)] text-[11px] font-normal font-mono">{rowNum}</td>
                        {spreadsheetCols.slice(1, selectedPlayerForDetail ? 9 : 4).map((colChar, cIdx) => {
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
                                <span className="truncate block">{cell.text}</span>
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
