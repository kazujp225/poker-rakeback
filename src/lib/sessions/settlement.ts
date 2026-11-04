import type { Prisma } from "@/generated/prisma/client"
import { calculateSessionPointsV2 } from "@/lib/points/calculate"
import { calculatePlayerBalance, lockPlayerBalance } from "@/lib/points/balance"
import { calculateRatePlaySegments, dropLeadingPlayMinutes, minutesAtRates, reconcileRatePlaySegments, selectRateScopedRule } from "@/lib/points/rate-segments"
import { getPointRuleTargetRateLabels } from "@/lib/points/rule-rates"
import { earnedAchievementRewards } from "@/lib/points/campaign-rule-simulator"
import { sessionVisibleOnApplication } from "@/lib/sessions/selected-promo"
import { addDays, addMonths, zonedMidnightUtc, FALLBACK_TIMEZONE } from "@/lib/time/zoned-date"
import { AppError } from "@/lib/errors"
import { PROMO_APPLICATION_APPROVED_STATUSES } from "@/lib/promo/application-period"
import { periodOverlapsSession, sessionLocalDays } from "@/lib/promo/visit-overlap"

// Internal settlement shared by authenticated actions and the server timer.
// This is deliberately not a Server Action module.
const REFRESH_MIN_MINUTES = 30

const LEDGER_PROVENANCE_COMPONENT_MAX = 191

export function ledgerMarker(kind: string, value: string) {
  if (
    value.length === 0 ||
    value.length > LEDGER_PROVENANCE_COMPONENT_MAX ||
    /[\[\]\r\n]/.test(value)
  ) {
    throw new AppError("ポイント台帳の監査識別子が不正です")
  }
  return `[${kind}:${value}]`
}

export function appendLedgerAuditNote(note: string | null | undefined, auditLine: string) {
  return note ? `${note}\n${auditLine}` : auditLine
}

function wasLastRejectedBySessionRecalculation(note: string | null | undefined) {
  const lastAuditLine = note?.trimEnd().split("\n").at(-1)
  return Boolean(
    lastAuditLine &&
    /^\[system-recalc:[^\]\r\n]{1,191}\] \[actor:[^\]\r\n]{1,191}\]$/.test(lastAuditLine),
  )
}

export function achievementIdempotencyKey(
  playerId: string,
  applicationId: string,
  ruleId: string,
  rewardKey: string,
) {
  return `sys:achievement:${playerId}:${applicationId}:${ruleId}:${rewardKey}`
}

export function parseAchievementProvenanceHeader(note: string | null | undefined) {
  if (!note) return null
  const header = note.split("\n", 1)[0]
  const match = header.match(
    /^\[application:([^\[\]\r\n]{1,191})\] \[reward:([^\[\]\r\n]{1,191})\] \[session:([^\[\]\r\n]{1,191})\]$/,
  )
  if (!match) return null
  return {
    applicationId: match[1],
    rewardKey: match[2],
    sessionId: match[3],
  }
}

async function createOrReadAchievementReward(
  tx: any,
  input: {
    playerId: string
    applicationId: string
    ruleId: string
    rewardKey: string
    points: number
    label: string
    promotionTitle: string
    sessionId: string
    roomId: string
    now: Date
    expiresAt: Date
  },
) {
  const points = Math.round(input.points)
  const applicationMarker = ledgerMarker("application", input.applicationId)
  const rewardMarker = ledgerMarker("reward", input.rewardKey)
  const sessionMarker = ledgerMarker("session", input.sessionId)
  const idempotencyKey = achievementIdempotencyKey(
    input.playerId,
    input.applicationId,
    input.ruleId,
    input.rewardKey,
  )
  const note = appendLedgerAuditNote(
    `${applicationMarker} ${rewardMarker} ${sessionMarker}`,
    `プロモーション「${input.promotionTitle}」達成報酬: ${input.label}`,
  )

  await tx.pointLedgerEntry.createMany({
    data: [{
      playerId: input.playerId,
      entryType: "grant_bonus",
      pointsDelta: points,
      balanceAfter: 0,
      relatedSessionId: input.sessionId,
      relatedRuleId: input.ruleId,
      idempotencyKey,
      status: "pending",
      effectiveAt: input.now,
      expiresAt: input.expiresAt,
      sourceRoomId: input.roomId,
      note,
    }],
    skipDuplicates: true,
  })

  const existing = await tx.pointLedgerEntry.findUnique({
    where: { idempotencyKey },
    select: {
      id: true,
      playerId: true,
      entryType: true,
      pointsDelta: true,
      relatedSessionId: true,
      relatedRuleId: true,
      idempotencyKey: true,
      status: true,
      note: true,
    },
  })
  const provenance = parseAchievementProvenanceHeader(existing?.note)
  if (
    !existing ||
    existing.playerId !== input.playerId ||
    existing.entryType !== "grant_bonus" ||
    existing.pointsDelta !== points ||
    existing.relatedRuleId !== input.ruleId ||
    existing.idempotencyKey !== idempotencyKey ||
    !provenance ||
    provenance.applicationId !== input.applicationId ||
    provenance.rewardKey !== input.rewardKey ||
    provenance.sessionId !== existing.relatedSessionId
  ) {
    throw new AppError("達成報酬の重複識別が既存台帳と一致しません")
  }

  if (
    existing.status === "rejected" &&
    wasLastRejectedBySessionRecalculation(existing.note)
  ) {
    const reactivated = await tx.pointLedgerEntry.updateMany({
      where: { id: existing.id, status: "rejected" },
      data: {
        status: "pending",
        approvedByActorType: null,
        approvedByActorId: null,
        approvedAt: null,
        effectiveAt: input.now,
        expiresAt: input.expiresAt,
        sourceRoomId: input.roomId,
        note: appendLedgerAuditNote(
          existing.note,
          `${sessionMarker} [system-reactivated:${input.sessionId}]`,
        ),
      },
    })
    if (reactivated.count !== 1) {
      throw new AppError("達成報酬の再有効化が競合しました")
    }
  }
}

export async function eligibleSessionPromotions(
  tx: Prisma.TransactionClient,
  playerId: string,
  session: {
    startedAt: Date
    // 終了済みの稼働なら終了時刻。訪問期間・キャンペーン期間に「少しでもかかるか」の判定に使う。
    endedAt?: Date | null
    roomId: string
    room: { countryId: string; country?: { timezone: string } | null }
    // 開始時に選んだ特典。未指定（既存稼働）のときは重なる承認済み特典すべて。
    promoApplicationId?: string | null
    id?: string
  },
) {
  // 2. この稼働にかかる、承認済みプロモ申込だけをロードする。
  // 店舗や従来の共通キャンペーンだけを根拠にポイントを付与しない。
  // プロモ・キャンペーンの期間判定は店舗ローカル日付で行う（UTC固定にしない）。
  // 稼働の開始日〜終了日が期間に1日でも重なれば対象（前夜に始めて開始日にまたぐ稼働も含める）。
  const roomTimezone = session.room?.country?.timezone ?? FALLBACK_TIMEZONE
  const { startDay, endDay } = sessionLocalDays(session.startedAt, session.endedAt, roomTimezone)
  const promoApplications = await tx.promoApplication.findMany({
    where: {
      playerId,
      adminStatus: { in: PROMO_APPLICATION_APPROVED_STATUSES },
      promotionId: { not: null },
      visitStartDate: { lte: endDay },
      visitEndDate: { gte: startDay },
      // 選択がある稼働は、その申込以外へ付与しない。未指定は従来どおり全件。
      ...(session.promoApplicationId ? { id: session.promoApplicationId } : {}),
    },
    include: {
      promotion: {
        select: {
          id: true,
          kind: true,
          title: true,
          status: true,
          targetAllRooms: true,
          targetRoomIds: true,
          pointCampaign: {
            include: {
              rules: {
                where: { status: "active" },
                orderBy: { createdAt: "desc" },
              },
            },
          },
        },
      },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  })
  const excluded = session.id
    ? (await excludedApplicationIds(tx, [session.id])).get(session.id)
    : undefined
  return Array.from(
    promoApplications.reduce((byPromotion: Map<string, any>, application: any) => {
      const promotion = application.promotion
      const campaign = promotion?.pointCampaign
      const appliesToRoom =
        (promotion?.targetAllRooms
          ? application.countryId === session.room.countryId
          : promotion?.targetRoomIds.includes(session.roomId))
      const appliesToDate =
        campaign && periodOverlapsSession({ start: campaign.startDate, end: campaign.endDate }, { startDay, endDay })
      if (
        promotion?.kind === "promo" &&
        promotion.status === "active" &&
        campaign?.status === "active" &&
        appliesToRoom &&
        appliesToDate &&
        sessionVisibleOnApplication(session.promoApplicationId, application.id, excluded) &&
        !byPromotion.has(promotion.id)
      ) {
        byPromotion.set(promotion.id, { application, promotion, campaign })
      }
      return byPromotion
    }, new Map<string, any>()).values(),
  )
}

export async function excludedApplicationIds(
  client: { sessionPromoExclusion?: { findMany: (args: {
    where: { sessionId: string | { in: string[] }; promoApplicationId?: string }
    select: { sessionId: true; promoApplicationId: true }
  }) => Promise<Array<{ sessionId: string; promoApplicationId: string }>> } },
  sessionIds: string[],
) {
  const bySession = new Map<string, Set<string>>()
  if (sessionIds.length === 0 || !client.sessionPromoExclusion?.findMany) return bySession
  const rows = await client.sessionPromoExclusion.findMany({
    where: { sessionId: sessionIds.length === 1 ? sessionIds[0] : { in: sessionIds } },
    select: { sessionId: true, promoApplicationId: true },
  })
  for (const row of rows) {
    const ids = bySession.get(row.sessionId) ?? new Set<string>()
    ids.add(row.promoApplicationId)
    bySession.set(row.sessionId, ids)
  }
  return bySession
}

export async function applySessionPoints(
  tx: any,
  playerId: string,
  sessionId: string,
  playMinutes: number,
  now: Date,
  protectedLedgerEntryIds: string[] = [],
) {
  // QR決済・直接付与・承認処理と同じプレイヤー行を排他し、
  // 残高集計とプロモ確定を直列化する。
  await lockPlayerBalance(tx, playerId)

  const session = await tx.session.findUnique({
    where: { id: sessionId },
    include: {
      room: { include: { country: { select: { timezone: true } } } },
      events: {
        orderBy: [
          { occurredAt: "asc" },
          { createdAt: "asc" },
          { id: "asc" },
        ],
        select: {
          eventType: true,
          occurredAt: true,
          rateLabel: true,
        },
      },
    },
  })
  if (!session || session.playerId !== playerId) {
    throw new AppError("ポイント計算対象のセッションを確認できません")
  }

  // 1. アクティブな未承認ミッションをロード
  const activeMissions = await tx.unapprovedPointAllocation.findMany({
    where: { playerId, status: "active" },
    orderBy: { createdAt: "asc" },
  })

  const eligiblePromotions = await eligibleSessionPromotions(tx, playerId, session)
  const promotionRules = eligiblePromotions.flatMap((eligible: any) =>
    eligible.campaign.rules.map((rule: any) => ({ ...eligible, rule })),
  )
  // 3. ミッションは全レート共通で、実際にプレイした時間をFIFO消化する。
  const missionResult = calculateSessionPointsV2(
    playMinutes,
    activeMissions,
    [],
  )
  // 終了時刻が修正されたセッションでは、監査用に元の end イベントも残る。
  // 現在の endedAt と一致する終了イベントだけを終端として扱い、修正後の
  // 稼働時間がレート別ポイント計算にも反映されるようにする。
  const effectiveEndAt = session.endedAt ?? now
  const pointTimelineEvents = session.events.filter(
    (event: { eventType: string; occurredAt: Date }) =>
      event.occurredAt <= effectiveEndAt && (
        !["end", "force_end"].includes(event.eventType) ||
        event.occurredAt.getTime() === effectiveEndAt.getTime()
      ),
  )
  const sessionRateSegments = reconcileRatePlaySegments(
    calculateRatePlaySegments(
      pointTimelineEvents,
      effectiveEndAt,
    ),
    playMinutes,
  )
  const regularRateSegments = dropLeadingPlayMinutes(
    sessionRateSegments,
    missionResult.totalMissionMinutes,
  )

  // プロモごとのルールをそれぞれ計算する。同時に複数プロモへ承認済みなら、
  // 各プロモの設定に基づく台帳を個別に残す。
  // 同一プロモに continuous ルールが複数あっても、1セグメントにつき1ルールしか
  // 採用しない（重複付与の防止）。対象店舗外のルールは選択候補から除外する。
  const continuousRulesByPromotion = new Map<
    string,
    { promotion: any; rules: any[] }
  >()
  for (const { rule, promotion } of promotionRules as Array<any>) {
    if (rule.type !== "continuous") continue
    const bucket = continuousRulesByPromotion.get(promotion.id) ?? {
      promotion,
      rules: [],
    }
    bucket.rules.push(rule)
    continuousRulesByPromotion.set(promotion.id, bucket)
  }

  const regularGrants = [...continuousRulesByPromotion.values()]
    .flatMap(({ promotion, rules }) => {
      const minutesByRule = new Map<string, number>()
      for (const segment of regularRateSegments) {
        const selected = selectRateScopedRule(rules, session.roomId, segment.rateLabel)
        if (!selected) continue
        minutesByRule.set(
          selected.id,
          (minutesByRule.get(selected.id) ?? 0) + segment.minutes,
        )
      }

      return [...minutesByRule.entries()].map(([ruleId, minutes]) => {
        const rule = rules.find((candidate) => candidate.id === ruleId)
        if (!rule) return null
        const grant = calculateSessionPointsV2(minutes, [], [rule]).regularGrant
        return grant ? { ...grant, promotionTitle: promotion.title } : null
      })
    })
    .filter(
      (
        grant,
      ): grant is NonNullable<typeof grant> =>
        Boolean(grant && grant.points > 0),
    )

  // 4. ミッション進捗の更新
  // 残高はロック保持中にループのたび全台帳を読み直さず、1回だけ計算する。
  // 完了分は pending 起票なので、この時点の残高は途中で動かない。
  const balanceBeforeActivation =
    missionResult.missionConsumptions.length > 0
      ? await calculatePlayerBalance(tx, playerId)
      : 0
  for (const mc of missionResult.missionConsumptions) {
    const mission = activeMissions.find((a: any) => a.id === mc.allocationId)
    if (!mission) continue

    const completedHours = mission.completedHours + mc.hoursConsumed
    const remainingPoints = mc.missionCompleted
      ? 0
      : Math.max(0, mission.remainingPoints - mc.pointsConsumed)
    const status = mc.missionCompleted ? "completed" : "active"
    const activatedAt = mc.missionCompleted ? now : mission.activatedAt

    await tx.unapprovedPointAllocation.update({
      where: { id: mission.id },
      data: {
        completedHours,
        remainingPoints,
        status,
        activatedAt,
      }
    })

    const activatedPoints = mc.missionCompleted ? mission.totalPoints : 0

    // プロモポイントはミッション完了時に初めて利用可能残高へ反映する。
    // 進捗中は監査ログのみ（delta=0）。完了分は承認を経て残高に入る。
    await tx.pointLedgerEntry.create({
      data: {
        playerId,
        entryType: "point2_activate",
        pointsDelta: Math.round(activatedPoints),
        balanceAfter: mc.missionCompleted ? 0 : balanceBeforeActivation,
        relatedSessionId: sessionId,
        status: mc.missionCompleted ? "pending" : "applied",
        effectiveAt: now,
        expiresAt: mc.missionCompleted
          ? new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000)
          : null,
        note: mc.missionCompleted
          ? `ミッション完了: ${mission.totalPoints}pt 特典ポイント確定`
          : `ミッション進捗: ${mc.hoursConsumed.toFixed(1)}h消化 (${mc.pointsConsumed}pt)`,
      }
    })
  }

  // 5. 通常ポイントの付与申請 (status: "pending")
  const expiresAt = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000)

  if (regularGrants.length > 0) {
    for (const regularGrant of regularGrants) {
      await tx.pointLedgerEntry.create({
        data: {
          playerId,
          entryType: "grant",
          pointsDelta: Math.round(regularGrant.points),
          balanceAfter: 0,
          relatedSessionId: sessionId,
          relatedRuleId: regularGrant.ruleId ?? undefined,
          status: "pending",
          effectiveAt: now,
          expiresAt,
          sourceRoomId: session.roomId,
          sourceAmountMinor: Math.round(regularGrant.points),
          appliedExchangeRate: 1,
          note: `会員限定特典「${regularGrant.promotionTitle}」の稼働ポイント`,
        }
      })
    }
  }

  // 6. 達成報酬型は、プロモ申請ごとの訪問期間内における対象店舗の累計で判定する。
  // 訪問期間の境界は申込国のタイムゾーンで解釈する。
  const applicationCountryIds = [
    ...new Set(
      promotionRules
        .filter(({ rule }: any) => rule.type === "achievement")
        .map(({ application }: any) => application.countryId)
        .filter(Boolean),
    ),
  ] as string[]
  const countryTimezones = new Map<string, string>(
    applicationCountryIds.length
      ? (
          await tx.country.findMany({
            where: { id: { in: applicationCountryIds } },
            select: { id: true, timezone: true },
          })
        ).map((country: { id: string; timezone: string }) => [country.id, country.timezone])
      : [],
  )

  for (const { rule, promotion, application } of promotionRules.filter(
    ({ rule }: any) => rule.type === "achievement",
  )) {
    // 国が引けない場合は従来の +09:00 固定と同じ挙動へ寄せる（店舗TZへ倒さない）。
    const applicationTimezone =
      countryTimezones.get(application.countryId) ?? FALLBACK_TIMEZONE
    const visitStart = new Date(
      zonedMidnightUtc(application.visitStartDate, applicationTimezone),
    )
    // 累計は訪問開始日から1か月まで。終端は翌日0:00の直前まで（lt ではなく lte を使うため 1ms 手前）。
    // 別の訪問は別の申込なので、累計と付与済みの記録は申込ごとに0から始まる。
    const aggregationEndDate = [application.visitEndDate, addDays(addMonths(application.visitStartDate, 1), -1)]
      .sort()[0]
    const visitEnd = new Date(
      zonedMidnightUtc(addDays(aggregationEndDate, 1), applicationTimezone) - 1,
    )
    const sessionsInApplication = await tx.session.findMany({
      where: {
        playerId,
        status: { in: ["completed", "force_closed"] },
        // 訪問期間に少しでもかかる稼働（前夜に始めて開始日にまたぐ稼働も含める）。
        startedAt: { lte: visitEnd },
        endedAt: { gte: visitStart },
        ...(promotion.targetAllRooms
          ? { room: { is: { countryId: application.countryId } } }
          : { roomId: { in: promotion.targetRoomIds } }),
      },
      select: {
        id: true,
        roomId: true,
        endedAt: true,
        totalPlayMinutes: true,
        events: {
          orderBy: [
            { occurredAt: "asc" },
            { createdAt: "asc" },
            { id: "asc" },
          ],
          select: {
            eventType: true,
            occurredAt: true,
            rateLabel: true,
          },
        },
        promoApplicationId: true,
      },
    })
    const exclusionMap = await excludedApplicationIds(
      tx,
      sessionsInApplication.map((row: { id: string }) => row.id),
    )
    const applicationSessionsWithRateSegments = sessionsInApplication.map(
      (applicationSession: any) => {
        const authoritativeMinutes = applicationSession.totalPlayMinutes ?? 0
        return {
          ...applicationSession,
          excludedApplicationIds: exclusionMap.get(applicationSession.id),
          authoritativeMinutes,
          rateSegments: reconcileRatePlaySegments(
            calculateRatePlaySegments(
              applicationSession.events,
              applicationSession.endedAt ?? now,
            ),
            authoritativeMinutes,
          ),
        }
      },
    )
    const totalApplicationPlayMinutes = applicationSessionsWithRateSegments.reduce(
      (sum: number, applicationSession: any) => {
        // 他の特典を選んだ稼働は、この申込の達成時間に足さない。未指定の既存稼働は足す。
        if (!sessionVisibleOnApplication(
          applicationSession.promoApplicationId,
          application.id,
          applicationSession.excludedApplicationIds,
        )) {
          return sum
        }
        const targetRateLabels = getPointRuleTargetRateLabels(rule)
        if (targetRateLabels.length === 0) {
          return sum + applicationSession.authoritativeMinutes
        }
        return sum + minutesAtRates(
          applicationSession.rateSegments,
          targetRateLabels,
        )
      },
      0,
    )

    const earnedRewards = earnedAchievementRewards(
      totalApplicationPlayMinutes,
      rule.params,
    )
    if (earnedRewards.length === 0) continue

    for (const reward of earnedRewards) {
      await createOrReadAchievementReward(tx, {
        playerId,
        applicationId: application.id,
        ruleId: rule.id,
        rewardKey: reward.key,
        points: reward.points,
        label: reward.label,
        promotionTitle: promotion.title,
        sessionId,
        roomId: session.roomId,
        now,
        expiresAt,
      })
    }
  }

  // 7. 有効期限の自動更新（最終稼働日から1年間）
  // 数分の開始→終了を繰り返すだけで全台帳の期限が延びないよう下限を設ける。
  if (playMinutes >= REFRESH_MIN_MINUTES) {
    await tx.pointLedgerEntry.updateMany({
      where: {
        playerId,
        status: { in: ["applied", "approved", "pending"] },
        // 一度失効したクレジットは後日の稼働で復活させない。
        // 期限が実際に延びる行だけを対象にする。
        expiresAt: { gt: now, lt: expiresAt },
        ...(protectedLedgerEntryIds.length > 0
          ? { id: { notIn: protectedLedgerEntryIds } }
          : {}),
      },
      data: { expiresAt },
    })
  }
}
