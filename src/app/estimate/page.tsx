"use client";

import { useMemo, useState } from "react";
import {
  PHASE2,
  EXTRA,
  MVP,
  ALL_FEATURES,
  computeTotals,
  type Feature,
  type Status,
} from "@/lib/estimate/catalog";
import { submitEstimate } from "@/lib/actions/estimate";
import { useServerAction } from "@/lib/hooks/use-server-action";

const REC_COLOR: Record<Feature["recommend"], string> = {
  "◎": "#16a34a",
  "○": "#0ea5e9",
  "△": "#a16207",
  "⛔": "#9ca3af",
};

function fmt(n: number): string {
  return n.toLocaleString("ja-JP", { maximumFractionDigits: 2 });
}

export default function EstimatePage() {
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [respondentName, setRespondentName] = useState("");
  const [note, setNote] = useState("");
  const [savedId, setSavedId] = useState<string | null>(null);

  const { execute, isLoading, error } = useServerAction(submitEstimate);

  const setFor = (id: string, s: Status) => {
    setSavedId(null);
    setStatus((prev) => ({ ...prev, [id]: prev[id] === s ? "none" : s }));
  };

  const isNeeded = (id: string) => status[id] === "need";

  const tally = useMemo(() => {
    const t = computeTotals(status);
    const p2Count = PHASE2.filter((f) => status[f.id] === "need").length;
    const exCount = EXTRA.filter((f) => status[f.id] === "need").length;
    return { ...t, p2Count, exCount };
  }, [status]);

  // 依存関係の警告（必要なのに前提が未選択）
  const warnings = useMemo(
    () =>
      ALL_FEATURES.filter((f) => f.depends && isNeeded(f.id) && !isNeeded(f.depends.id)).map(
        (f) => `「#${f.id} ${f.name}」には前提として ${f.depends!.label} が必要です`,
      ),
    [status],
  );

  const handleSubmit = async () => {
    const res = await execute({
      respondentName: respondentName || undefined,
      note: note || undefined,
      selections: status,
    });
    if (res.success) setSavedId(res.data.id);
  };

  return (
    <div style={{ background: "#f6f7f9", minHeight: "100vh", color: "#1a1d23" }}>
      <div style={{ maxWidth: 980, margin: "0 auto", padding: "32px 20px 220px" }}>
        <header style={{ marginBottom: 28 }}>
          <h1 style={{ fontSize: 26, fontWeight: 700, margin: 0 }}>追加機能 精査チェックシート</h1>
          <p style={{ color: "#5b616b", marginTop: 8, fontSize: 14, lineHeight: 1.7 }}>
            最小構成のMVP（14機能・83.4万円）に<strong>含まれていない</strong>追加機能の一覧です。
            各機能の <strong>必要 / 不要 / 保留</strong> を選び、最後に「回答する」を押すと内容が保存されます。
          </p>
        </header>

        <Group title="Phase2 ― MVP後の機能強化" subtitle="MVPで手作業にしている部分を自動化・効率化する機能群" features={PHASE2} status={status} setFor={setFor} />
        <Group title="MVP外 ― 大型機能・拡大フェーズ向け" subtitle="事業の成長段階で検討する大型機能。外部サービス費・審査が別途必要なものを含む" features={EXTRA} status={status} setFor={setFor} />

        {/* 回答者情報 */}
        <section style={{ background: "#fff", border: "1px solid #e3e6ea", borderRadius: 12, padding: 16, marginTop: 8 }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 12px" }}>回答者情報（任意）</h2>
          <label style={{ display: "block", fontSize: 12.5, color: "#5b616b", marginBottom: 4 }}>お名前 / 会社名</label>
          <input
            value={respondentName}
            onChange={(e) => setRespondentName(e.target.value)}
            placeholder="例）株式会社〇〇 田中"
            maxLength={80}
            style={inputStyle}
          />
          <label style={{ display: "block", fontSize: 12.5, color: "#5b616b", margin: "12px 0 4px" }}>ご要望・メモ</label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="気になる点や優先したい機能など、自由にご記入ください"
            maxLength={2000}
            rows={3}
            style={{ ...inputStyle, resize: "vertical" }}
          />
        </section>

        <p style={{ fontSize: 12, color: "#8a909a", marginTop: 20, lineHeight: 1.7 }}>
          ※ 金額は当社見積（人月単価30万円）です。翻訳費・外部サービス利用料・審査対応・アプリ保守等は別途。
          おすすめ度（◎○△）は判断の目安です。
        </p>
      </div>

      {/* 固定フッター：合計 + 回答する */}
      <div
        style={{
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          background: "#fff",
          borderTop: "1px solid #e3e6ea",
          boxShadow: "0 -4px 16px rgba(0,0,0,0.06)",
        }}
      >
        <div style={{ maxWidth: 980, margin: "0 auto", padding: "14px 20px" }}>
          {savedId && (
            <div style={{ marginBottom: 10, fontSize: 13, color: "#15803d", display: "flex", gap: 6, alignItems: "center" }}>
              <span>✅</span>
              <span>回答を保存しました（受付番号: <code style={{ background: "#f0fdf4", padding: "1px 6px", borderRadius: 4 }}>{savedId}</code>）</span>
            </div>
          )}
          {error && (
            <div style={{ marginBottom: 10, fontSize: 13, color: "#dc2626", display: "flex", gap: 6 }}>
              <span>⚠️</span><span>{error}</span>
            </div>
          )}
          {warnings.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              {warnings.map((w, i) => (
                <div key={i} style={{ fontSize: 12.5, color: "#b45309", display: "flex", gap: 6 }}>
                  <span>⚠️</span><span>{w}</span>
                </div>
              ))}
            </div>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px 20px" }}>
            <Pill label="MVP（確定）" cost={MVP.cost} sub={`${MVP.features}機能`} muted />
            <span style={{ color: "#c0c4cb" }}>＋</span>
            <Pill label="Phase2" cost={tally.phase2Cost} sub={`${tally.p2Count}機能`} />
            <span style={{ color: "#c0c4cb" }}>＋</span>
            <Pill label="MVP外" cost={tally.extraCost} sub={`${tally.exCount}機能`} />
            <div style={{ flex: 1, minWidth: 12 }} />
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 11.5, color: "#8a909a" }}>
                合計 {tally.totalCount}機能 / {fmt(tally.totalMonths)}人月
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: "#0f172a", lineHeight: 1.1 }}>
                {fmt(tally.totalCost)}<span style={{ fontSize: 14, fontWeight: 600 }}> 万円</span>
              </div>
            </div>
            <button
              onClick={handleSubmit}
              disabled={isLoading}
              style={{
                padding: "12px 28px",
                fontSize: 15,
                fontWeight: 700,
                borderRadius: 10,
                border: "none",
                cursor: isLoading ? "wait" : "pointer",
                background: isLoading ? "#7dd3fc" : "#0284c7",
                color: "#fff",
                whiteSpace: "nowrap",
              }}
            >
              {isLoading ? "保存中…" : "回答する"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "9px 12px",
  fontSize: 14,
  borderRadius: 8,
  border: "1px solid #d8dbe0",
  background: "#fff",
  color: "#1a1d23",
  boxSizing: "border-box",
};

function Pill({ label, cost, sub, muted }: { label: string; cost: number; sub: string; muted?: boolean }) {
  return (
    <div>
      <div style={{ fontSize: 11.5, color: "#8a909a" }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 700, color: muted ? "#9aa0a8" : "#1a1d23" }}>
        {fmt(cost)}万 <span style={{ fontSize: 11, fontWeight: 500, color: "#a8adb5" }}>{sub}</span>
      </div>
    </div>
  );
}

function Group({
  title,
  subtitle,
  features,
  status,
  setFor,
}: {
  title: string;
  subtitle: string;
  features: Feature[];
  status: Record<string, Status>;
  setFor: (id: string, s: Status) => void;
}) {
  return (
    <section style={{ marginBottom: 32 }}>
      <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 2px" }}>{title}</h2>
      <p style={{ color: "#7a808a", fontSize: 12.5, margin: "0 0 14px" }}>{subtitle}</p>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {features.map((f) => (
          <Card key={f.id} f={f} status={status[f.id] ?? "none"} setFor={setFor} />
        ))}
      </div>
    </section>
  );
}

function Card({ f, status, setFor }: { f: Feature; status: Status; setFor: (id: string, s: Status) => void }) {
  const selected = status === "need";
  return (
    <div
      style={{
        background: "#fff",
        border: `1px solid ${selected ? "#0ea5e9" : "#e3e6ea"}`,
        borderRadius: 12,
        padding: "14px 16px",
        boxShadow: selected ? "0 0 0 3px rgba(14,165,233,0.12)" : "0 1px 2px rgba(0,0,0,0.03)",
        transition: "border-color .15s, box-shadow .15s",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "#9aa0a8" }}>#{f.id}</span>
            <span style={{ fontSize: 15, fontWeight: 700 }}>{f.name}</span>
            <span
              title="おすすめ度"
              style={{ fontSize: 12, fontWeight: 700, color: REC_COLOR[f.recommend], border: `1px solid ${REC_COLOR[f.recommend]}`, borderRadius: 6, padding: "0 6px" }}
            >
              {f.recommend}
            </span>
          </div>
          <p style={{ margin: "6px 0 0", fontSize: 13, color: "#3a3f48", lineHeight: 1.6 }}>{f.desc}</p>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "#8a909a", lineHeight: 1.6 }}>
            入れない場合：{f.fallback}
            {f.depends && <span style={{ color: "#b45309" }}>　／　前提：{f.depends.label}</span>}
          </p>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: "#0f172a" }}>{fmt(f.cost)}<span style={{ fontSize: 11, fontWeight: 600 }}>万</span></div>
          <div style={{ fontSize: 11, color: "#a8adb5" }}>{f.months}人月</div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <Choice label="必要" active={status === "need"} color="#0ea5e9" onClick={() => setFor(f.id, "need")} />
        <Choice label="不要" active={status === "skip"} color="#64748b" onClick={() => setFor(f.id, "skip")} />
        <Choice label="保留" active={status === "hold"} color="#a16207" onClick={() => setFor(f.id, "hold")} />
      </div>
    </div>
  );
}

function Choice({ label, active, color, onClick }: { label: string; active: boolean; color: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        flex: 1,
        padding: "7px 0",
        fontSize: 13,
        fontWeight: 600,
        borderRadius: 8,
        cursor: "pointer",
        border: `1px solid ${active ? color : "#d8dbe0"}`,
        background: active ? color : "#fff",
        color: active ? "#fff" : "#5b616b",
        transition: "all .12s",
      }}
    >
      {label}
    </button>
  );
}
