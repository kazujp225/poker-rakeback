"use client";

import { useEffect, useMemo, useState } from "react";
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
import { formatJstDate } from "@/lib/mock-store/selectors";
import type { Campaign, PointRule, PointRuleType, PokerRoom } from "@/lib/mock-store/types";
import {
  getCampaigns,
  createCampaign,
  duplicateCampaign,
  updateCampaign,
  createPointRule,
} from "@/lib/actions/campaigns";
import { getRooms } from "@/lib/actions/master";

type RuleWithCampaign = PointRule;
type CampaignWithRules = Campaign & { rules: PointRule[] };

export default function AdminCampaignsPage() {
  const { state, setState } = useMockStore();
  if (state.auth.role !== "admin") return null;

  const [campaigns, setCampaigns] = useState<CampaignWithRules[]>([]);
  const [rooms, setRooms] = useState<PokerRoom[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [localMode, setLocalMode] = useState(false);

  const [campaignOpen, setCampaignOpen] = useState(false);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [ruleOpen, setRuleOpen] = useState(false);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>("");
  const [archiveTarget, setArchiveTarget] = useState<Campaign | null>(null);
  const [duplicateSource, setDuplicateSource] = useState<CampaignWithRules | null>(null);

  // campaign form state
  const [cName, setCName] = useState("");
  const [cDesc, setCDesc] = useState("");
  const [cStart, setCStart] = useState("");
  const [cEnd, setCEnd] = useState("");
  const [duplicateStart, setDuplicateStart] = useState("");
  const [duplicateEnd, setDuplicateEnd] = useState("");

  // rule form state
  const [ruleCampaignId, setRuleCampaignId] = useState<string>("");
  const [ruleType, setRuleType] = useState<PointRuleType>("continuous");
  const [ruleRoomId, setRuleRoomId] = useState<string>("");
  const [ruleRateLabel, setRuleRateLabel] = useState("");
  const [minutesPerPoint, setMinutesPerPoint] = useState(6);
  const [pointsPerUnit, setPointsPerUnit] = useState(1);
  const [thresholdMinutes, setThresholdMinutes] = useState(600);
  const [bonusPoints, setBonusPoints] = useState(500);

  function syncFromMockStore() {
    const mockCampaigns: CampaignWithRules[] = state.campaigns.map((campaign) => ({
      ...campaign,
      description: campaign.description ?? undefined,
      rules: state.pointRules.filter((rule) => rule.campaignId === campaign.id),
    }));
    setCampaigns(mockCampaigns);
    setRooms(state.rooms);
    if (mockCampaigns.length > 0) {
      setSelectedCampaignId((prev) => prev || mockCampaigns[0].id);
      setRuleCampaignId((prev) => prev || mockCampaigns[0].id);
    }
  }

  async function loadData() {
    setIsLoading(true);
    try {
      const [campaignData, roomData] = await Promise.all([
        getCampaigns(),
        getRooms(),
      ]);
      const normalizedCampaigns: CampaignWithRules[] = campaignData.map((campaign) => ({
        id: campaign.id,
        name: campaign.name,
        description: campaign.description ?? undefined,
        startDate: campaign.startDate,
        endDate: campaign.endDate,
        status: campaign.status as Campaign["status"],
        createdAt: campaign.createdAt.toISOString(),
        rules: campaign.rules.map((rule) => ({
          id: rule.id,
          campaignId: rule.campaignId,
          type: rule.type as PointRuleType,
          targetRoomId: rule.targetRoomId ?? undefined,
          targetRateLabel: rule.targetRateLabel ?? undefined,
          params: rule.params as PointRule["params"],
          status: rule.status as PointRule["status"],
          createdAt: rule.createdAt.toISOString(),
        })),
      }));
      const normalizedRooms: PokerRoom[] = roomData.map((room) => ({
        id: room.id,
        countryId: room.countryId,
        name: room.name,
        address: room.address ?? undefined,
        status: room.status as PokerRoom["status"],
      }));
      setLocalMode(false);
      setCampaigns(normalizedCampaigns);
      setRooms(normalizedRooms);
      
      // 最初の一件をデフォルト選択にする
      if (normalizedCampaigns.length > 0) {
        setSelectedCampaignId((prev) => prev || normalizedCampaigns[0].id);
        setRuleCampaignId((prev) => prev || normalizedCampaigns[0].id);
      }
    } catch {
      setLocalMode(true);
      syncFromMockStore();
      toast("DATABASE_URL がないため、ローカルモックデータで表示しています", "info");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!localMode) return;
    syncFromMockStore();
  }, [localMode, state]);

  async function addCampaign() {
    if (!cName.trim() || !cStart || !cEnd) {
      toast("名前・開始日・終了日を入力してください", "warning");
      return;
    }
    if (cStart > cEnd) {
      toast("開始日は終了日以前にしてください", "warning");
      return;
    }
    if (localMode) {
      const id = `cp-${nanoid(10)}`;
      setState((prev) => ({
        ...prev,
        campaigns: [
          {
            id,
            name: cName.trim(),
            description: cDesc.trim() || undefined,
            startDate: cStart,
            endDate: cEnd,
            status: "active",
            createdAt: new Date().toISOString(),
          },
          ...prev.campaigns,
        ],
      }));
      toast("キャンペーンを作成しました", "success");
      setCampaignOpen(false);
      setCName("");
      setCDesc("");
      setCStart("");
      setCEnd("");
      setSelectedCampaignId(id);
      setRuleCampaignId(id);
      return;
    }
    setIsProcessing(true);
    const result = await createCampaign({
      name: cName.trim(),
      description: cDesc.trim() || undefined,
      startDate: cStart,
      endDate: cEnd,
      status: "active",
    });
    setIsProcessing(false);
    if (result.success) {
      toast("キャンペーンを作成しました", "success");
      setCampaignOpen(false);
      setCName("");
      setCDesc("");
      setCStart("");
      setCEnd("");
      if (result.data) {
        setSelectedCampaignId(result.data.id);
        setRuleCampaignId(result.data.id);
      }
      await loadData();
    } else {
      toast(result.error || "作成に失敗しました", "danger");
    }
  }

  function openDuplicateModal(campaign: CampaignWithRules) {
    setDuplicateSource(campaign);
    setDuplicateStart(campaign.startDate);
    setDuplicateEnd(campaign.endDate);
    setDuplicateOpen(true);
  }

  async function addDuplicatedCampaign() {
    if (!duplicateSource || !duplicateStart || !duplicateEnd) {
      toast("開始日・終了日を入力してください", "warning");
      return;
    }
    if (duplicateStart > duplicateEnd) {
      toast("開始日は終了日以前にしてください", "warning");
      return;
    }
    if (localMode) {
      const campaignId = `cp-${nanoid(10)}`;
      const createdAt = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        campaigns: [
          {
            id: campaignId,
            name: duplicateSource.name,
            description: duplicateSource.description ?? undefined,
            startDate: duplicateStart,
            endDate: duplicateEnd,
            status: "active",
            createdAt,
          },
          ...prev.campaigns,
        ],
        pointRules: [
          ...duplicateSource.rules.map((rule) => ({
            ...rule,
            id: `pr-${nanoid(10)}`,
            campaignId,
            params: { ...rule.params },
            createdAt,
          })),
          ...prev.pointRules,
        ],
      }));
      toast("キャンペーンを複製しました", "success");
      setDuplicateOpen(false);
      setSelectedCampaignId(campaignId);
      setRuleCampaignId(campaignId);
      setDuplicateSource(null);
      return;
    }

    setIsProcessing(true);
    const result = await duplicateCampaign(duplicateSource.id, {
      startDate: duplicateStart,
      endDate: duplicateEnd,
    });
    setIsProcessing(false);

    if (result.success) {
      toast("キャンペーンを複製しました", "success");
      setDuplicateOpen(false);
      setSelectedCampaignId(result.data.id);
      setRuleCampaignId(result.data.id);
      setDuplicateSource(null);
      await loadData();
    } else {
      toast(result.error || "複製に失敗しました", "danger");
    }
  }

  async function endCampaign(c: Campaign) {
    if (localMode) {
      setState((prev) => ({
        ...prev,
        campaigns: prev.campaigns.map((campaign) =>
          campaign.id === c.id ? { ...campaign, status: "ended" } : campaign
        ),
      }));
      toast(`${c.name} を終了にしました`, "info");
      setArchiveTarget(null);
      return;
    }
    setIsProcessing(true);
    const result = await updateCampaign(c.id, {
      status: "ended",
    });
    setIsProcessing(false);
    if (result.success) {
      toast(`${c.name} を終了にしました`, "info");
      setArchiveTarget(null);
      await loadData();
    } else {
      toast(result.error || "終了処理に失敗しました", "danger");
    }
  }

  async function addRule() {
    if (!ruleCampaignId) {
      toast("キャンペーンを選択してください", "warning");
      return;
    }
    const params =
      ruleType === "continuous"
        ? { minutesPerPoint, pointsPerUnit }
        : { thresholdMinutes, bonusPoints };
    if (localMode) {
      setState((prev) => ({
        ...prev,
        pointRules: [
          {
            id: `pr-${nanoid(10)}`,
            campaignId: ruleCampaignId,
            type: ruleType,
            targetRoomId: ruleRoomId || undefined,
            targetRateLabel: ruleRateLabel.trim() || undefined,
            params,
            status: "active",
            createdAt: new Date().toISOString(),
          },
          ...prev.pointRules,
        ],
      }));
      toast("ポイントルールを追加しました", "success");
      setRuleOpen(false);
      setRuleRoomId("");
      setRuleRateLabel("");
      return;
    }
    setIsProcessing(true);
    const result = await createPointRule({
      campaignId: ruleCampaignId,
      type: ruleType,
      targetRoomId: ruleRoomId || undefined,
      targetRateLabel: ruleRateLabel.trim() || undefined,
      params,
      status: "active",
    });
    setIsProcessing(false);
    if (result.success) {
      toast("ポイントルールを追加しました", "success");
      setRuleOpen(false);
      setRuleRoomId("");
      setRuleRateLabel("");
      await loadData();
    } else {
      toast(result.error || "ルールの追加に失敗しました", "danger");
    }
  }

  const selectedCampaign = campaigns.find((c) => c.id === selectedCampaignId);
  const rulesOfSelected = selectedCampaign?.rules ?? [];

  const pointsPerHour = useMemo(() => {
    if (ruleType !== "continuous") return null;
    if (!Number.isFinite(minutesPerPoint) || !Number.isFinite(pointsPerUnit)) return null;
    if (minutesPerPoint <= 0 || pointsPerUnit <= 0) return null;
    return (60 / minutesPerPoint) * pointsPerUnit;
  }, [ruleType, minutesPerPoint, pointsPerUnit]);

  return (
    <PageContainer>
      <PageHeader
        title="キャンペーン / ポイントルール"
        description="キャンペーン単位で継続付与型・達成報酬型のルールを設計します"
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setRuleOpen(true)} disabled={isLoading || isProcessing}>
              ＋ ルール追加
            </Button>
            <Button onClick={() => setCampaignOpen(true)} disabled={isLoading || isProcessing}>＋ キャンペーン追加</Button>
          </div>
        }
      />

      {localMode && (
        <Card className="mb-6">
          <p className="text-[13px] text-[#9CA3AF]">
            `DATABASE_URL` 未設定のため、この画面はローカルモックデータで動作しています。作成・複製・終了・ルール追加はブラウザ内のモックストアに保存されます。
          </p>
        </Card>
      )}

      <SectionHeader title="キャンペーン一覧" />
      {isLoading ? (
        <p className="text-[13px] text-[#6B7280] py-8 text-center">読み込み中...</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 mb-6">
          {campaigns.length === 0 && (
            <Card>
              <p className="text-[14px] text-[#6B7280]">登録済みのキャンペーンはありません</p>
            </Card>
          )}
          {campaigns.map((c) => {
            const active = c.id === selectedCampaignId;
            const rulesCount = c.rules.length;
            return (
              <Card
                key={c.id}
                className={
                  active
                    ? "!border-[#3B72E8] bg-[#1E2A4A] cursor-pointer"
                    : "cursor-pointer hover:bg-[#22262E]"
                }
              >
                <button
                  onClick={() => {
                    setSelectedCampaignId(c.id);
                    setRuleCampaignId(c.id);
                  }}
                  className="block w-full text-left"
                >
                  <div className="flex items-center justify-between mb-1">
                    <h3 className="text-[16px] font-bold text-[#E5E7EB]">{c.name}</h3>
                    {c.status === "active" && <StatusTag tone="success">実施中</StatusTag>}
                    {c.status === "ended" && <StatusTag tone="neutral">終了</StatusTag>}
                    {c.status === "draft" && <StatusTag tone="warning">下書き</StatusTag>}
                  </div>
                  <p className="text-[13px] text-[#9CA3AF] mb-2">{c.description ?? "-"}</p>
                  <p className="text-[12px] text-[#6B7280]">
                    {formatJstDate(c.startDate)} 〜 {formatJstDate(c.endDate)} / ルール{rulesCount}件
                  </p>
                </button>
                <div className="mt-3 flex justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => openDuplicateModal(c)} disabled={isProcessing}>
                    複製
                  </Button>
                  {c.status === "active" && (
                    <Button size="sm" variant="ghost" onClick={() => setArchiveTarget(c)} disabled={isProcessing}>
                      終了にする
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <SectionHeader
        title={`ポイントルール（${selectedCampaign?.name ?? "-"}）`}
        description="継続付与型 = 時間比例 / 達成報酬型 = 通算時間の閾値でボーナス"
      />
      <DataTable paginated>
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
          {isLoading ? (
            <EmptyRow colSpan={5}>読み込み中...</EmptyRow>
          ) : rulesOfSelected.length === 0 ? (
            <EmptyRow colSpan={5}>ルールがありません</EmptyRow>
          ) : (
            rulesOfSelected.map((r) => {
              const room = rooms.find((rm) => rm.id === r.targetRoomId);
              const params = r.params as any;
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
                    {params && "minutesPerPoint" in params
                      ? `${params.minutesPerPoint}分 / ${params.pointsPerUnit}pt`
                      : params
                      ? `通算${params.thresholdMinutes}分 → ${params.bonusPoints}pt`
                      : "-"}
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
            })
          )}
        </TBody>
      </DataTable>

      <Modal
        open={campaignOpen}
        onClose={() => setCampaignOpen(false)}
        title="キャンペーンを追加"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCampaignOpen(false)} disabled={isProcessing}>
              キャンセル
            </Button>
            <Button onClick={addCampaign} disabled={isProcessing}>追加</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>名称</FieldLabel>
          <Input value={cName} onChange={(e) => setCName(e.target.value)} disabled={isProcessing} />
        </FormRow>
        <FormRow>
          <FieldLabel>説明</FieldLabel>
          <Textarea value={cDesc} onChange={(e) => setCDesc(e.target.value)} disabled={isProcessing} />
        </FormRow>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormRow>
            <FieldLabel required>開始日</FieldLabel>
            <Input type="date" value={cStart} onChange={(e) => setCStart(e.target.value)} disabled={isProcessing} />
          </FormRow>
          <FormRow>
            <FieldLabel required>終了日</FieldLabel>
            <Input type="date" value={cEnd} onChange={(e) => setCEnd(e.target.value)} disabled={isProcessing} />
          </FormRow>
        </div>
      </Modal>

      <Modal
        open={duplicateOpen}
        onClose={() => {
          setDuplicateOpen(false);
          setDuplicateSource(null);
        }}
        title="キャンペーンを複製"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setDuplicateOpen(false);
                setDuplicateSource(null);
              }}
              disabled={isProcessing}
            >
              キャンセル
            </Button>
            <Button onClick={addDuplicatedCampaign} disabled={isProcessing || !duplicateSource}>
              複製して作成
            </Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel>名称</FieldLabel>
          <Input value={duplicateSource?.name ?? ""} disabled />
        </FormRow>
        <FormRow>
          <FieldLabel>説明</FieldLabel>
          <Textarea value={duplicateSource?.description ?? ""} disabled />
        </FormRow>
        <div className="rounded-[6px] border border-[#2A2E36] bg-[#111418] px-4 py-3 mb-3">
          <p className="text-[12px] text-[#9CA3AF]">
            ルール {duplicateSource?.rules.length ?? 0} 件、対象店舗・対象レートを含めて複製します。
          </p>
          <p className="mt-1 text-[12px] text-[#6B7280]">
            複製後は開始日・終了日のみ変更できます。
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormRow>
            <FieldLabel required>開始日</FieldLabel>
            <Input
              type="date"
              value={duplicateStart}
              onChange={(e) => setDuplicateStart(e.target.value)}
              disabled={isProcessing}
            />
          </FormRow>
          <FormRow>
            <FieldLabel required>終了日</FieldLabel>
            <Input
              type="date"
              value={duplicateEnd}
              onChange={(e) => setDuplicateEnd(e.target.value)}
              disabled={isProcessing}
            />
          </FormRow>
        </div>
      </Modal>

      <Modal
        open={ruleOpen}
        onClose={() => setRuleOpen(false)}
        title="ポイントルールを追加"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRuleOpen(false)} disabled={isProcessing}>
              キャンセル
            </Button>
            <Button onClick={addRule} disabled={isProcessing}>追加</Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>キャンペーン</FieldLabel>
          <Select
            value={ruleCampaignId}
            onChange={(e) => setRuleCampaignId(e.target.value)}
            disabled={isProcessing}
          >
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </FormRow>
        <FormRow>
          <FieldLabel required>タイプ</FieldLabel>
          <Select value={ruleType} onChange={(e) => setRuleType(e.target.value as PointRuleType)} disabled={isProcessing}>
            <option value="continuous">継続付与型（時間比例）</option>
            <option value="achievement">達成報酬型（閾値ボーナス）</option>
          </Select>
        </FormRow>
        <FormRow>
          <FieldLabel>対象店舗（任意）</FieldLabel>
          <Select value={ruleRoomId} onChange={(e) => setRuleRoomId(e.target.value)} disabled={isProcessing}>
            <option value="">全店舗</option>
            {rooms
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
            disabled={isProcessing}
          />
        </FormRow>
        {ruleType === "continuous" ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormRow>
              <FieldLabel required>付与間隔（分）</FieldLabel>
              <Input
                type="number"
                min={1}
                value={minutesPerPoint}
                onChange={(e) => setMinutesPerPoint(Number(e.target.value))}
                disabled={isProcessing}
              />
            </FormRow>
            <FormRow>
              <FieldLabel required>単位ポイント</FieldLabel>
              <Input
                type="number"
                min={1}
                value={pointsPerUnit}
                onChange={(e) => setPointsPerUnit(Number(e.target.value))}
                disabled={isProcessing}
              />
            </FormRow>
            {pointsPerHour !== null && (
              <div className="rounded-[6px] border border-[#D1D5DB] bg-[#0F172A] px-3 py-2">
                <p className="text-[11px] text-[#9CA3AF]">計算結果（リアルタイム）</p>
                <p className="mt-1 text-[14px] font-semibold text-[#93B5FF]">
                  1時間あたり {pointsPerHour % 1 === 0 ? pointsPerHour.toFixed(0) : pointsPerHour.toFixed(2)}pt
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormRow>
              <FieldLabel required>通算閾値（分）</FieldLabel>
              <Input
                type="number"
                min={1}
                value={thresholdMinutes}
                onChange={(e) => setThresholdMinutes(Number(e.target.value))}
                disabled={isProcessing}
              />
            </FormRow>
            <FormRow>
              <FieldLabel required>ボーナス（pt）</FieldLabel>
              <Input
                type="number"
                min={1}
                value={bonusPoints}
                onChange={(e) => setBonusPoints(Number(e.target.value))}
                disabled={isProcessing}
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
