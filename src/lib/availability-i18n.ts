import type { Locale } from "@/lib/i18n";
import { trustLocalizedTarget } from "@/lib/dynamic-i18n";

export const AVAILABILITY_SLOTS = ["morning", "afternoon", "evening", "night"] as const;
export type AvailabilitySlot = (typeof AVAILABILITY_SLOTS)[number];

export const AVAILABILITY_SLOT_TIMES: Record<AvailabilitySlot, string> = {
  morning: "06:00-12:00",
  afternoon: "12:00-18:00",
  evening: "18:00-24:00",
  night: "00:00-06:00",
};

export const LOCALE_TAGS: Record<Locale, string> = {
  ja: "ja-JP",
  en: "en-US",
  zh: "zh-CN",
  hk: "zh-HK",
  ko: "ko-KR",
};

type AvailabilityCopy = {
  loginRequired: string;
  scheduleLabel: string;
  pageTitle: string;
  pageDescription: string;
  loadFailed: string;
  retry: string;
  activePromoLabel: string;
  activePromoTitle: string;
  active: string;
  inactive: string;
  consumedHours: (completed: number, required: number) => string;
  remainingPoints: (points: number) => string;
  pointRule: (prefix: string, minutes: string, points: string) => string;
  remaining: string;
  approvedPromoApplication: string;
  venueLabel: string;
  allRooms: string;
  venueNotSet: string;
  summaryLabel: string;
  detailsLabel: string;
  changeScheduleTitle: string;
  changeScheduleDescription: string;
  targetPeriod: (start: string, end: string) => string;
  shopApprovals: (count: number) => string;
  promoPending: string;
  pendingBadge: string;
  noActivePromo: string;
  newEntryLabel: string;
  formDescription: string;
  country: string;
  startDate: string;
  endDate: string;
  timeSlots: string;
  slotLabels: Record<AvailabilitySlot, string>;
  submitting: string;
  add: string;
  registeredLabel: string;
  scheduleTitle: string;
  noEntries: string;
  changeEndDate: string;
  delete: string;
  newEndDate: string;
  save: string;
  cancel: string;
  dateRequired: string;
  endAfterStart: string;
  slotRequired: string;
  addSuccess: string;
  addFailed: string;
  deleteSuccess: string;
  deleteFailed: string;
  newEndDateRequired: string;
  updateSuccess: string;
  updateFailed: string;
  promotionEnded: (days: number) => string;
  gracePeriod: (daysPast: number, daysLeft: number) => string;
  daysRemaining: (days: number) => string;
};

export const AVAILABILITY_COPY: Record<Locale, AvailabilityCopy> = {
  ja: {
    loginRequired: "プレイヤーとしてログインしてください。",
    scheduleLabel: "予定",
    pageTitle: "訪問予定",
    pageDescription: "申し込んだ会員限定特典の訪問予定を確認できます。確認中の申込は訪問日を変更でき、承認済みの申込は終了日の延長を申請できます。",
    loadFailed: "データを取得できませんでした。通信状態を確認して、もう一度お試しください。",
    retry: "再読み込み",
    activePromoLabel: "適用中特典",
    activePromoTitle: "適用中の会員限定特典",
    active: "適用中",
    inactive: "未適用",
    consumedHours: (completed, required) => `${completed}時間 / ${required}時間 消化`,
    remainingPoints: (points) => `${points.toLocaleString("ja-JP")}pt`,
    pointRule: (prefix, minutes, points) => `${prefix}${minutes}分ごとに${points}pt`,
    remaining: "残り",
    approvedPromoApplication: "承認済み特典申込",
    venueLabel: "開催場所・店舗:",
    allRooms: "全店舗",
    venueNotSet: "会場未設定",
    summaryLabel: "概要",
    detailsLabel: "詳細情報を見る",
    changeScheduleTitle: "訪問予定を変更",
    changeScheduleDescription: "変更内容は適用中特典と店舗の訪問予定に反映されます。",
    targetPeriod: (start, end) => `対象期間: ${start} 〜 ${end}`,
    shopApprovals: (count) => `店舗承認: ${count}件`,
    promoPending: "特典申込は管理者確認中です。承認後、この画面で適用内容を確認できます。",
    pendingBadge: "確認中",
    noActivePromo: "現在適用中の会員限定特典はありません。特典申込後、承認された内容がここに表示されます。",
    newEntryLabel: "新規登録",
    formDescription: "登録した予定は、店舗側の来店予定確認と会員限定特典管理に使われます。",
    country: "訪問国",
    startDate: "開始日",
    endDate: "終了日",
    timeSlots: "時間帯（複数選択可）",
    slotLabels: { morning: "午前", afternoon: "午後", evening: "夜間", night: "深夜" },
    submitting: "登録中...",
    add: "追加する",
    registeredLabel: "登録済み",
    scheduleTitle: "登録した予定。",
    noEntries: "まだ登録がありません",
    changeEndDate: "終了日変更",
    delete: "削除",
    newEndDate: "新しい終了日:",
    save: "保存",
    cancel: "取消",
    dateRequired: "日付を入力してください",
    endAfterStart: "終了日は開始日より後にしてください",
    slotRequired: "時間帯を1つ以上選択してください",
    addSuccess: "稼働可能日を登録しました",
    addFailed: "登録に失敗しました",
    deleteSuccess: "削除しました",
    deleteFailed: "削除に失敗しました",
    newEndDateRequired: "新しい終了日を入力してください",
    updateSuccess: "終了日を更新しました",
    updateFailed: "更新に失敗しました",
    promotionEnded: (days) => `終了日から${days}日経過 - 特典終了済み`,
    gracePeriod: (daysPast, daysLeft) => `終了日から${daysPast}日経過（猶予あと${daysLeft}日）`,
    daysRemaining: (days) => `終了日まであと${days}日`,
  },
  en: {
    loginRequired: "Please log in as a player.",
    scheduleLabel: "SCHEDULE",
    pageTitle: "Availability.",
    pageDescription: "View your planned visits. You can edit pending applications and request an extension of the end date for approved applications.",
    loadFailed: "We couldn't load all data. Check your connection and try again.",
    retry: "Reload",
    activePromoLabel: "ACTIVE PROMO",
    activePromoTitle: "Active Promotion",
    active: "Active",
    inactive: "Inactive",
    consumedHours: (completed, required) => `${completed}h / ${required}h completed`,
    remainingPoints: (points) => `${points.toLocaleString("en-US")} pts`,
    pointRule: (prefix, minutes, points) => `${prefix}${points}pt every ${minutes} min`,
    remaining: "Remaining",
    approvedPromoApplication: "Approved Promotion Application",
    venueLabel: "Venue / Room:",
    allRooms: "All Rooms",
    venueNotSet: "Venue Not Set",
    summaryLabel: "Summary",
    detailsLabel: "View Details",
    changeScheduleTitle: "Change Visit Schedule",
    changeScheduleDescription: "Changes are reflected in your active promotion and the room's visit schedule.",
    targetPeriod: (start, end) => `Eligible period: ${start} - ${end}`,
    shopApprovals: (count) => `Room approvals: ${count}`,
    promoPending: "Your promotion application is under admin review. Its details will appear here after approval.",
    pendingBadge: "Under review",
    noActivePromo: "There is no active promotion. Approved details will appear here after you apply for a promotion.",
    newEntryLabel: "NEW ENTRY",
    formDescription: "Rooms use your schedule to confirm planned visits and manage promotions.",
    country: "Visit Country",
    startDate: "Start Date",
    endDate: "End Date",
    timeSlots: "Time Slots (select multiple)",
    slotLabels: { morning: "Morning", afternoon: "Afternoon", evening: "Evening", night: "Late Night" },
    submitting: "Adding...",
    add: "Add Schedule",
    registeredLabel: "REGISTERED",
    scheduleTitle: "Your Schedule.",
    noEntries: "No schedules registered yet",
    changeEndDate: "Change End Date",
    delete: "Delete",
    newEndDate: "New end date:",
    save: "Save",
    cancel: "Cancel",
    dateRequired: "Enter both dates.",
    endAfterStart: "The end date must be after the start date.",
    slotRequired: "Select at least one time slot.",
    addSuccess: "Schedule added.",
    addFailed: "Failed to add the schedule.",
    deleteSuccess: "Schedule deleted.",
    deleteFailed: "Failed to delete the schedule.",
    newEndDateRequired: "Enter a new end date.",
    updateSuccess: "End date updated.",
    updateFailed: "Failed to update the end date.",
    promotionEnded: (days) => `Ended ${days} days ago - Promotion ended`,
    gracePeriod: (daysPast, daysLeft) => `Ended ${daysPast} days ago (${daysLeft} days left in the grace period)`,
    daysRemaining: (days) => `${days} days until the end date`,
  },
  zh: {
    loginRequired: "请以玩家身份登录。",
    scheduleLabel: "日程",
    pageTitle: "访问日程。",
    pageDescription: "查看会员优惠的到访计划。待审核申请可修改日期，已批准申请可申请延长结束日期。",
    loadFailed: "无法获取全部数据。请检查网络连接后重试。",
    retry: "重新加载",
    activePromoLabel: "当前推广",
    activePromoTitle: "适用中的推广活动",
    active: "适用中",
    inactive: "未适用",
    consumedHours: (completed, required) => `${completed}小时 / ${required}小时 已完成`,
    remainingPoints: (points) => `${points.toLocaleString("zh-CN")}积分`,
    pointRule: (prefix, minutes, points) => `${prefix}每${minutes}分钟${points}pt`,
    remaining: "剩余",
    approvedPromoApplication: "已批准的推广申请",
    venueLabel: "举办地点・店铺：",
    allRooms: "所有店铺",
    venueNotSet: "未设置场地",
    summaryLabel: "概要",
    detailsLabel: "查看详细信息",
    changeScheduleTitle: "修改访问日程",
    changeScheduleDescription: "修改内容将同步到适用中的推广活动及店铺的访问日程。",
    targetPeriod: (start, end) => `适用期间：${start} 至 ${end}`,
    shopApprovals: (count) => `店铺批准：${count}家`,
    promoPending: "推广申请正在由管理员审核。批准后可在此页面查看适用内容。",
    pendingBadge: "审核中",
    noActivePromo: "当前没有适用中的推广活动。提交推广申请并获批后，相关内容会显示在这里。",
    newEntryLabel: "新增日程",
    formDescription: "店铺将使用您登记的日程确认到访计划并管理推广活动。",
    country: "到访国家",
    startDate: "开始日期",
    endDate: "结束日期",
    timeSlots: "时间段（可多选）",
    slotLabels: { morning: "早上", afternoon: "下午", evening: "晚上", night: "深夜" },
    submitting: "添加中...",
    add: "添加日程",
    registeredLabel: "已登记",
    scheduleTitle: "您的日程。",
    noEntries: "尚未登记日程",
    changeEndDate: "修改结束日期",
    delete: "删除",
    newEndDate: "新的结束日期：",
    save: "保存",
    cancel: "取消",
    dateRequired: "请输入开始日期和结束日期。",
    endAfterStart: "结束日期必须晚于开始日期。",
    slotRequired: "请至少选择一个时间段。",
    addSuccess: "日程已添加。",
    addFailed: "添加日程失败。",
    deleteSuccess: "日程已删除。",
    deleteFailed: "删除日程失败。",
    newEndDateRequired: "请输入新的结束日期。",
    updateSuccess: "结束日期已更新。",
    updateFailed: "更新结束日期失败。",
    promotionEnded: (days) => `结束日期已过${days}天 - 推广活动已结束`,
    gracePeriod: (daysPast, daysLeft) => `结束日期已过${daysPast}天（宽限期还剩${daysLeft}天）`,
    daysRemaining: (days) => `距离结束日期还有${days}天`,
  },
  hk: {
    loginRequired: "請以玩家身份登入。",
    scheduleLabel: "日程",
    pageTitle: "到訪日程。",
    pageDescription: "查看會員優惠的到訪計劃。待審核申請可修改日期，已批准申請可申請延長結束日期。",
    loadFailed: "無法取得全部資料。請檢查網絡連線後重試。",
    retry: "重新載入",
    activePromoLabel: "當前推廣",
    activePromoTitle: "適用中的推廣活動",
    active: "適用中",
    inactive: "未適用",
    consumedHours: (completed, required) => `${completed}小時 / ${required}小時 已完成`,
    remainingPoints: (points) => `${points.toLocaleString("zh-HK")}積分`,
    pointRule: (prefix, minutes, points) => `${prefix}每${minutes}分鐘${points}pt`,
    remaining: "剩餘",
    approvedPromoApplication: "已批准的推廣申請",
    venueLabel: "舉辦地點・店鋪：",
    allRooms: "所有店鋪",
    venueNotSet: "未設定場地",
    summaryLabel: "概要",
    detailsLabel: "查看詳細資訊",
    changeScheduleTitle: "修改到訪日程",
    changeScheduleDescription: "修改內容將同步到適用中的推廣活動及店鋪的到訪日程。",
    targetPeriod: (start, end) => `適用期間：${start} 至 ${end}`,
    shopApprovals: (count) => `店鋪批准：${count}間`,
    promoPending: "推廣申請正由管理員審核。批准後可在此頁面查看適用內容。",
    pendingBadge: "審核中",
    noActivePromo: "目前沒有適用中的推廣活動。提交推廣申請並獲批後，相關內容會顯示在這裡。",
    newEntryLabel: "新增日程",
    formDescription: "店鋪將使用您登記的日程確認到訪計劃並管理推廣活動。",
    country: "到訪國家",
    startDate: "開始日期",
    endDate: "結束日期",
    timeSlots: "時段（可多選）",
    slotLabels: { morning: "早上", afternoon: "下午", evening: "晚上", night: "深夜" },
    submitting: "添加中...",
    add: "添加日程",
    registeredLabel: "已登記",
    scheduleTitle: "您的日程。",
    noEntries: "尚未登記日程",
    changeEndDate: "修改結束日期",
    delete: "刪除",
    newEndDate: "新的結束日期：",
    save: "儲存",
    cancel: "取消",
    dateRequired: "請輸入開始日期和結束日期。",
    endAfterStart: "結束日期必須晚於開始日期。",
    slotRequired: "請至少選擇一個時段。",
    addSuccess: "日程已添加。",
    addFailed: "添加日程失敗。",
    deleteSuccess: "日程已刪除。",
    deleteFailed: "刪除日程失敗。",
    newEndDateRequired: "請輸入新的結束日期。",
    updateSuccess: "結束日期已更新。",
    updateFailed: "更新結束日期失敗。",
    promotionEnded: (days) => `結束日期已過${days}天 - 推廣活動已結束`,
    gracePeriod: (daysPast, daysLeft) => `結束日期已過${daysPast}天（寬限期還剩${daysLeft}天）`,
    daysRemaining: (days) => `距離結束日期還有${days}天`,
  },
  ko: {
    loginRequired: "플레이어로 로그인해 주세요.",
    scheduleLabel: "일정",
    pageTitle: "방문 일정.",
    pageDescription: "회원 혜택의 방문 일정을 확인하세요. 승인 대기 중에는 날짜를 변경하고, 승인 후에는 종료일 연장을 신청할 수 있습니다.",
    loadFailed: "일부 데이터를 불러오지 못했습니다. 연결 상태를 확인한 후 다시 시도해 주세요.",
    retry: "다시 불러오기",
    activePromoLabel: "적용 중 프로모션",
    activePromoTitle: "적용 중인 프로모션",
    active: "적용 중",
    inactive: "미적용",
    consumedHours: (completed, required) => `${completed}시간 / ${required}시간 완료`,
    remainingPoints: (points) => `${points.toLocaleString("ko-KR")}pt`,
    pointRule: (prefix, minutes, points) => `${prefix}${minutes}분마다 ${points}pt`,
    remaining: "남음",
    approvedPromoApplication: "승인된 프로모션 신청",
    venueLabel: "개최 장소・매장:",
    allRooms: "전체 매장",
    venueNotSet: "장소 미설정",
    summaryLabel: "개요",
    detailsLabel: "상세 정보 보기",
    changeScheduleTitle: "방문 일정 변경",
    changeScheduleDescription: "변경 내용은 적용 중인 프로모션과 매장의 방문 일정에 반영됩니다.",
    targetPeriod: (start, end) => `적용 기간: ${start} - ${end}`,
    shopApprovals: (count) => `매장 승인: ${count}곳`,
    promoPending: "프로모션 신청을 관리자가 검토 중입니다. 승인 후 이 화면에서 적용 내용을 확인할 수 있습니다.",
    pendingBadge: "검토 중",
    noActivePromo: "현재 적용 중인 프로모션이 없습니다. 프로모션 신청이 승인되면 관련 내용이 여기에 표시됩니다.",
    newEntryLabel: "새 일정",
    formDescription: "등록한 일정은 매장의 방문 예정 확인 및 프로모션 관리에 사용됩니다.",
    country: "방문 국가",
    startDate: "시작일",
    endDate: "종료일",
    timeSlots: "시간대 (복수 선택 가능)",
    slotLabels: { morning: "오전", afternoon: "오후", evening: "저녁", night: "심야" },
    submitting: "등록 중...",
    add: "일정 추가",
    registeredLabel: "등록됨",
    scheduleTitle: "등록한 일정.",
    noEntries: "아직 등록된 일정이 없습니다",
    changeEndDate: "종료일 변경",
    delete: "삭제",
    newEndDate: "새 종료일:",
    save: "저장",
    cancel: "취소",
    dateRequired: "시작일과 종료일을 입력해 주세요.",
    endAfterStart: "종료일은 시작일보다 이후여야 합니다.",
    slotRequired: "시간대를 하나 이상 선택해 주세요.",
    addSuccess: "일정을 등록했습니다.",
    addFailed: "일정 등록에 실패했습니다.",
    deleteSuccess: "일정을 삭제했습니다.",
    deleteFailed: "일정 삭제에 실패했습니다.",
    newEndDateRequired: "새 종료일을 입력해 주세요.",
    updateSuccess: "종료일을 변경했습니다.",
    updateFailed: "종료일 변경에 실패했습니다.",
    promotionEnded: (days) => `종료일로부터 ${days}일 경과 - 프로모션 종료됨`,
    gracePeriod: (daysPast, daysLeft) => `종료일로부터 ${daysPast}일 경과 (유예 기간 ${daysLeft}일 남음)`,
    daysRemaining: (days) => `종료일까지 ${days}일 남음`,
  },
};

export function getAvailabilityTrustedValues(locale: Locale): string[] {
  const values: string[] = [];
  const collect = (value: unknown) => {
    if (typeof value === "string") values.push(value);
    else if (typeof value === "function") {
      const format = value as (...args: unknown[]) => unknown;
      const output = format(...Array.from({ length: format.length }, () => "{value}"));
      if (typeof output === "string") values.push(output);
    } else if (value && typeof value === "object") Object.values(value).forEach(collect);
  };
  collect(AVAILABILITY_COPY[locale]);
  return values;
}

export function formatAvailabilityDate(iso: string, locale: Locale): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(LOCALE_TAGS[locale], {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "UTC",
  }).format(date);
}

export function getLocalizedCountryName(
  country: { code: string; name: string } | null | undefined,
  locale: Locale,
): string {
  if (!country) return "-";
  try {
    const name = new Intl.DisplayNames([LOCALE_TAGS[locale]], { type: "region" }).of(country.code.toUpperCase())
      ?? (locale === "ja" ? country.name : country.code.toUpperCase());
    return trustLocalizedTarget(locale, name);
  } catch {
    return locale === "ja" ? country.name : country.code.toUpperCase();
  }
}

export function getLocalizedActionError(
  locale: Locale,
  serverError: string,
  localizedFallback: string,
): string {
  return locale === "ja" ? serverError : localizedFallback;
}
