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

const STYLES = `
.ec-wrap { background:#f4f6f8; min-height:100vh; color:#1a1d23; }
/* globals.css の h1..h4 は「色を明示指定」しているため、.ec-wrap の継承色では勝てず
   ダークテーマ用の白文字(#FFF8F6)のままになる。この画面は明るい背景なので
   見出しが白背景に白文字となって読めなくなる。ここで明示的に上書きする。 */
.ec-wrap h1, .ec-wrap h2, .ec-wrap h3, .ec-wrap h4 { color:#1a1d23; }
.ec-inner { max-width:920px; margin:0 auto; padding:28px 16px 200px; }
.ec-h1 { font-size:25px; font-weight:900; margin:0; letter-spacing:.01em; }
.ec-lead { color:#34383f; margin-top:10px; font-size:14.5px; font-weight:600; line-height:1.75; }
.ec-banner { margin-top:16px; background:linear-gradient(100deg,#ecfeff,#eff6ff); border:1px solid #cfe9ef; border-radius:12px; padding:14px 16px; font-size:14px; font-weight:600; line-height:1.7; color:#0c3340; }
.ec-banner b { color:#02567f; font-weight:800; }

.ec-sec { margin-top:30px; }
.ec-sec-h2 { font-size:18px; font-weight:900; margin:0 0 2px; }
.ec-sec-sub { color:#6b717a; font-size:13px; font-weight:600; margin:0 0 14px; }
.ec-list { display:flex; flex-direction:column; gap:12px; }

.ec-card { background:#fff; border:1px solid #e4e7eb; border-radius:14px; padding:16px 18px; box-shadow:0 1px 2px rgba(0,0,0,.03); transition:border-color .15s, box-shadow .15s; }
.ec-card.sel { border-color:#0ea5e9; box-shadow:0 0 0 3px rgba(14,165,233,.13); }

.ec-head { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; }
.ec-id { font-size:11px; font-weight:800; color:#59626f; }
.ec-name { font-size:16px; font-weight:800; line-height:1.35; }
.ec-rec { font-size:12px; font-weight:800; border-radius:6px; padding:0 6px; line-height:18px; }
.ec-price { text-align:right; flex-shrink:0; white-space:nowrap; }
.ec-price .v { font-size:18px; font-weight:800; color:#0f172a; }
.ec-price .u { font-size:11px; font-weight:700; }
.ec-price .m { font-size:11px; color:#59626f; margin-top:1px; }

.ec-benefit { display:flex; gap:8px; align-items:flex-start; margin-top:12px; background:linear-gradient(100deg,#f0fdf4,#ecfeff); border:1px solid #d6f0e2; border-radius:10px; padding:10px 12px; }
.ec-benefit .ico { font-size:15px; line-height:1.4; }
.ec-benefit .bx { min-width:0; }
.ec-benefit .lb { font-size:11px; font-weight:900; color:#15803d; letter-spacing:.06em; }
.ec-benefit .tx { font-size:13.5px; font-weight:700; color:#173524; line-height:1.62; margin-top:2px; }

.ec-desc { font-size:13px; font-weight:600; color:#41474f; line-height:1.62; margin:10px 0 0; }
.ec-meta { font-size:12px; font-weight:600; color:#59626f; line-height:1.6; margin:3px 0 0; }
.ec-dep { color:#a8480a; font-weight:700; }

.ec-choices { display:flex; gap:8px; margin-top:13px; }
.ec-choices button { flex:1; min-height:46px; font-size:15px; font-weight:800; border-radius:10px; cursor:pointer; border:1.5px solid #cfd3d9; background:#fff; color:#454b54; transition:all .12s; }

.ec-form { background:#fff; border:1px solid #e4e7eb; border-radius:14px; padding:16px 18px; margin-top:10px; }
.ec-form h2 { font-size:16px; font-weight:900; margin:0 0 12px; }
.ec-label { display:block; font-size:13px; font-weight:700; color:#41474f; margin-bottom:5px; }
.ec-input { width:100%; padding:11px 12px; font-size:15px; font-weight:600; border-radius:9px; border:1.5px solid #d2d6dc; background:#fff; color:#1a1d23; box-sizing:border-box; }
.ec-note-help { font-size:12px; font-weight:500; color:#59626f; margin-top:18px; line-height:1.7; }

.ec-footer { position:fixed; left:0; right:0; bottom:0; background:#fff; border-top:1px solid #e4e7eb; box-shadow:0 -4px 16px rgba(0,0,0,.07); }
.ec-footer-in { max-width:920px; margin:0 auto; padding:12px 16px; }
.ec-totals { display:flex; flex-wrap:wrap; align-items:center; gap:8px 16px; }
.ec-pill .l { font-size:11.5px; font-weight:700; color:#59626f; }
.ec-pill .v { font-size:14.5px; font-weight:800; }
.ec-grand { text-align:right; }
.ec-grand .sub { font-size:11.5px; font-weight:600; color:#59626f; }
.ec-grand .big { font-size:24px; font-weight:900; color:#0f172a; line-height:1.1; }
.ec-grand .big .u { font-size:13px; font-weight:700; }
.ec-submit { padding:13px 26px; font-size:15px; font-weight:800; border-radius:11px; border:none; cursor:pointer; background:#0369a1; color:#fff; white-space:nowrap; }
.ec-submit:disabled { background:#7dd3fc; cursor:wait; }

@media (max-width:600px) {
  .ec-inner { padding:22px 12px 210px; }
  .ec-h1 { font-size:21px; }
  .ec-card { padding:14px 14px; border-radius:12px; }
  .ec-name { font-size:15px; }
  .ec-price .v { font-size:17px; }
  .ec-grand .big { font-size:20px; }
  .ec-submit { flex:1; padding:13px 0; }
  .ec-totals { gap:6px 12px; }
  .ec-pill .v { font-size:13px; }
}
`;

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

  const selectedCount = tally.p2Count + tally.exCount;

  return (
    // 社内向け見積シート。機械翻訳が金額の単位（万・人月）を壊すため日本語固定にする。
    <div className="ec-wrap" data-no-translate>
      <style>{STYLES}</style>
      <div className="ec-inner">
        <header>
          <h1 className="ec-h1">機能のご選択シート</h1>
          <p className="ec-lead">
            基本システム（MVP・14機能）に加えて導入できる機能の一覧です。
            各機能の <strong>「期待できる効果」</strong> をご覧いただき、
            <strong>必要 / 不要 / 保留</strong> をお選びください。最後に「回答する」を押すと送信されます。
          </p>
          <div className="ec-banner">
            ポーカー運営は <b>集客 → 稼働 → 収益（レーキ）</b> の循環でできています。
            下記の機能は、その循環のどこかを強くするものです。<b>足すほど集客力・稼働率・運営効率が高まり、収益の伸びしろが広がります。</b>
            まずは効果を見て、ピンと来たものから選んでみてください。
          </div>
        </header>

        <Group title="Phase2 ― すぐ効く運用強化" subtitle="日々の運営をラクにし、稼働率と収益の取りこぼしを防ぐ機能" features={PHASE2} status={status} setFor={setFor} />
        <Group title="拡大フェーズ ― 攻めの成長機能" subtitle="集客・市場拡大・収益の新しい柱をつくる大型機能" features={EXTRA} status={status} setFor={setFor} />

        <section className="ec-form">
          <h2>回答者情報（任意）</h2>
          <label className="ec-label">お名前 / 会社名</label>
          <input
            className="ec-input"
            value={respondentName}
            onChange={(e) => setRespondentName(e.target.value)}
            placeholder="例）株式会社〇〇 田中"
            maxLength={80}
          />
          <label className="ec-label" style={{ marginTop: 12 }}>ご要望・気になる点</label>
          <textarea
            className="ec-input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="優先したい機能や、判断に迷う点など自由にご記入ください"
            maxLength={2000}
            rows={3}
            style={{ resize: "vertical" }}
          />
        </section>

        <p className="ec-note-help">
          ※ 金額は当社見積（人月単価30万円）です。翻訳費・外部サービス利用料・審査対応・アプリ保守等は別途。
          「期待できる効果」は本システムでの一般的な成果イメージで、効果を保証するものではありません。
        </p>
      </div>

      {/* 固定フッター */}
      <div className="ec-footer">
        <div className="ec-footer-in">
          {savedId && (
            <div style={{ marginBottom: 10, fontSize: 13, color: "#15803d", display: "flex", gap: 6, alignItems: "center" }}>
              <span>✅</span>
              <span>回答を送信しました。ありがとうございます（受付番号: <code style={{ background: "#f0fdf4", padding: "1px 6px", borderRadius: 4 }}>{savedId}</code>）</span>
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
          <div className="ec-totals">
            <div className="ec-pill"><div className="l">基本（MVP）</div><div className="v" style={{ color: "#59626f" }}>{fmt(MVP.cost)}万</div></div>
            <span style={{ color: "#c0c4cb" }}>＋</span>
            <div className="ec-pill"><div className="l">運用強化</div><div className="v">{fmt(tally.phase2Cost)}万 <span style={{ fontSize: 11, fontWeight: 500, color: "#59626f" }}>{tally.p2Count}件</span></div></div>
            <span style={{ color: "#c0c4cb" }}>＋</span>
            <div className="ec-pill"><div className="l">成長機能</div><div className="v">{fmt(tally.extraCost)}万 <span style={{ fontSize: 11, fontWeight: 500, color: "#59626f" }}>{tally.exCount}件</span></div></div>
            <div style={{ flex: 1, minWidth: 8 }} />
            <div className="ec-grand">
              <div className="sub">{selectedCount > 0 ? `追加 ${selectedCount}機能を選択中` : "気になる機能を選んでください"} ・ 計 {fmt(tally.totalMonths)}人月</div>
              <div className="big">{fmt(tally.totalCost)}<span className="u"> 万円</span></div>
            </div>
            <button className="ec-submit" onClick={handleSubmit} disabled={isLoading}>
              {isLoading ? "送信中…" : "回答する"}
            </button>
          </div>
        </div>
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
    <section className="ec-sec">
      <h2 className="ec-sec-h2">{title}</h2>
      <p className="ec-sec-sub">{subtitle}</p>
      <div className="ec-list">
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
    <div className={`ec-card${selected ? " sel" : ""}`}>
      <div className="ec-head">
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span className="ec-id">#{f.id}</span>
            <span className="ec-name">{f.name}</span>
            <span className="ec-rec" style={{ color: REC_COLOR[f.recommend], border: `1px solid ${REC_COLOR[f.recommend]}` }}>{f.recommend}</span>
          </div>
        </div>
        <div className="ec-price">
          <div className="v">{fmt(f.cost)}<span className="u">万</span></div>
          <div className="m">{f.months}人月</div>
        </div>
      </div>

      <div className="ec-benefit">
        <span className="ico">💡</span>
        <div className="bx">
          <div className="lb">期待できる効果</div>
          <div className="tx">{f.benefit}</div>
        </div>
      </div>

      <p className="ec-desc">{f.desc}</p>
      <p className="ec-meta">
        入れない場合：{f.fallback}
        {f.depends && <span className="ec-dep">　／　前提：{f.depends.label}</span>}
      </p>

      <div className="ec-choices">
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
        borderColor: active ? color : undefined,
        background: active ? color : undefined,
        color: active ? "#fff" : undefined,
      }}
    >
      {active ? `✓ ${label}` : label}
    </button>
  );
}
