"use client";

import { useEffect, useMemo, useState, useCallback } from "react";
import { useMockStore } from "@/lib/mock-store/provider";
import { PageContainer, PageHeader, SectionHeader } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusTag } from "@/components/ui/status-tag";
import { Modal } from "@/components/ui/modal";
import { FieldLabel, FormRow, Input, Select } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { DataTable, EmptyRow, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { getRooms } from "@/lib/actions/master";
import {
  getCampaigns,
  createPointRule,
  updatePointRule,
  deletePointRule,
} from "@/lib/actions/campaigns";
import {
  isAllRoomsPointRule,
  pointRuleAppliesToRoom,
} from "@/lib/points/rule-targets";
import type { PokerRoom, PointRule, Campaign } from "@/generated/prisma/client";
import { PINK, INK, BORDER } from "@/lib/theme";

type CampaignWithRules = Campaign & { rules: PointRule[] };

type RoomPointSetting = {
  room: PokerRoom;
  rule: PointRule | null;
  minutesPerPoint: number;
  pointsPerUnit: number;
  effectivePointsPerHour: number;
};

export default function RoomPointSettingsPage() {
  const { state } = useMockStore();
  const isAdmin = state.auth.role === "admin";

  const [rooms, setRooms] = useState<PokerRoom[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignWithRules[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);

  // Edit modal
  const [editOpen, setEditOpen] = useState(false);
  const [editRoom, setEditRoom] = useState<PokerRoom | null>(null);
  const [editMinutesPerPoint, setEditMinutesPerPoint] = useState(6);
  const [editPointsPerUnit, setEditPointsPerUnit] = useState(1);
  const [editRuleId, setEditRuleId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [roomData, campaignData] = await Promise.all([
        getRooms(),
        getCampaigns(),
      ]);
      setRooms(roomData);
      setCampaigns(campaignData);
    } catch {
      toast("データの読み込みに失敗しました", "danger");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    loadData();
  }, [isAdmin, loadData]);

  // 有効なキャンペーン
  const activeCampaign = useMemo(() => {
    return campaigns.find((c) => c.status === "active") ?? null;
  }, [campaigns]);

  // 全ルール（有効なキャンペーンのcontinuousタイプのみ）
  const allContinuousRules = useMemo(() => {
    if (!activeCampaign) return [];
    return activeCampaign.rules.filter(
      (r) => r.type === "continuous" && r.status === "active",
    );
  }, [activeCampaign]);

  // 店舗別設定のサマリ
  const roomSettings: RoomPointSetting[] = useMemo(() => {
    const activeRooms = rooms.filter((r) => r.status === "active");

    // 全店舗向けのデフォルトルール
    const defaultRule =
      allContinuousRules.find((rule) => isAllRoomsPointRule(rule)) ?? null;
    const defaultParams = defaultRule
      ? (defaultRule.params as { minutesPerPoint?: number; pointsPerUnit?: number })
      : null;

    return activeRooms.map((room) => {
      // 店舗固有ルールを検索
      const specificRule = allContinuousRules.find(
        (rule) =>
          !isAllRoomsPointRule(rule) &&
          pointRuleAppliesToRoom(rule, room.id),
      );
      const rule = specificRule ?? defaultRule;
      const params = rule
        ? (rule.params as { minutesPerPoint?: number; pointsPerUnit?: number })
        : null;

      const minutesPerPoint = params?.minutesPerPoint ?? 6;
      const pointsPerUnit = params?.pointsPerUnit ?? 1;
      const effectivePointsPerHour =
        minutesPerPoint > 0 ? Math.floor((60 / minutesPerPoint) * pointsPerUnit) : 0;

      return {
        room,
        rule: specificRule ?? null,
        minutesPerPoint,
        pointsPerUnit,
        effectivePointsPerHour,
      };
    });
  }, [rooms, allContinuousRules]);

  function openEdit(setting: RoomPointSetting) {
    setEditRoom(setting.room);
    setEditMinutesPerPoint(setting.minutesPerPoint);
    setEditPointsPerUnit(setting.pointsPerUnit);
    setEditRuleId(setting.rule?.id ?? null);
    setEditOpen(true);
  }

  async function handleSave() {
    if (!editRoom || !activeCampaign) return;
    setIsProcessing(true);
    try {
      const params = {
        minutesPerPoint: editMinutesPerPoint,
        pointsPerUnit: editPointsPerUnit,
      };

      if (editRuleId) {
        // 既存ルールの更新
        const result = await updatePointRule(editRuleId, { params });
        if (!result.success) {
          toast(result.error || "更新に失敗しました", "danger");
          return;
        }
        toast(`${editRoom.name} のポイント設定を更新しました`, "success");
      } else {
        // 新規ルールの作成
        const result = await createPointRule({
          campaignId: activeCampaign.id,
          type: "continuous",
          targetRoomId: editRoom.id,
          params,
          status: "active",
        });
        if (!result.success) {
          toast(result.error || "作成に失敗しました", "danger");
          return;
        }
        toast(`${editRoom.name} のポイント設定を作成しました`, "success");
      }
      setEditOpen(false);
      await loadData();
    } catch {
      toast("保存に失敗しました", "warning");
    } finally {
      setIsProcessing(false);
    }
  }

  async function handleDelete() {
    if (!editRuleId || !editRoom) return;
    setIsProcessing(true);
    try {
      const result = await deletePointRule(editRuleId);
      if (!result.success) {
        toast(result.error || "削除に失敗しました", "danger");
        return;
      }
      toast(`${editRoom.name} の個別設定を削除しました（全店舗デフォルトに戻ります）`, "info");
      setEditOpen(false);
      await loadData();
    } catch {
      toast("削除に失敗しました", "warning");
    } finally {
      setIsProcessing(false);
    }
  }

  const hourlyPreview =
    editMinutesPerPoint > 0
      ? Math.floor((60 / editMinutesPerPoint) * editPointsPerUnit)
      : 0;

  if (!isAdmin) return null;

  return (
    <PageContainer>
      <PageHeader
        title="店舗別ポイント設定"
        description="各店舗の「時間あたり付与ポイント」を設定・管理します"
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


      {!activeCampaign && !isLoading && (
        <Card className="mb-6">
          <div className="flex items-center gap-3">
            <span className="text-[20px]">⚠️</span>
            <div>
              <p className="text-[14px] font-bold text-[color:var(--tone-warning-ink)]">有効なキャンペーンがありません</p>
              <p className="text-[12px] text-[color:var(--ink-3)] mt-0.5">
                ポイント設定を行うには、先に「キャンペーン/ルール」画面で有効なキャンペーンを作成してください。
              </p>
            </div>
          </div>
        </Card>
      )}

      {activeCampaign && (
        <Card className="!p-4 mb-6">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-[10px] font-black tracking-[0.18em]" style={{ color: PINK }}>ACTIVE CAMPAIGN</p>
                <StatusTag tone="success">実施中</StatusTag>
              </div>
              <p className="text-[16px] font-bold text-[color:var(--ink-1)] mt-1">{activeCampaign.name}</p>
              <p className="text-[12px] text-[color:var(--ink-4)] mt-0.5">
                {activeCampaign.startDate} 〜 {activeCampaign.endDate}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-[color:var(--ink-3)]">継続付与ルール数</p>
              <p className="text-[24px] font-black text-[color:var(--ink-1)]">{allContinuousRules.length}</p>
            </div>
          </div>
        </Card>
      )}

      <SectionHeader title="店舗一覧" description="店舗ごとのポイント付与レートを確認・編集できます" />
      <DataTable paginated stickyActions>
        <THead>
          <TR>
            <TH>店舗名</TH>
            <TH className="text-right">付与間隔（分）</TH>
            <TH className="text-right">単位ポイント</TH>
            <TH className="text-right">1時間あたり</TH>
            <TH>設定</TH>
            <TH className="text-right">操作</TH>
          </TR>
        </THead>
        <TBody>
          {isLoading ? (
            <EmptyRow colSpan={6}>読み込み中...</EmptyRow>
          ) : roomSettings.length === 0 ? (
            <EmptyRow colSpan={6}>アクティブな店舗がありません</EmptyRow>
          ) : (
            roomSettings.map((s) => (
              <TR key={s.room.id}>
                <TD className="font-bold text-[color:var(--ink-1)]">{s.room.name}</TD>
                <TD className="text-right tabular-nums">{s.minutesPerPoint}分</TD>
                <TD className="text-right tabular-nums">{s.pointsPerUnit}pt</TD>
                <TD className="text-right tabular-nums font-bold text-[color:var(--info-ink)]">
                  {s.effectivePointsPerHour}pt/h
                </TD>
                <TD>
                  {s.rule ? (
                    <StatusTag tone="info">個別設定</StatusTag>
                  ) : (
                    <StatusTag tone="neutral">デフォルト</StatusTag>
                  )}
                </TD>
                <TD className="text-right">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="whitespace-nowrap"
                    onClick={() => openEdit(s)}
                    disabled={!activeCampaign || isProcessing}
                  >
                    編集
                  </Button>
                </TD>
              </TR>
            ))
          )}
        </TBody>
      </DataTable>

      {/* Edit Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={`ポイント設定 — ${editRoom?.name ?? ""}`}
        footer={
          <div className="flex items-center justify-between w-full">
            <div>
              {editRuleId && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleDelete}
                  disabled={isProcessing}
                  className="!text-[color:var(--danger-ink)]"
                >
                  個別設定を削除
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setEditOpen(false)} disabled={isProcessing}>
                キャンセル
              </Button>
              <Button onClick={handleSave} disabled={isProcessing}>
                {isProcessing ? "保存中..." : "保存"}
              </Button>
            </div>
          </div>
        }
      >
        <FormRow>
          <FieldLabel required>付与間隔（分）</FieldLabel>
          <Input
            type="number"
            min={1}
            max={120}
            value={editMinutesPerPoint}
            onChange={(e) => setEditMinutesPerPoint(Number(e.target.value))}
            disabled={isProcessing}
          />
          <p className="text-[11px] text-[color:var(--ink-3)] mt-1">
            プレイ時間が何分に達するごとにポイントを付与するか
          </p>
        </FormRow>
        <FormRow>
          <FieldLabel required>単位ポイント</FieldLabel>
          <Input
            type="number"
            min={1}
            max={10000}
            value={editPointsPerUnit}
            onChange={(e) => setEditPointsPerUnit(Number(e.target.value))}
            disabled={isProcessing}
          />
          <p className="text-[11px] text-[color:var(--ink-3)] mt-1">
            上記間隔ごとに付与されるポイント数
          </p>
        </FormRow>

        {/* Preview */}
        <div
          className="rounded-[6px] border px-4 py-4 mt-2"
          style={{ borderColor: BORDER, background: "rgba(59,114,232,0.08)" }}
        >
          <p className="text-[10px] font-black tracking-[0.18em] mb-2" style={{ color: PINK }}>
            PREVIEW
          </p>
          <div className="flex items-end gap-2">
            <span className="text-[32px] font-black text-[color:var(--info-ink)] leading-none tabular-nums">
              {hourlyPreview}
            </span>
            <span className="text-[14px] text-[color:var(--ink-3)] pb-1">pt / 1時間</span>
          </div>
          <p className="text-[12px] text-[color:var(--ink-4)] mt-2">
            {editMinutesPerPoint}分ごとに{editPointsPerUnit}pt = 1時間で{hourlyPreview}pt付与
          </p>
        </div>
      </Modal>
    </PageContainer>
  );
}
