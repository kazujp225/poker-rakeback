"use client";

import { useState } from "react";
import { nanoid } from "nanoid";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal, ConfirmModal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input, Select, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatJstDate, getRoomById } from "@/lib/mock-store/selectors";
import type { Campaign, PointRule, PointRuleType } from "@/lib/mock-store/types";

export default function AdminCampaignsPage() {
  const { state, setState } = useMockStore();
  if (state.auth.role !== "admin") return null;

  const [campaignOpen, setCampaignOpen] = useState(false);
  const [ruleOpen, setRuleOpen] = useState(false);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(
    state.campaigns[0]?.id ?? ""
  );
  const [archiveTarget, setArchiveTarget] = useState<Campaign | null>(null);

  // campaign form state
  const [cName, setCName] = useState("");
  const [cDesc, setCDesc] = useState("");
  const [cStart, setCStart] = useState("");
  const [cEnd, setCEnd] = useState("");

  // rule form state
  const [ruleCampaignId, setRuleCampaignId] = useState<string>(state.campaigns[0]?.id ?? "");
  const [ruleType, setRuleType] = useState<PointRuleType>("continuous");
  const [ruleRoomId, setRuleRoomId] = useState<string>("");
  const [ruleRateLabel, setRuleRateLabel] = useState("");
  const [minutesPerPoint, setMinutesPerPoint] = useState(6);
  const [pointsPerUnit, setPointsPerUnit] = useState(1);
  const [thresholdMinutes, setThresholdMinutes] = useState(600);
  const [bonusPoints, setBonusPoints] = useState(500);

  function addCampaign() {
    if (!cName.trim() || !cStart || !cEnd) {
      toast("名前・開始日・終了日を入力してください", "warning");
      return;
    }
    const newCampaign: Campaign = {
      id: `cp-${nanoid(8)}`,
      name: cName.trim(),
      description: cDesc.trim() || undefined,
      startDate: cStart,
      endDate: cEnd,
      status: "active",
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, campaigns: [...prev.campaigns, newCampaign] }));
    toast("キャンペーンを作成しました", "success");
    setCampaignOpen(false);
    setCName("");
    setCDesc("");
    setCStart("");
    setCEnd("");
    setSelectedCampaignId(newCampaign.id);
  }

  function endCampaign(c: Campaign) {
    setState((prev) => ({
      ...prev,
      campaigns: prev.campaigns.map((x) =>
        x.id === c.id ? { ...x, status: "ended" } : x
      ),
    }));
    toast(`${c.name} を終了にしました`, "info");
    setArchiveTarget(null);
  }

  function addRule() {
    if (!ruleCampaignId) {
      toast("キャンペーンを選択してください", "warning");
      return;
    }
    const params =
      ruleType === "continuous"
        ? { minutesPerPoint, pointsPerUnit }
        : { thresholdMinutes, bonusPoints };
    const newRule: PointRule = {
      id: `pr-${nanoid(8)}`,
      campaignId: ruleCampaignId,
      type: ruleType,
      targetRoomId: ruleRoomId || undefined,
      targetRateLabel: ruleRateLabel.trim() || undefined,
      params,
      status: "active",
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, pointRules: [...prev.pointRules, newRule] }));
    toast("ポイントルールを追加しました", "success");
    setRuleOpen(false);
    setRuleRoomId("");
    setRuleRateLabel("");
  }

  const rulesOfSelected = state.pointRules.filter(
    (r) => r.campaignId === selectedCampaignId
  );

  return (
    <PageContainer className="max-w-none px-4 md:px-6">
      <PageHeader
        title="キャンペーン / ポイントルール"
        description="キャンペーン単位で継続付与型・達成報酬型のルールを設計します"
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setRuleOpen(true)}>
              ＋ ルール追加
            </Button>
            <Button onClick={() => setCampaignOpen(true)}>＋ キャンペーン追加</Button>
          </div>
        }
      />

      <SectionHeader title="キャンペーン一覧" />
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 mb-6">
        {state.campaigns.length === 0 && (
          <Card>
            <p className="text-[14px] text-[#8c8989]">登録済みのキャンペーンはありません</p>
          </Card>
        )}
        {state.campaigns.map((c) => {
          const active = c.id === selectedCampaignId;
          const rulesCount = state.pointRules.filter((r) => r.campaignId === c.id).length;
          return (
            <Card
              key={c.id}
              className={
                active
                  ? "!border-[#2864f0] bg-[#e3ecfd] cursor-pointer"
                  : "cursor-pointer hover:bg-[#f0f4fa]"
              }
            >
              <button
                onClick={() => setSelectedCampaignId(c.id)}
                className="block w-full text-left"
              >
                <div className="flex items-center justify-between mb-1">
                  <h3 className="text-[16px] font-bold text-[#323232]">{c.name}</h3>
                  {c.status === "active" && <StatusTag tone="success">実施中</StatusTag>}
                  {c.status === "ended" && <StatusTag tone="neutral">終了</StatusTag>}
                  {c.status === "draft" && <StatusTag tone="warning">下書き</StatusTag>}
                </div>
                <p className="text-[13px] text-[#595959] mb-2">{c.description ?? "-"}</p>
                <p className="text-[12px] text-[#8c8989]">
                  {formatJstDate(c.startDate)} 〜 {formatJstDate(c.endDate)} / ルール{rulesCount}件
                </p>
              </button>
              {c.status === "active" && (
                <div className="mt-3 flex justify-end">
                  <Button size="sm" variant="ghost" onClick={() => setArchiveTarget(c)}>
                    終了にする
                  </Button>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <SectionHeader
        title={`ポイントルール（${state.campaigns.find((c) => c.id === selectedCampaignId)?.name ?? "-"}）`}
        description="継続付与型 = 時間比例 / 達成報酬型 = 通算時間の閾値でボーナス"
      />
      <DataTable>
        <THead>
          <TR>
            <TH>タイプ</TH>
            <TH>対象店舗</TH>
            <TH>対象レート</TH>
            <TH>パラメータ</TH>
            <TH>ステータス</TH>
          </TR>
        </THead>
        <TBody>
          {rulesOfSelected.length === 0 && <EmptyRow colSpan={5}>ルールがありません</EmptyRow>}
          {rulesOfSelected.map((r) => {
            const room = getRoomById(state, r.targetRoomId);
            return (
              <TR key={r.id}>
                <TD>
                  {r.type === "continuous" ? (
                    <StatusTag tone="info">継続付与型</StatusTag>
                  ) : (
                    <StatusTag tone="success">達成報酬型</StatusTag>
                  )}
                </TD>
                <TD>{room?.name ?? "全店舗"}</TD>
                <TD>{r.targetRateLabel ?? "全レート"}</TD>
                <TD className="text-[12px] font-mono">
                  {"minutesPerPoint" in r.params
                    ? `${r.params.minutesPerPoint}分 / ${r.params.pointsPerUnit}pt`
                    : `通算${r.params.thresholdMinutes}分 → ${r.params.bonusPoints}pt`}
                </TD>
                <TD>
                  {r.status === "active" ? (
                    <StatusTag tone="success">有効</StatusTag>
                  ) : (
                    <StatusTag tone="neutral">停止</StatusTag>
                  )}
                </TD>
              </TR>
            );
          })}
        </TBody>
      </DataTable>

      <Modal
        open={campaignOpen}
        onClose={() => setCampaignOpen(false)}
        title="キャンペーンを追加"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCampaignOpen(false)}>
              キャンセル
            </Button>
            <Button onClick={addCampaign}>追加</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>名称</FieldLabel>
          <Input value={cName} onChange={(e) => setCName(e.target.value)} />
        </FormRow>
        <FormRow>
          <FieldLabel>説明</FieldLabel>
          <Textarea value={cDesc} onChange={(e) => setCDesc(e.target.value)} />
        </FormRow>
        <div className="grid grid-cols-2 gap-3">
          <FormRow>
            <FieldLabel required>開始日</FieldLabel>
            <Input type="date" value={cStart} onChange={(e) => setCStart(e.target.value)} />
          </FormRow>
          <FormRow>
            <FieldLabel required>終了日</FieldLabel>
            <Input type="date" value={cEnd} onChange={(e) => setCEnd(e.target.value)} />
          </FormRow>
        </div>
      </Modal>

      <Modal
        open={ruleOpen}
        onClose={() => setRuleOpen(false)}
        title="ポイントルールを追加"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRuleOpen(false)}>
              キャンセル
            </Button>
            <Button onClick={addRule}>追加</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>キャンペーン</FieldLabel>
          <Select
            value={ruleCampaignId}
            onChange={(e) => setRuleCampaignId(e.target.value)}
          >
            {state.campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </FormRow>
        <FormRow>
          <FieldLabel required>タイプ</FieldLabel>
          <Select value={ruleType} onChange={(e) => setRuleType(e.target.value as PointRuleType)}>
            <option value="continuous">継続付与型（時間比例）</option>
            <option value="achievement">達成報酬型（閾値ボーナス）</option>
          </Select>
        </FormRow>
        <FormRow>
          <FieldLabel>対象店舗（任意）</FieldLabel>
          <Select value={ruleRoomId} onChange={(e) => setRuleRoomId(e.target.value)}>
            <option value="">全店舗</option>
            {state.rooms
              .filter((r) => r.status === "active")
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </Select>
        </FormRow>
        <FormRow>
          <FieldLabel>対象レート（任意）</FieldLabel>
          <Input
            value={ruleRateLabel}
            onChange={(e) => setRuleRateLabel(e.target.value)}
            placeholder="例: 2/5 NL"
          />
        </FormRow>
        {ruleType === "continuous" ? (
          <div className="grid grid-cols-2 gap-3">
            <FormRow>
              <FieldLabel required>付与間隔（分）</FieldLabel>
              <Input
                type="number"
                min={1}
                value={minutesPerPoint}
                onChange={(e) => setMinutesPerPoint(Number(e.target.value))}
              />
            </FormRow>
            <FormRow>
              <FieldLabel required>単位ポイント</FieldLabel>
              <Input
                type="number"
                min={1}
                value={pointsPerUnit}
                onChange={(e) => setPointsPerUnit(Number(e.target.value))}
              />
            </FormRow>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <FormRow>
              <FieldLabel required>通算閾値（分）</FieldLabel>
              <Input
                type="number"
                min={1}
                value={thresholdMinutes}
                onChange={(e) => setThresholdMinutes(Number(e.target.value))}
              />
            </FormRow>
            <FormRow>
              <FieldLabel required>ボーナス（pt）</FieldLabel>
              <Input
                type="number"
                min={1}
                value={bonusPoints}
                onChange={(e) => setBonusPoints(Number(e.target.value))}
              />
            </FormRow>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => archiveTarget && endCampaign(archiveTarget)}
        title="キャンペーンを終了しますか？"
        description={`${archiveTarget?.name ?? ""} を終了状態にします。新規の付与計算には使用されなくなります。`}
        confirmLabel="終了にする"
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
