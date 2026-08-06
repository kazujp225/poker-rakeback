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
  name: string;
  startTime: string;
  endTime: string;
  playTime: number;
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
const spreadsheetCols = ["", "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"];

export default function PromoReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [promo, setPromo] = useState<ContentItem | null>(null);
  const [rooms, setRoomsList] = useState<{ id: string; name: string }[]>([]);
  const [selectedRoomName, setSelectedRoomName] = useState<string>("all");
  const [loading, setLoading] = useState(true);

  // 表示モードのステート
  const [viewMode, setViewMode] = useState<"standard" | "spreadsheet-promo" | "spreadsheet-players">("standard");
  // スプレッドシートモード用のアクティブセルステート
  const [activeCell, setActiveCell] = useState<{ row: number; col: number } | null>(null);
  // 詳細表示用の選択されたプレイヤー名
  const [selectedPlayerForDetail, setSelectedPlayerForDetail] = useState<string | null>(null);

  // DBからフェッチする動的データ用のステート
  const [promoRecords, setPromoRecords] = useState<ReportRecord[]>([]);
  const [dbPlayerSummaries, setDbPlayerSummaries] = useState<PlayerSummary[]>([]);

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
          name: r.name,
          startTime: r.startTime,
          endTime: r.endTime,
          playTime: r.playTime,
          reward: r.reward,
          roomName: r.roomName,
          note: r.note || undefined,
        }));
        setPromoRecords(formattedRecords);
        setDbPlayerSummaries(reportData.playerSummaries);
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
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-white/10 border-t-white/60" />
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

  const records = promoRecords;

  // フィルター処理
  const filteredRecords = selectedRoomName === "all"
    ? records
    : records.filter((r) => r.roomName === selectedRoomName);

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

  // ─── スプレッドシート：プロモ別レポートのセル内容生成 ───
  const getPromoCellContent = (rowNum: number, colChar: string) => {
    if (["A", "B", "C", "D", "E", "F", "G"].includes(colChar)) {
      if (rowNum === 1) {
        const headers: Record<string, string> = {
          A: "日付", B: "名前", C: "開始時間", D: "終了時間", E: "プレイ時間(切捨て)", F: "報酬", G: "備考欄"
        };
        return { text: headers[colChar], isHeader: true };
      }

      const record = filteredRecords[rowNum - 2];
      if (!record) return { text: "", isHeader: false };

      const isYellow = record.name === "Yuko Yagura";

      switch (colChar) {
        case "A": return { text: record.date, isHeader: false, align: "left", isMono: true, isYellow };
        case "B": return { text: record.name, isHeader: false, align: "left", isBold: true, isYellow };
        case "C": return { text: record.startTime, isHeader: false, align: "center", isMono: true, isYellow };
        case "D": return { text: record.endTime, isHeader: false, align: "center", isMono: true, isYellow };
        case "E": return { text: record.playTime.toFixed(2), isHeader: false, align: "right", isMono: true, isYellow };
        case "F": return { text: record.reward.toLocaleString(), isHeader: false, align: "right", isMono: true, isYellow, isGreen: !isYellow };
        case "G": return { text: record.roomName, isHeader: false, align: "left", isYellow, color: "text-[#6B7280]" };
        default: return { text: "", isHeader: false };
      }
    }

    if (colChar === "H") return { text: "", isHeader: false };

    if (["I", "J", "K", "L"].includes(colChar)) {
      if (rowNum === 1) return { text: "", isHeader: false };
      if (rowNum === 2) {
        if (colChar === "I") return { text: "07/31", isHeader: false, isSubHeaderDate: true };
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
        case "I": return { text: "07-31", isHeader: false, align: "left", isMono: true };
        case "J": return { text: stat.name, isHeader: false, align: "left", isBold: true };
        case "K": return { text: stat.totalPlayTime.toFixed(0), isHeader: false, align: "right", isMono: true };
        case "L": return { text: stat.totalReward > 0 ? stat.totalReward.toLocaleString() : "", isHeader: false, align: "right", isMono: true, isPink: true };
        default: return { text: "", isHeader: false };
      }
    }
    return { text: "", isHeader: false };
  };

  // スプレッドシート全体の行数決定
  const spreadsheetRowCount = Math.max(filteredRecords.length + 2, playerStats.length + 5, 30);

  // ─── スプレッドシート：プレイヤー別集計＆個人詳細のセル内容生成 ───
  const getPlayerCellContent = (rowNum: number, colChar: string) => {
    // 1. 個人の詳細履歴を表示中 (画像2再現)
    if (selectedPlayerForDetail) {
      const details = promoRecords.filter(r => r.name === selectedPlayerForDetail);
      if (["A", "B", "C", "D", "E", "F", "G"].includes(colChar)) {
        if (rowNum === 1) {
          const headers: Record<string, string> = {
            A: "日付", B: "名前", C: "開始時間", D: "終了時間", E: "プレイ時間(切捨て)", F: "報酬", G: "備考欄"
          };
          return { text: headers[colChar], isHeader: true };
        }

        const record = details[rowNum - 2];
        if (!record) return { text: "", isHeader: false };

        switch (colChar) {
          case "A": return { text: record.date, isHeader: false, align: "left", isMono: true };
          case "B": return { text: record.name, isHeader: false, align: "left", isBold: true };
          case "C": return { text: record.startTime, isHeader: false, align: "center", isMono: true };
          case "D": return { text: record.endTime, isHeader: false, align: "center", isMono: true };
          case "E": return { text: record.playTime.toFixed(2), isHeader: false, align: "right", isMono: true };
          case "F": return { text: record.reward.toLocaleString(), isHeader: false, align: "right", isMono: true, isGreen: true };
          case "G": return { text: record.note || record.roomName, isHeader: false, align: "left", color: "text-[#6B7280]" };
          default: return { text: "", isHeader: false };
        }
      }
      return { text: "", isHeader: false };
    }

    // 2. プレイヤー一覧を集計表示中 (画像1再現)
    if (["A", "B", "C"].includes(colChar)) {
      if (rowNum === 1) {
        const headers: Record<string, string> = {
          A: "名前",
          B: "プレイ時間(切捨",
          C: "rakeback"
        };
        return { text: headers[colChar], isHeader: true };
      }

      // 「総計」行の判定 (プレイヤー数 + 2 行目)
      const isTotalRow = rowNum === dbPlayerSummaries.length + 2;
      if (isTotalRow) {
        const totalHours = dbPlayerSummaries.reduce((sum, p) => sum + p.hours, 0);
        const totalRakeback = dbPlayerSummaries.reduce((sum, p) => sum + p.reward, 0);
        switch (colChar) {
          case "A": return { text: "総計", isHeader: false, isBold: true, isTotal: true };
          case "B": return { text: totalHours.toFixed(2), isHeader: false, align: "right", isMono: true, isBold: true, isTotal: true };
          case "C": return { text: totalRakeback.toLocaleString(), isHeader: false, align: "right", isMono: true, isBold: true, isTotal: true };
          default: return { text: "", isHeader: false };
        }
      }

      const pSummary = dbPlayerSummaries[rowNum - 2];
      if (!pSummary) return { text: "", isHeader: false };

      switch (colChar) {
        case "A": return {
          text: pSummary.name,
          isHeader: false,
          align: "left",
          isBold: pSummary.name !== "",
          isClickable: pSummary.name !== "",
          color: pSummary.name !== "" ? "text-[#1a73e8]" : "text-black"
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
          title={`${promo.title} - 稼働レポート`}
          description="プロモごとの稼働詳細と集計結果を表示します。"
        />
        <div className="flex flex-wrap items-center gap-2">
          {/* 表示モード切り替えトグル */}
          <div className="flex bg-[#16191E] rounded-md p-0.5 border border-white/5">
            <button
              onClick={() => handleViewModeChange("standard")}
              className={`px-3 py-1.5 text-[11px] font-bold rounded transition-colors ${
                viewMode === "standard"
                  ? "bg-[#ff007f] text-[#000000]"
                  : "text-[#9CA3AF] hover:text-[#E5E7EB]"
              }`}
            >
              標準テーブル
            </button>
            <button
              onClick={() => handleViewModeChange("spreadsheet-promo")}
              className={`px-3 py-1.5 text-[11px] font-bold rounded transition-colors ${
                viewMode === "spreadsheet-promo"
                  ? "bg-[#ff007f] text-[#000000]"
                  : "text-[#9CA3AF] hover:text-[#E5E7EB]"
              }`}
            >
              プロモ別シート
            </button>
            <button
              onClick={() => handleViewModeChange("spreadsheet-players")}
              className={`px-3 py-1.5 text-[11px] font-bold rounded transition-colors ${
                viewMode === "spreadsheet-players"
                  ? "bg-[#ff007f] text-[#000000]"
                  : "text-[#9CA3AF] hover:text-[#E5E7EB]"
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

      <div className="mb-6 max-w-xs">
        <label className="block text-[11px] font-bold text-[#6B7280] mb-1 uppercase tracking-wider">
          店舗（外地）選択
        </label>
        <Select
          value={selectedRoomName}
          onChange={(e) => setSelectedRoomName(e.target.value)}
        >
          <option value="all">すべて表示</option>
          {rooms.map((r) => (
            <option key={r.id} value={r.name}>{r.name}</option>
          ))}
        </Select>
      </div>

      {records.length === 0 ? (
        <div className="border border-white/5 rounded-lg p-12 text-center text-[#6B7280] bg-[#16191E]">
          稼働データが存在しません。
        </div>
      ) : viewMode === "standard" ? (
        /* 通常テーブル表示 */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* 稼働詳細テーブル (左側 2/3) */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-[13px] font-bold text-[#E5E7EB] border-l-2 border-[#ff007f] pl-2 flex items-center justify-between">
              <span>稼働詳細一覧</span>
              <span className="text-[10px] text-[#6B7280] font-normal font-mono">
                件数: {filteredRecords.length} 件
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
                  </TR>
                </THead>
                <TBody>
                  {filteredRecords.length === 0 ? (
                    <EmptyRow colSpan={7}>該当する稼働データはありません</EmptyRow>
                  ) : (
                    filteredRecords.map((r, i) => (
                      <TR key={i} className={r.note === "注目" ? "bg-[#ff007f]/5" : ""}>
                        <TD className="font-mono text-[12px]">{r.date}</TD>
                        <TD className="font-bold text-[13px]">{r.name}</TD>
                        <TD className="text-center font-mono text-[12px]">{r.startTime}</TD>
                        <TD className="text-center font-mono text-[12px]">{r.endTime}</TD>
                        <TD className="text-right font-mono text-[13px]">{r.playTime.toFixed(2)}h</TD>
                        <TD className="text-right font-bold text-[13px] text-[#ff007f]">
                          ¥{r.reward.toLocaleString()}
                        </TD>
                        <TD className="text-[11px] text-[#6B7280]">
                          <div className="flex items-center gap-1.5">
                            {r.note === "注目" && (
                              <span className="inline-block bg-[#ff007f] text-[#000000] text-[9px] font-black px-1 py-0.2 rounded-sm leading-tight">
                                {r.note}
                              </span>
                            )}
                            <span>{r.roomName}</span>
                          </div>
                        </TD>
                      </TR>
                    ))
                  )}
                </TBody>
              </DataTable>
            </div>
          </div>

          {/* プレイヤー別集計テーブル (右側 1/3) */}
          <div className="space-y-3">
            <h3 className="text-[13px] font-bold text-[#E5E7EB] border-l-2 border-[#ff007f] pl-2">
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
                      <TD className="text-right font-black text-[13px] text-[#ff007f]">
                        ¥{stat.totalReward.toLocaleString()}
                      </TD>
                    </TR>
                  ))
                )}
              </TBody>
            </DataTable>
          </div>
        </div>
      ) : viewMode === "spreadsheet-promo" ? (
        /* 1. Googleスプレッドシート風：プロモ別表示 */
        <div className="w-full bg-[#f8f9fa] border border-[#cbd5e1] rounded-lg p-2 overflow-auto max-h-[750px] shadow-inner">
          <div className="inline-block min-w-full">
            <table className="border-collapse bg-white text-black font-sans text-[13px] table-fixed w-full min-w-[1200px]">
              <colgroup>
                <col className="w-10" />
                <col className="w-24" />
                <col className="w-40" />
                <col className="w-24" />
                <col className="w-24" />
                <col className="w-32" />
                <col className="w-24" />
                <col className="w-48" />
                <col className="w-8" />
                <col className="w-24" />
                <col className="w-40" />
                <col className="w-32" />
                <col className="w-28" />
              </colgroup>
              <thead>
                <tr className="bg-[#f8f9fa] h-6 text-center select-none text-[#5f6368] font-normal">
                  <th className="border border-[#cbd5e1] bg-[#e8eaed]"></th>
                  {spreadsheetCols.slice(1).map((col, idx) => (
                    <th key={idx} className="border border-[#cbd5e1] font-normal text-[11px]">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: spreadsheetRowCount }).map((_, rIdx) => {
                  const rowNum = rIdx + 1;
                  return (
                    <tr key={rIdx} className="h-7 hover:bg-[#f8f9fa]/50">
                      <td className="border border-[#cbd5e1] bg-[#f8f9fa] text-center select-none text-[#5f6368] text-[11px] font-normal font-mono">{rowNum}</td>
                      {spreadsheetCols.slice(1).map((colChar, cIdx) => {
                        const cellColIndex = cIdx + 1;
                        const cell = getPromoCellContent(rowNum, colChar);
                        const isActive = activeCell?.row === rowNum && activeCell?.col === cellColIndex;

                        let cellClasses = "border border-[#e2e8f0] px-2 py-1 relative select-none cursor-cell transition-all";
                        if (cell.isHeader) {
                          cellClasses += " bg-[#1b365d] text-white font-bold text-center";
                        } else if (cell.isSubHeaderDate) {
                          cellClasses += " bg-[#f3f3f3] text-[#1b365d] font-bold text-center border-b-[#cbd5e1]";
                        } else if (cell.isYellow) {
                          cellClasses += " bg-[#ffff00] text-black font-semibold";
                        } else {
                          cellClasses += " text-black bg-white";
                        }

                        if (cell.align === "center") cellClasses += " text-center";
                        if (cell.align === "right") cellClasses += " text-right";
                        if (cell.isMono) cellClasses += " font-mono";
                        if (cell.isBold) cellClasses += " font-bold";
                        if (cell.isGreen) cellClasses += " text-[#137333] font-bold";
                        if (cell.isPink) cellClasses += " text-[#d93025] font-black";
                        if (isActive) cellClasses += " outline outline-2 outline-[#1a73e8] -outline-offset-2 z-10";

                        return (
                          <td
                            key={cIdx}
                            className={cellClasses}
                            onClick={() => setActiveCell({ row: rowNum, col: cellColIndex })}
                          >
                            <span className="truncate block">{cell.text}</span>
                            {isActive && <div className="absolute w-1.5 h-1.5 bg-[#1a73e8] -right-[3.5px] -bottom-[3.5px] border border-white cursor-crosshair z-20" />}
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
        /* 2. Googleスプレッドシート風：プレイヤー別表示 */
        <div className="space-y-4">
          {selectedPlayerForDetail && (
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-bold text-[#ff007f]">{selectedPlayerForDetail} の詳細稼働履歴を表示中</span>
              <button
                onClick={handlePlayerDetailClose}
                className="text-[12px] bg-[#1F2937] hover:bg-[#374151] text-[#E5E7EB] font-bold px-3 py-1 rounded border border-white/5 transition-colors"
              >
                ← プレイヤー一覧に戻る
              </button>
            </div>
          )}

          <div className="w-full bg-[#f8f9fa] border border-[#cbd5e1] rounded-lg p-2 overflow-auto max-h-[700px] shadow-inner">
            <div className="inline-block min-w-full">
              <table className="border-collapse bg-white text-black font-sans text-[13px] table-fixed w-full min-w-[900px]">
                <colgroup>
                  <col className="w-10" />
                  <col className="w-32" />
                  <col className="w-48" />
                  <col className="w-48" />
                  <col className="w-48" />
                  <col className="w-48" />
                  <col className="w-48" />
                  <col className="w-64" />
                </colgroup>
                <thead>
                  <tr className="bg-[#f8f9fa] h-6 text-center select-none text-[#5f6368] font-normal">
                    <th className="border border-[#cbd5e1] bg-[#e8eaed]"></th>
                    {spreadsheetCols.slice(1, selectedPlayerForDetail ? 8 : 4).map((col, idx) => (
                      <th key={idx} className="border border-[#cbd5e1] font-normal text-[11px]">{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({
                    length: selectedPlayerForDetail
                      ? Math.max(promoRecords.filter(r => r.name === selectedPlayerForDetail).length + 3, 30)
                      : Math.max(dbPlayerSummaries.length + 5, 30)
                  }).map((_, rIdx) => {
                    const rowNum = rIdx + 1;
                    return (
                      <tr key={rIdx} className="h-7 hover:bg-[#f8f9fa]/50">
                        <td className="border border-[#cbd5e1] bg-[#f8f9fa] text-center select-none text-[#5f6368] text-[11px] font-normal font-mono">{rowNum}</td>
                        {spreadsheetCols.slice(1, selectedPlayerForDetail ? 8 : 4).map((colChar, cIdx) => {
                          const cellColIndex = cIdx + 1;
                          const cell = getPlayerCellContent(rowNum, colChar);
                          const isActive = activeCell?.row === rowNum && activeCell?.col === cellColIndex;

                          let cellClasses = "border border-[#e2e8f0] px-2 py-1 relative select-none transition-all";

                          if (cell.isHeader) {
                            cellClasses += " bg-[#1b365d] text-white font-bold text-center";
                          } else if (cell.isTotal) {
                            cellClasses += " bg-[#e8eaed] text-black font-bold border-t-2 border-t-black";
                          } else {
                            cellClasses += ` bg-white ${cell.isClickable ? "" : "text-black"}`;
                          }

                          if (cell.isClickable) cellClasses += " text-[#1a73e8] hover:underline cursor-pointer font-bold";
                          else cellClasses += " cursor-cell";

                          if (cell.align === "center") cellClasses += " text-center";
                          if (cell.align === "right") cellClasses += " text-right";
                          if (cell.isMono) cellClasses += " font-mono";
                          if (cell.isBold) cellClasses += " font-bold";
                          if (cell.isGreen) cellClasses += " text-[#137333] font-bold";
                          if (isActive) cellClasses += " outline outline-2 outline-[#1a73e8] -outline-offset-2 z-10";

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
                              <span className="truncate block">{cell.text}</span>
                              {isActive && <div className="absolute w-1.5 h-1.5 bg-[#1a73e8] -right-[3.5px] -bottom-[3.5px] border border-white cursor-crosshair z-20" />}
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
