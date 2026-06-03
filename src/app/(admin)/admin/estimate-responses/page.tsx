"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { StatusTag, type StatusTone } from "@/components/ui/status-tag";
import {
  getEstimateResponses,
  updateEstimateResponseStatus,
  type EstimateResponseRow,
} from "@/lib/actions/estimate";
import { ALL_FEATURES } from "@/lib/estimate/catalog";

const FEATURE_NAME = new Map(ALL_FEATURES.map((f) => [f.id, f.name]));

type StatusKey = "new" | "reviewed" | "quoted";

const STATUS_META: Record<StatusKey, { label: string; tone: StatusTone }> = {
  new: { label: "新規", tone: "info" },
  reviewed: { label: "確認済", tone: "warning" },
  quoted: { label: "見積提示済", tone: "success" },
};

function fmt(n: number): string {
  return n.toLocaleString("ja-JP", { maximumFractionDigits: 2 });
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

type FilterKey = "all" | StatusKey;

export default function AdminEstimateResponsesPage() {
  const [rows, setRows] = useState<EstimateResponseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [savingId, setSavingId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const res = await getEstimateResponses();
    if (res.success) {
      setRows(res.data);
      setError(null);
    } else {
      setError(res.error);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const counts = useMemo(() => {
    const c = { all: rows.length, new: 0, reviewed: 0, quoted: 0 } as Record<FilterKey, number>;
    for (const r of rows) {
      if (r.status in c) c[r.status as StatusKey]++;
    }
    return c;
  }, [rows]);

  const filtered = filter === "all" ? rows : rows.filter((r) => r.status === filter);

  const changeStatus = async (id: string, status: StatusKey) => {
    setSavingId(id);
    const res = await updateEstimateResponseStatus({ id, status });
    if (res.success) {
      setRows((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    }
    setSavingId(null);
  };

  return (
    <PageContainer>
      <PageHeader
        title="見積もり回答"
        description="チェックシート（/estimate）から送信された見積もり回答の一覧"
      />

      {/* フィルタ */}
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        {(["all", "new", "reviewed", "quoted"] as FilterKey[]).map((k) => {
          const label = k === "all" ? "すべて" : STATUS_META[k].label;
          const active = filter === k;
          return (
            <button
              key={k}
              onClick={() => setFilter(k)}
              className="px-3 h-8 rounded-full text-[12px] font-bold transition-colors"
              style={{
                background: active ? "#dc1e32" : "#22262E",
                color: active ? "#fff" : "#9CA3AF",
              }}
            >
              {label}（{counts[k]}）
            </button>
          );
        })}
      </div>

      {loading && <p className="text-[13px] text-[#9CA3AF] px-1">読み込み中…</p>}
      {error && <p className="text-[13px] text-[#f87171] px-1">エラー: {error}</p>}

      {!loading && !error && filtered.length === 0 && (
        <p className="text-[13px] text-[#9CA3AF] px-1">該当する回答はありません。</p>
      )}

      <div className="space-y-3">
        {filtered.map((r) => {
          const meta = STATUS_META[(r.status as StatusKey)] ?? STATUS_META.new;
          return (
            <Card key={r.id} className="!p-4">
              {/* ヘッダー行 */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-[15px] text-[#E5E7EB]">
                      {r.respondentName || "（名前未記入）"}
                    </span>
                    <StatusTag tone={meta.tone}>{meta.label}</StatusTag>
                  </div>
                  <div className="text-[11px] text-[#6B7280] mt-0.5">
                    {fmtDate(r.createdAt)}　/　受付番号 {r.id}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[18px] font-extrabold text-[#E5E7EB] leading-none">
                    {fmt(r.totalCost)}
                    <span className="text-[11px] font-bold">万円</span>
                  </div>
                  <div className="text-[11px] text-[#6B7280] mt-1">
                    {r.totalCount}機能 / {fmt(r.totalMonths)}人月
                  </div>
                </div>
              </div>

              {/* 内訳 */}
              <div className="text-[12px] text-[#9CA3AF] mt-2">
                MVP 83.4万　＋　Phase2 {fmt(r.phase2Cost)}万　＋　MVP外 {fmt(r.extraCost)}万
              </div>

              {/* 必要と選ばれた機能 */}
              {r.neededIds.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {r.neededIds.map((id) => (
                    <span
                      key={id}
                      className="text-[11px] font-bold rounded px-2 py-0.5"
                      style={{ background: "#1E2A4A", color: "#93B5FF" }}
                    >
                      #{id} {FEATURE_NAME.get(id) ?? ""}
                    </span>
                  ))}
                </div>
              )}

              {/* メモ */}
              {r.note && (
                <div className="text-[12px] text-[#C7CBD1] mt-3 bg-[#1A1D23] rounded p-2 whitespace-pre-wrap">
                  {r.note}
                </div>
              )}

              {/* ステータス変更 */}
              <div className="flex items-center gap-2 mt-3">
                <span className="text-[11px] text-[#6B7280]">対応状況:</span>
                {(["new", "reviewed", "quoted"] as StatusKey[]).map((s) => (
                  <button
                    key={s}
                    disabled={savingId === r.id}
                    onClick={() => changeStatus(r.id, s)}
                    className="px-2.5 h-7 rounded text-[11px] font-bold transition-colors"
                    style={{
                      background: r.status === s ? "#dc1e32" : "#22262E",
                      color: r.status === s ? "#fff" : "#9CA3AF",
                      opacity: savingId === r.id ? 0.5 : 1,
                    }}
                  >
                    {STATUS_META[s].label}
                  </button>
                ))}
              </div>
            </Card>
          );
        })}
      </div>
    </PageContainer>
  );
}
