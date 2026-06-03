"use client";

import { useEffect, useMemo, useState } from "react";
import { getPublicEstimateResponses, type EstimateResponseRow } from "@/lib/actions/estimate";
import { ALL_FEATURES } from "@/lib/estimate/catalog";

const FEATURE_NAME = new Map(ALL_FEATURES.map((f) => [f.id, f.name]));

type StatusKey = "new" | "reviewed" | "quoted";
const STATUS_META: Record<StatusKey, { label: string; bg: string; color: string }> = {
  new: { label: "新規", bg: "#e0f2fe", color: "#0369a1" },
  reviewed: { label: "確認済", bg: "#fef9c3", color: "#854d0e" },
  quoted: { label: "見積提示済", bg: "#dcfce7", color: "#15803d" },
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

export default function PublicEstimateResponsesPage() {
  const [rows, setRows] = useState<EstimateResponseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getPublicEstimateResponses().then((res) => {
      if (res.success) setRows(res.data);
      else setError(res.error);
      setLoading(false);
    });
  }, []);

  const summary = useMemo(() => {
    if (rows.length === 0) return null;
    const totalCost = rows.reduce((a, r) => a + r.totalCost, 0);
    return { count: rows.length, avg: totalCost / rows.length };
  }, [rows]);

  return (
    <div style={{ background: "#f6f7f9", minHeight: "100vh", color: "#1a1d23" }}>
      <div style={{ maxWidth: 980, margin: "0 auto", padding: "32px 20px 80px" }}>
        <header style={{ marginBottom: 24 }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>見積もり回答 一覧</h1>
          <p style={{ color: "#5b616b", marginTop: 8, fontSize: 13.5, lineHeight: 1.7 }}>
            チェックシート（/estimate）から送信された回答の一覧です（閲覧専用）。
          </p>
          {summary && (
            <p style={{ color: "#8a909a", marginTop: 6, fontSize: 12.5 }}>
              回答数 {summary.count}件　/　平均 {fmt(summary.avg)}万円
            </p>
          )}
        </header>

        {loading && <p style={{ fontSize: 13, color: "#8a909a" }}>読み込み中…</p>}
        {error && <p style={{ fontSize: 13, color: "#dc2626" }}>エラー: {error}</p>}
        {!loading && !error && rows.length === 0 && (
          <p style={{ fontSize: 13, color: "#8a909a" }}>まだ回答はありません。</p>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {rows.map((r) => {
            const meta = STATUS_META[(r.status as StatusKey)] ?? STATUS_META.new;
            return (
              <div
                key={r.id}
                style={{ background: "#fff", border: "1px solid #e3e6ea", borderRadius: 12, padding: "16px 18px", boxShadow: "0 1px 2px rgba(0,0,0,0.03)" }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 15.5, fontWeight: 700 }}>{r.respondentName || "（名前未記入）"}</span>
                      <span style={{ fontSize: 11.5, fontWeight: 700, background: meta.bg, color: meta.color, borderRadius: 6, padding: "1px 8px" }}>
                        {meta.label}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: "#9aa0a8", marginTop: 3 }}>
                      {fmtDate(r.createdAt)}　/　受付番号 {r.id}
                    </div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontSize: 19, fontWeight: 800, color: "#0f172a", lineHeight: 1.1 }}>
                      {fmt(r.totalCost)}<span style={{ fontSize: 11.5, fontWeight: 600 }}>万円</span>
                    </div>
                    <div style={{ fontSize: 11.5, color: "#a8adb5", marginTop: 2 }}>
                      {r.totalCount}機能 / {fmt(r.totalMonths)}人月
                    </div>
                  </div>
                </div>

                <div style={{ fontSize: 12.5, color: "#7a808a", marginTop: 8 }}>
                  MVP 83.4万　＋　Phase2 {fmt(r.phase2Cost)}万　＋　MVP外 {fmt(r.extraCost)}万
                </div>

                {r.neededIds.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
                    {r.neededIds.map((id) => (
                      <span key={id} style={{ fontSize: 11.5, fontWeight: 700, background: "#eff6ff", color: "#1d4ed8", borderRadius: 6, padding: "2px 8px" }}>
                        #{id} {FEATURE_NAME.get(id) ?? ""}
                      </span>
                    ))}
                  </div>
                )}

                {r.note && (
                  <div style={{ fontSize: 12.5, color: "#3a3f48", marginTop: 12, background: "#f7f8fa", borderRadius: 8, padding: "8px 10px", whiteSpace: "pre-wrap", lineHeight: 1.6 }}>
                    {r.note}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
