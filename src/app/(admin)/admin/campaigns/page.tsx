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
import { LoadErrorBanner } from "@/components/ui/load-error-banner";
import { formatJstDate } from "@/lib/time/format";
import type {
  Campaign,
  PointRule,
  PointRuleType,
  PokerRoom,
  RateOption,
} from "@/lib/mock-store/types";
import {
  getCampaigns,
  createCampaign,
  duplicateCampaign,
  updateCampaign,
  createPointRule,
  deleteCampaign,
} from "@/lib/actions/campaigns";
import { getAdminRateOptions, getRooms } from "@/lib/actions/master";
import { getPointRuleTargetRoomIds } from "@/lib/points/rule-targets";
import { getPointRuleTargetRateLabels } from "@/lib/points/rule-rates";
import {
  normalizeAchievementLoop,
  normalizeAchievementMilestones,
  normalizeContinuousTiers,
  simulateAchievementRule,
  simulateContinuousRule,
} from "@/lib/points/campaign-rule-simulator";

type RuleWithCampaign = PointRule;
type CampaignWithRules = Campaign & { rules: PointRule[] };

type ContinuousCondition = {
  id: string;
  minHours: number;
  intervalMinutes: number;
  points: number;
  specialReward: string;
};

type AchievementCondition = {
  id: string;
  thresholdHours: number;
  points: number;
};

function newContinuousCondition(minHours = 0): ContinuousCondition {
  return {
    id: nanoid(8),
    minHours,
    intervalMinutes: 6,
    points: 1,
    specialReward: "",
  };
}

function newAchievementCondition(thresholdHours = 10): AchievementCondition {
  return {
    id: nanoid(8),
    thresholdHours,
    points: 500,
  };
}

function buildContinuousParams(conditions: ContinuousCondition[]) {
  const tiers = [...conditions]
    .sort((left, right) => left.minHours - right.minHours)
    .map((condition) => ({
      minHours: condition.minHours,
      intervalMinutes: condition.intervalMinutes,
      points: condition.points,
      specialReward: condition.specialReward.trim() || undefined,
    }));
  const firstTier = tiers[0];
  return {
    // 旧画面・既存集計との互換用
    minutesPerPoint: firstTier?.intervalMinutes ?? 6,
    pointsPerUnit: firstTier?.points ?? 1,
    tiers,
  };
}

function buildAchievementParams(
  conditions: AchievementCondition[],
  loopEnabled: boolean,
  loopStartHours: number,
  loopIntervalHours: number,
  loopPoints: number,
) {
  const milestones = [...conditions]
    .sort((left, right) => left.thresholdHours - right.thresholdHours)
    .map((condition) => ({
      thresholdHours: condition.thresholdHours,
      points: condition.points,
    }));
  const firstMilestone = milestones[0];
  return {
    // 旧単一マイルストーンとの互換用
    thresholdMinutes: Math.round((firstMilestone?.thresholdHours ?? 10) * 60),
    bonusPoints: firstMilestone?.points ?? 500,
    milestones,
    loop: {
      enabled: loopEnabled,
      startHours: loopStartHours,
      intervalHours: loopIntervalHours,
      points: loopPoints,
    },
  };
}

function pointRuleSummary(type: PointRuleType, params: unknown): string[] {
  if (type === "continuous") {
    return normalizeContinuousTiers(params).map(
      (tier) =>
        `${tier.minHours}時間〜: ${tier.intervalMinutes}分ごとに${tier.points}pt${
          tier.specialReward ? ` / 特典: ${tier.specialReward}` : ""
        }`,
    );
  }

  const milestones = normalizeAchievementMilestones(params).map(
    (milestone) =>
      `${milestone.thresholdHours}時間到達: ${milestone.points}pt`,
  );
  const loop = normalizeAchievementLoop(params);
  if (loop.enabled) {
    milestones.push(
      `${loop.startHours}時間以降、${loop.intervalHours}時間ごとに${loop.points}pt`,
    );
  }
  return milestones;
}

// DBに繋がらないときのモックフォールバックは開発環境限定。
const ALLOW_LOCAL_MOCK_FALLBACK = process.env.NODE_ENV !== "production";

export default function AdminCampaignsPage() {
  const { state, setState } = useMockStore();
  const isAdmin = state.auth.role === "admin";

  const [campaigns, setCampaigns] = useState<CampaignWithRules[]>([]);
  const [rooms, setRooms] = useState<PokerRoom[]>([]);
  const [rateOptions, setRateOptions] = useState<RateOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [localMode, setLocalMode] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [campaignOpen, setCampaignOpen] = useState(false);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [ruleOpen, setRuleOpen] = useState(false);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>("");
  const [archiveTarget, setArchiveTarget] = useState<Campaign | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Campaign | null>(null);
  const [duplicateSource, setDuplicateSource] = useState<CampaignWithRules | null>(null);

  const [cName, setCName] = useState("");
  const [cDesc, setCDesc] = useState("");
  const [cStart, setCStart] = useState("");
  const [cEnd, setCEnd] = useState("");
  const [duplicateStart, setDuplicateStart] = useState("");
  const [duplicateEnd, setDuplicateEnd] = useState("");

  // edit campaign form state
  const [editCampaignOpen, setEditCampaignOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<CampaignWithRules | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [editStatus, setEditStatus] = useState<Campaign["status"]>("active");

  // rule form state
  const [ruleCampaignId, setRuleCampaignId] = useState<string>("");
  const [ruleType, setRuleType] = useState<PointRuleType>("continuous");
  const [ruleRoomIds, setRuleRoomIds] = useState<string[]>([]);
  const [ruleRateLabels, setRuleRateLabels] = useState<string[]>([]);
  const [continuousConditions, setContinuousConditions] = useState<ContinuousCondition[]>(
    () => [newContinuousCondition()],
  );
  const [achievementConditions, setAchievementConditions] = useState<AchievementCondition[]>(
    () => [newAchievementCondition()],
  );
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [loopStartHours, setLoopStartHours] = useState(10);
  const [loopIntervalHours, setLoopIntervalHours] = useState(5);
  const [loopPoints, setLoopPoints] = useState(100);
  const [testPlayHours, setTestPlayHours] = useState(10);

  function syncFromMockStore() {
    const mockCampaigns: CampaignWithRules[] = state.campaigns.map((campaign) => ({
      ...campaign,
      description: campaign.description ?? undefined,
      rules: state.pointRules.filter((rule) => rule.campaignId === campaign.id),
    }));
    setCampaigns(mockCampaigns);
    setRooms(state.rooms);
    setRateOptions(state.rateOptions.filter((rate) => rate.status === "active"));
    if (mockCampaigns.length > 0) {
      setSelectedCampaignId((prev) => prev || mockCampaigns[0].id);
      setRuleCampaignId((prev) => prev || mockCampaigns[0].id);
    }
  }

  async function loadData() {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [campaignData, roomData, rateData] = await Promise.all([
        getCampaigns(),
        getRooms(),
        getAdminRateOptions(),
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
          targetRoomIds: getPointRuleTargetRoomIds(rule),
          targetRateLabel: rule.targetRateLabel ?? undefined,
          targetRateLabels: getPointRuleTargetRateLabels(rule),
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
      setRateOptions(rateData.map((rate) => ({
        id: rate.id,
        roomId: rate.roomId,
        label: rate.label,
        amountMinor: rate.amountMinor,
        currencyCode: rate.currencyCode,
        sortOrder: rate.sortOrder,
        status: rate.status as RateOption["status"],
      })));
      
      // 最初の一件をデフォルト選択にする
      if (normalizedCampaigns.length > 0) {
        setSelectedCampaignId((prev) => prev || normalizedCampaigns[0].id);
        setRuleCampaignId((prev) => prev || normalizedCampaigns[0].id);
      }
    } catch (error) {
      // 本番でモックモードに落ちると、管理者が作成したキャンペーンが
      // ブラウザ内だけに保存されて黙って消える。本番では必ずエラーを出す。
      if (ALLOW_LOCAL_MOCK_FALLBACK) {
        setLocalMode(true);
        syncFromMockStore();
        toast("DATABASE_URL がないため、ローカルモックデータで表示しています", "info");
      } else {
        setLocalMode(false);
        setLoadError(
          error instanceof Error ? error.message : "キャンペーンの読み込みに失敗しました",
        );
        toast("キャンペーンの読み込みに失敗しました", "danger");
      }
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    if (!isAdmin) return;
    loadData();
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    if (!localMode) return;
    syncFromMockStore();
  }, [isAdmin, localMode, state]);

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

  function openEditCampaignModal(campaign: CampaignWithRules) {
    setEditingCampaign(campaign);
    setEditName(campaign.name);
    setEditDesc(campaign.description ?? "");
    setEditStart(campaign.startDate);
    setEditEnd(campaign.endDate);
    setEditStatus(campaign.status);
    setEditCampaignOpen(true);
  }

  async function handleSaveCampaign() {
    if (!editingCampaign) return;
    if (!editName.trim() || !editStart || !editEnd) {
      toast("名称・開始日・終了日を入力してください", "warning");
      return;
    }
    if (editStart > editEnd) {
      toast("開始日は終了日以前にしてください", "warning");
      return;
    }

    if (localMode) {
      setState((prev) => ({
        ...prev,
        campaigns: prev.campaigns.map((c) =>
          c.id === editingCampaign.id
            ? {
                ...c,
                name: editName.trim(),
                description: editDesc.trim() || undefined,
                startDate: editStart,
                endDate: editEnd,
                status: editStatus,
              }
            : c,
        ),
      }));
      toast("キャンペーンを更新しました", "success");
      setEditCampaignOpen(false);
      setEditingCampaign(null);
      return;
    }

    setIsProcessing(true);
    const result = await updateCampaign(editingCampaign.id, {
      name: editName.trim(),
      description: editDesc.trim() || undefined,
      startDate: editStart,
      endDate: editEnd,
      status: editStatus,
    });
    setIsProcessing(false);

    if (result.success) {
      toast("キャンペーンを更新しました", "success");
      setEditCampaignOpen(false);
      setEditingCampaign(null);
      await loadData();
    } else {
      toast(result.error || "更新に失敗しました", "danger");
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

  function resetRuleDetails() {
    setRuleType("continuous");
    setRuleRoomIds([]);
    setRuleRateLabels([]);
    setContinuousConditions([newContinuousCondition()]);
    setAchievementConditions([newAchievementCondition()]);
    setLoopEnabled(false);
    setLoopStartHours(10);
    setLoopIntervalHours(5);
    setLoopPoints(100);
    setTestPlayHours(10);
  }

  async function addRule() {
    if (!ruleCampaignId) {
      toast("キャンペーンを選択してください", "warning");
      return;
    }
    if (ruleType === "continuous") {
      if (
        continuousConditions.length === 0 ||
        continuousConditions.some(
          (condition) =>
            condition.minHours < 0 ||
            condition.intervalMinutes <= 0 ||
            condition.points <= 0,
        )
      ) {
        toast("継続付与条件の時間・付与間隔・ポイントを確認してください", "warning");
        return;
      }
      if (
        new Set(continuousConditions.map((condition) => condition.minHours)).size !==
        continuousConditions.length
      ) {
        toast("同じ開始時間の条件は複数登録できません", "warning");
        return;
      }
    } else {
      if (
        achievementConditions.length === 0 ||
        achievementConditions.some(
          (condition) => condition.thresholdHours <= 0 || condition.points <= 0,
        )
      ) {
        toast("マイルストーンの到達時間とポイントを確認してください", "warning");
        return;
      }
      if (
        new Set(achievementConditions.map((condition) => condition.thresholdHours)).size !==
        achievementConditions.length
      ) {
        toast("同じ到達時間のマイルストーンは複数登録できません", "warning");
        return;
      }
      if (
        loopEnabled &&
        (loopStartHours < 0 || loopIntervalHours <= 0 || loopPoints <= 0)
      ) {
        toast("ループ開始時間・間隔・ポイントを確認してください", "warning");
        return;
      }
    }

    const params = ruleType === "continuous"
      ? buildContinuousParams(continuousConditions)
      : buildAchievementParams(
          achievementConditions,
          loopEnabled,
          loopStartHours,
          loopIntervalHours,
          loopPoints,
        );
    const paramsWithRooms =
      ruleRoomIds.length > 0
        ? { ...params, targetRoomIds: ruleRoomIds }
        : params;
    if (localMode) {
      setState((prev) => ({
        ...prev,
        pointRules: [
          {
            id: `pr-${nanoid(10)}`,
            campaignId: ruleCampaignId,
            type: ruleType,
            targetRoomId: ruleRoomIds[0] || undefined,
            targetRoomIds: ruleRoomIds.length > 0 ? ruleRoomIds : undefined,
            targetRateLabel: ruleRateLabels[0] || undefined,
            targetRateLabels: ruleRateLabels.length > 0 ? ruleRateLabels : undefined,
            params: paramsWithRooms,
            status: "active",
            createdAt: new Date().toISOString(),
          },
          ...prev.pointRules,
        ],
      }));
      toast("ポイントルールを追加しました", "success");
      setRuleOpen(false);
      resetRuleDetails();
      return;
    }
    setIsProcessing(true);
    const result = await createPointRule({
      campaignId: ruleCampaignId,
      type: ruleType,
      targetRoomIds: ruleRoomIds,
      targetRateLabels: ruleRateLabels,
      params,
      status: "active",
    });
    setIsProcessing(false);
    if (result.success) {
      toast("ポイントルールを追加しました", "success");
      setRuleOpen(false);
      resetRuleDetails();
      await loadData();
    } else {
      toast(result.error || "ルールの追加に失敗しました", "danger");
    }
  }

  const selectedCampaign = campaigns.find((c) => c.id === selectedCampaignId);
  const rulesOfSelected = selectedCampaign?.rules ?? [];
  const activeRooms = rooms.filter((room) => room.status === "active");
  const availableRuleRates = useMemo(() => {
    const targetRoomIds = new Set(
      ruleRoomIds.length > 0
        ? ruleRoomIds
        : activeRooms.map((room) => room.id),
    );
    const roomNames = new Map(activeRooms.map((room) => [room.id, room.name]));
    const groupedRates = new Map<
      string,
      {
        label: string;
        roomNames: Set<string>;
        details: Set<string>;
        sortOrder: number;
      }
    >();

    for (const rate of rateOptions) {
      if (rate.status !== "active" || !targetRoomIds.has(rate.roomId)) continue;
      const label = rate.label.trim();
      if (!label) continue;
      const current = groupedRates.get(label) ?? {
        label,
        roomNames: new Set<string>(),
        details: new Set<string>(),
        sortOrder: rate.sortOrder,
      };
      current.roomNames.add(roomNames.get(rate.roomId) ?? rate.roomId);
      current.details.add(
        `${rate.amountMinor.toLocaleString()} ${rate.currencyCode}`,
      );
      current.sortOrder = Math.min(current.sortOrder, rate.sortOrder);
      groupedRates.set(label, current);
    }

    return Array.from(groupedRates.values())
      .sort(
        (left, right) =>
          left.sortOrder - right.sortOrder ||
          left.label.localeCompare(right.label, "ja"),
      )
      .map((rate) => ({
        label: rate.label,
        roomNames: Array.from(rate.roomNames).sort((left, right) =>
          left.localeCompare(right, "ja"),
        ),
        details: Array.from(rate.details).sort(),
      }));
  }, [activeRooms, rateOptions, ruleRoomIds]);

  useEffect(() => {
    if (!isAdmin) return;
    const availableLabels = new Set(availableRuleRates.map((rate) => rate.label));
    setRuleRateLabels((current) => {
      const next = current.filter((label) => availableLabels.has(label));
      return next.length === current.length ? current : next;
    });
  }, [availableRuleRates, isAdmin]);

  function toggleRuleRoom(roomId: string) {
    setRuleRoomIds((current) =>
      current.includes(roomId)
        ? current.filter((id) => id !== roomId)
        : [...current, roomId],
    );
  }

  function toggleRuleRate(rateLabel: string) {
    setRuleRateLabels((current) =>
      current.includes(rateLabel)
        ? current.filter((label) => label !== rateLabel)
        : [...current, rateLabel],
    );
  }

  const simulatorParams = useMemo(
    () =>
      ruleType === "continuous"
        ? buildContinuousParams(continuousConditions)
        : buildAchievementParams(
            achievementConditions,
            loopEnabled,
            loopStartHours,
            loopIntervalHours,
            loopPoints,
          ),
    [
      ruleType,
      continuousConditions,
      achievementConditions,
      loopEnabled,
      loopStartHours,
      loopIntervalHours,
      loopPoints,
    ],
  );
  const simulation = useMemo(
    () =>
      ruleType === "continuous"
        ? simulateContinuousRule(testPlayHours * 60, simulatorParams)
        : simulateAchievementRule(testPlayHours * 60, simulatorParams),
    [ruleType, simulatorParams, testPlayHours],
  );

  if (!isAdmin) return null;

  return (
    <PageContainer>
      <PageHeader
        title="キャンペーン / ポイントルール"
        description="キャンペーン単位で継続付与型・達成報酬型のルールを設計します"
        actions={
          <div className="flex gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                resetRuleDetails();
                setRuleOpen(true);
              }}
              disabled={isLoading || isProcessing}
            >
              ＋ ルール追加
            </Button>
            <Button onClick={() => setCampaignOpen(true)} disabled={isLoading || isProcessing}>＋ キャンペーン追加</Button>
          </div>
        }
      />

      <div
        role="note"
        className="mb-4 rounded-[3px] border border-[#F59E0B] bg-[#2A2415] px-4 py-3"
      >
        <p className="text-[13px] font-bold text-[#FDE68A]">
          ここで作成したルールは、ポイント付与には使われません。
        </p>
        <p className="mt-1 text-[12px] text-[#D1D5DB]">
          稼働ポイントの付与は「プロモーション」に紐づいたキャンペーンのルールだけを参照します。
          付与に反映したい場合はプロモーション側で設定してください。
        </p>
      </div>


      {loadError && (
        <LoadErrorBanner message={loadError} onRetry={loadData} disabled={isLoading} />
      )}

      {localMode && (
        <Card className="mb-6">
          <p className="text-[13px] text-[color:var(--ink-3)]">
            `DATABASE_URL` 未設定のため、この画面はローカルモックデータで動作しています。作成・複製・終了・ルール追加はブラウザ内のモックストアに保存されます。
          </p>
        </Card>
      )}

      <SectionHeader title="キャンペーン一覧" />
      {isLoading ? (
        <p className="text-[13px] text-[color:var(--ink-4)] py-8 text-center">読み込み中...</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 mb-6">
          {campaigns.length === 0 && (
            <Card>
              <p className="text-[14px] text-[color:var(--ink-4)]">登録済みのキャンペーンはありません</p>
            </Card>
          )}
          {campaigns.map((c) => {
            const active = c.id === selectedCampaignId;
            const rulesCount = c.rules.length;
            return (
              // 高さを揃えて操作行を下端に寄せる。EN はタイトルが2行になるカードが
              // あり、そのままだと隣のカードと操作ボタンが最大30pxずれる。
              <Card
                key={c.id}
                className={
                  active
                    ? "flex h-full cursor-pointer flex-col !border-[#3B72E8] bg-[color:var(--tone-info-bg)]"
                    : "flex h-full cursor-pointer flex-col hover:bg-[color:var(--surface-4)]"
                }
              >
                <button
                  data-allow-wrap="true"
                  onClick={() => {
                    setSelectedCampaignId(c.id);
                    setRuleCampaignId(c.id);
                  }}
                  className="block w-full whitespace-normal text-left"
                >
                  <div className="mb-1 flex items-start justify-between gap-3">
                    <h3 className="min-w-0 break-words text-[16px] font-bold leading-6 text-[color:var(--ink-1)]">{c.name}</h3>
                    {c.status === "active" && <StatusTag tone="success">実施中</StatusTag>}
                    {c.status === "ended" && <StatusTag tone="neutral">終了</StatusTag>}
                    {c.status === "draft" && <StatusTag tone="warning">下書き</StatusTag>}
                  </div>
                  <p className="mb-2 break-words text-[13px] text-[color:var(--ink-3)]">{c.description ?? "-"}</p>
                  <p className="break-words text-[12px] text-[color:var(--ink-4)]">
                    {formatJstDate(c.startDate)} 〜 {formatJstDate(c.endDate)} / ルール{rulesCount}件
                  </p>
                </button>
                <div className="mt-auto flex flex-wrap items-center justify-end gap-1.5 border-t border-[color:rgba(var(--overlay-rgb),0.05)] pt-3">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="!h-7.5 !px-2.5 text-[11px]"
                    onClick={() => openEditCampaignModal(c)}
                    disabled={isProcessing}
                  >
                    編集
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="!h-7.5 !px-2.5 text-[11px]"
                    onClick={() => openDuplicateModal(c)}
                    disabled={isProcessing}
                  >
                    複製
                  </Button>
                  {c.status === "active" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="!h-7.5 !px-2.5 text-[11px] text-[color:var(--ink-3)] hover:text-[color:var(--ink)]"
                      onClick={() => setArchiveTarget(c)}
                      disabled={isProcessing}
                    >
                      終了にする
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="!h-7.5 !px-2.5 text-[11px] text-red-400 hover:text-red-300"
                    onClick={() => setDeleteTarget(c)}
                    disabled={isProcessing}
                  >
                    削除
                  </Button>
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
              const targetRoomIds = getPointRuleTargetRoomIds(r);
              const targetRooms = targetRoomIds
                .map((roomId) => rooms.find((room) => room.id === roomId))
                .filter((room): room is PokerRoom => Boolean(room));
              const summaries = pointRuleSummary(r.type, r.params);
              return (
                <TR key={r.id}>
                  <TD>
                    {r.type === "continuous" ? (
                      <StatusTag tone="info">継続付与型</StatusTag>
                    ) : (
                      <StatusTag tone="success">達成報酬型</StatusTag>
                    )}
                  </TD>
                  <TD>
                    {targetRoomIds.length === 0 ? (
                      "全店舗"
                    ) : (
                      <div className="space-y-1">
                        {targetRooms.map((room) => (
                          <div key={room.id}>{room.name}</div>
                        ))}
                        {targetRooms.length < targetRoomIds.length && (
                          <div className="text-[11px] text-[color:var(--ink-4)]">
                            アーカイブ済み店舗を含む
                          </div>
                        )}
                      </div>
                    )}
                  </TD>
                  <TD>
                    {getPointRuleTargetRateLabels(r).length > 0
                      ? getPointRuleTargetRateLabels(r).join("、")
                      : "全レート"}
                  </TD>
                  <TD className="text-[12px]">
                    <div className="space-y-1">
                      {summaries.length > 0
                        ? summaries.map((summary) => (
                            <div key={summary}>{summary}</div>
                          ))
                        : "-"}
                    </div>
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
        open={editCampaignOpen}
        onClose={() => {
          setEditCampaignOpen(false);
          setEditingCampaign(null);
        }}
        title="キャンペーンを編集"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setEditCampaignOpen(false);
                setEditingCampaign(null);
              }}
              disabled={isProcessing}
            >
              キャンセル
            </Button>
            <Button onClick={handleSaveCampaign} disabled={isProcessing || !editingCampaign}>
              保存
            </Button>
          </>
        }
      >
        <FormRow>
          <FieldLabel required>名称</FieldLabel>
          <Input value={editName} onChange={(e) => setEditName(e.target.value)} disabled={isProcessing} />
        </FormRow>
        <FormRow>
          <FieldLabel>説明</FieldLabel>
          <Textarea value={editDesc} onChange={(e) => setEditDesc(e.target.value)} disabled={isProcessing} />
        </FormRow>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 mb-3">
          <FormRow>
            <FieldLabel required>開始日</FieldLabel>
            <Input type="date" value={editStart} onChange={(e) => setEditStart(e.target.value)} disabled={isProcessing} />
          </FormRow>
          <FormRow>
            <FieldLabel required>終了日</FieldLabel>
            <Input type="date" value={editEnd} onChange={(e) => setEditEnd(e.target.value)} disabled={isProcessing} />
          </FormRow>
        </div>
        <FormRow>
          <FieldLabel required>ステータス</FieldLabel>
          <Select value={editStatus} onChange={(e) => setEditStatus(e.target.value as Campaign["status"])} disabled={isProcessing}>
            <option value="active">実施中 (active)</option>
            <option value="draft">下書き (draft)</option>
            <option value="ended">終了 (ended)</option>
          </Select>
        </FormRow>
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
        <div className="rounded-[6px] border border-[color:var(--line)] bg-[color:var(--surface-1)] px-4 py-3 mb-3">
          <p className="text-[12px] text-[color:var(--ink-3)]">
            ルール {duplicateSource?.rules.length ?? 0} 件、対象店舗・対象レートを含めて複製します。
          </p>
          <p className="mt-1 text-[12px] text-[color:var(--ink-4)]">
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
        maxWidth="max-w-5xl"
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
          <div className="overflow-hidden rounded-[3px] border border-[color:var(--surface-5)]">
            <label className="flex cursor-pointer items-center gap-3 border-b border-[color:var(--line)] bg-[color:var(--surface-4)] px-3 py-3">
              <input
                type="checkbox"
                checked={ruleRoomIds.length === 0}
                onChange={() => setRuleRoomIds([])}
                disabled={isProcessing}
                className="h-4 w-4 accent-[color:var(--accent)]"
              />
              <span className="font-bold text-[color:var(--ink-1)]">全店舗</span>
            </label>
            <div className="max-h-52 overflow-y-auto p-2">
              {activeRooms.map((room) => (
                <label
                  key={room.id}
                  className="flex cursor-pointer items-center gap-3 rounded-[2px] px-2 py-2.5 hover:bg-[color:var(--surface-4)]"
                >
                  <input
                    type="checkbox"
                    checked={ruleRoomIds.includes(room.id)}
                    onChange={() => toggleRuleRoom(room.id)}
                    disabled={isProcessing}
                    className="h-4 w-4 accent-[color:var(--accent)]"
                  />
                  <span className="text-[13px] text-[color:var(--ink-1)]">{room.name}</span>
                </label>
              ))}
            </div>
          </div>
          <p className="mt-1 text-[11px] text-[color:var(--ink-4)]">
            {ruleRoomIds.length === 0
              ? "すべての店舗が対象です"
              : `${ruleRoomIds.length}店舗を選択中`}
          </p>
        </FormRow>
        <FormRow>
          <FieldLabel>対象レート（任意）</FieldLabel>
          <div
            role="group"
            aria-label="対象レート（任意）"
            className="overflow-hidden rounded-[3px] border border-[color:var(--surface-5)]"
          >
            <label className="flex cursor-pointer items-center gap-3 border-b border-[color:var(--line)] bg-[color:var(--surface-4)] px-3 py-3">
              <input
                type="checkbox"
                checked={ruleRateLabels.length === 0}
                onChange={() => setRuleRateLabels([])}
                disabled={isProcessing}
                className="h-4 w-4 accent-[color:var(--accent)]"
              />
              <span className="font-bold text-[color:var(--ink-1)]">全レート</span>
            </label>
            <div className="max-h-52 overflow-y-auto p-2">
              {availableRuleRates.map((rate) => (
                <label
                  key={rate.label}
                  className="flex cursor-pointer items-start gap-3 rounded-[2px] px-2 py-2.5 hover:bg-[color:var(--surface-4)]"
                >
                  <input
                    type="checkbox"
                    checked={ruleRateLabels.includes(rate.label)}
                    onChange={() => toggleRuleRate(rate.label)}
                    disabled={isProcessing}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[color:var(--accent)]"
                  />
                  <span className="min-w-0">
                    <span className="block font-bold text-[color:var(--ink-1)]">
                      {rate.label}（{rate.details.join("・")}）
                    </span>
                    <span className="mt-0.5 block break-words text-[11px] text-[color:var(--ink-4)]">
                      {rate.roomNames.join("、")}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <p className="mt-1 text-[11px] leading-5 text-[color:var(--ink-4)]">
            {availableRuleRates.length > 0
              ? ruleRateLabels.length > 0
                ? `${ruleRateLabels.length}レートを選択中`
                : ruleRoomIds.length > 0
                  ? "選択した店舗の全レートが対象です"
                  : "全店舗の全レートが対象です"
              : "対象店舗に有効なレートがありません。テーブル・レートマスタで追加してください"}
          </p>
        </FormRow>
        {ruleType === "continuous" ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-bold text-[color:var(--ink-1)]">段階付与条件</h4>
                <p className="text-[11px] text-[color:var(--ink-4)]">
                  プレイ時間の段階ごとに付与レートと特別報酬を設定します
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isProcessing}
                onClick={() => {
                  const lastHours = Math.max(
                    0,
                    ...continuousConditions.map((condition) => condition.minHours),
                  );
                  setContinuousConditions((current) => [
                    ...current,
                    newContinuousCondition(lastHours + 5),
                  ]);
                }}
              >
                ＋ 条件を追加
              </Button>
            </div>

            {continuousConditions.map((condition, index) => (
              <div
                key={condition.id}
                className="rounded-[4px] border border-[color:var(--surface-5)] bg-[color:var(--surface-1)] p-3"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[color:var(--info-ink)]">
                    条件 {index + 1}
                  </span>
                  <button
                    type="button"
                    aria-label={`条件${index + 1}を削除`}
                    title="この条件を削除"
                    disabled={isProcessing || continuousConditions.length === 1}
                    onClick={() =>
                      setContinuousConditions((current) =>
                        current.filter((item) => item.id !== condition.id),
                      )
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-[2px] text-lg font-bold text-[color:var(--danger-ink)] hover:bg-[color:color-mix(in_srgb,var(--tone-danger-bg)_20%,transparent)] disabled:cursor-not-allowed disabled:opacity-25"
                  >
                    ×
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <FormRow>
                    <FieldLabel required>時間以上プレイ</FieldLabel>
                    <Input
                      type="number"
                      min={0}
                      step={0.5}
                      value={condition.minHours}
                      disabled={isProcessing}
                      onChange={(event) =>
                        setContinuousConditions((current) =>
                          current.map((item) =>
                            item.id === condition.id
                              ? { ...item, minHours: Number(event.target.value) }
                              : item,
                          ),
                        )
                      }
                    />
                  </FormRow>
                  <FormRow>
                    <FieldLabel required>分ごとに</FieldLabel>
                    <Input
                      type="number"
                      min={1}
                      value={condition.intervalMinutes}
                      disabled={isProcessing}
                      onChange={(event) =>
                        setContinuousConditions((current) =>
                          current.map((item) =>
                            item.id === condition.id
                              ? { ...item, intervalMinutes: Number(event.target.value) }
                              : item,
                          ),
                        )
                      }
                    />
                  </FormRow>
                  <FormRow>
                    <FieldLabel required>pt付与</FieldLabel>
                    <Input
                      type="number"
                      min={1}
                      value={condition.points}
                      disabled={isProcessing}
                      onChange={(event) =>
                        setContinuousConditions((current) =>
                          current.map((item) =>
                            item.id === condition.id
                              ? { ...item, points: Number(event.target.value) }
                              : item,
                          ),
                        )
                      }
                    />
                  </FormRow>
                  <FormRow>
                    <FieldLabel>特別報酬（任意）</FieldLabel>
                    <Input
                      value={condition.specialReward}
                      placeholder="例: コンドミニアム宿泊"
                      disabled={isProcessing}
                      onChange={(event) =>
                        setContinuousConditions((current) =>
                          current.map((item) =>
                            item.id === condition.id
                              ? { ...item, specialReward: event.target.value }
                              : item,
                          ),
                        )
                      }
                    />
                  </FormRow>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-bold text-[color:var(--ink-1)]">マイルストーン設定</h4>
                <p className="text-[11px] text-[color:var(--ink-4)]">
                  到達時に1回だけ付与するポイントを設定します
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isProcessing}
                onClick={() => {
                  const lastHours = Math.max(
                    0,
                    ...achievementConditions.map(
                      (condition) => condition.thresholdHours,
                    ),
                  );
                  setAchievementConditions((current) => [
                    ...current,
                    newAchievementCondition(lastHours + 5),
                  ]);
                }}
              >
                ＋ 条件を追加
              </Button>
            </div>

            {achievementConditions.map((condition, index) => (
              <div
                key={condition.id}
                className="rounded-[4px] border border-[color:var(--surface-5)] bg-[color:var(--surface-1)] p-3"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[color:var(--success-ink)]">
                    マイルストーン {index + 1}
                  </span>
                  <button
                    type="button"
                    aria-label={`マイルストーン${index + 1}を削除`}
                    title="このマイルストーンを削除"
                    disabled={isProcessing || achievementConditions.length === 1}
                    onClick={() =>
                      setAchievementConditions((current) =>
                        current.filter((item) => item.id !== condition.id),
                      )
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-[2px] text-lg font-bold text-[color:var(--danger-ink)] hover:bg-[color:color-mix(in_srgb,var(--tone-danger-bg)_20%,transparent)] disabled:cursor-not-allowed disabled:opacity-25"
                  >
                    ×
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormRow>
                    <FieldLabel required>時間到達で</FieldLabel>
                    <Input
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={condition.thresholdHours}
                      disabled={isProcessing}
                      onChange={(event) =>
                        setAchievementConditions((current) =>
                          current.map((item) =>
                            item.id === condition.id
                              ? { ...item, thresholdHours: Number(event.target.value) }
                              : item,
                          ),
                        )
                      }
                    />
                  </FormRow>
                  <FormRow>
                    <FieldLabel required>pt付与</FieldLabel>
                    <Input
                      type="number"
                      min={1}
                      value={condition.points}
                      disabled={isProcessing}
                      onChange={(event) =>
                        setAchievementConditions((current) =>
                          current.map((item) =>
                            item.id === condition.id
                              ? { ...item, points: Number(event.target.value) }
                              : item,
                          ),
                        )
                      }
                    />
                  </FormRow>
                </div>
              </div>
            ))}

            <div className="rounded-[4px] border border-[color:var(--surface-5)] bg-[color:var(--admin-text)] p-4">
              <label className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={loopEnabled}
                  disabled={isProcessing}
                  onChange={(event) => setLoopEnabled(event.target.checked)}
                  className="h-4 w-4 accent-[color:var(--accent)]"
                />
                <span className="font-bold text-[color:var(--ink-1)]">
                  上記以降の継続ループルールを設定する
                </span>
              </label>
              {loopEnabled && (
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <FormRow>
                    <FieldLabel required>時間以降は</FieldLabel>
                    <Input
                      type="number"
                      min={0}
                      step={0.5}
                      value={loopStartHours}
                      disabled={isProcessing}
                      onChange={(event) => setLoopStartHours(Number(event.target.value))}
                    />
                  </FormRow>
                  <FormRow>
                    <FieldLabel required>時間ごとに</FieldLabel>
                    <Input
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={loopIntervalHours}
                      disabled={isProcessing}
                      onChange={(event) => setLoopIntervalHours(Number(event.target.value))}
                    />
                  </FormRow>
                  <FormRow>
                    <FieldLabel required>ptを加算</FieldLabel>
                    <Input
                      type="number"
                      min={1}
                      value={loopPoints}
                      disabled={isProcessing}
                      onChange={(event) => setLoopPoints(Number(event.target.value))}
                    />
                  </FormRow>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="mt-5 rounded-[6px] border border-[#285AC8] bg-[#0F172A] p-4">
          <div className="grid gap-4 md:grid-cols-[220px_1fr]">
            <FormRow>
              <FieldLabel required>テストプレイ時間（時間）</FieldLabel>
              <Input
                type="number"
                min={0}
                step={0.5}
                value={testPlayHours}
                onChange={(event) => setTestPlayHours(Number(event.target.value))}
              />
            </FormRow>
            <div>
              <div className="text-[11px] font-bold text-[#93B5FF]">
                シミュレーション結果（リアルタイム）
              </div>
              <div className="mt-1 text-[20px] font-bold tabular-nums text-[#E5E7EB]">
                付与される合計ポイント: {simulation.totalPoints.toLocaleString()} pt
              </div>
              <div className="mt-2 space-y-1 text-[12px] text-[#9CA3AF]">
                {simulation.breakdown.length > 0 ? (
                  simulation.breakdown.map((item) => <div key={item}>・{item}</div>)
                ) : (
                  <div>・このプレイ時間で到達するポイント条件はありません</div>
                )}
                {simulation.specialRewards.map((reward) => (
                  <div key={reward} className="font-bold text-[#FDE68A]">
                    ・特別報酬: {reward}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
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
      <ConfirmModal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const result = await deleteCampaign(deleteTarget.id);
          if (result.success) {
            toast("キャンペーンを削除しました", "info");
            setDeleteTarget(null);
            await loadData();
          } else {
            toast(result.error || "削除に失敗しました", "danger");
          }
        }}
        title="キャンペーンを完全に削除しますか？"
        description={`「${deleteTarget?.name ?? ""}」とそのルールを完全に削除します。この操作は取り消せません。`}
        confirmLabel="完全に削除"
        confirmVariant="danger"
      />
    </PageContainer>
  );
}
