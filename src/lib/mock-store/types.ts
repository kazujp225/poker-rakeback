// モックストアの型定義。docs/system-design.md のデータモデルを TypeScript で表現。
// バックエンド無しのためUUIDではなく nanoid を使用、日時は ISO 文字列。

import type { Role } from "@/lib/types/role";
export type { Role };
export type ActorType = Role;

export type RegistrationStage =
  | "tier1"
  | "tier2_applied"
  | "tier2_approved"
  | "tier3";

export type Country = {
  id: string;
  code: string;
  name: string;
  timezone: string;
  currencyCode: string;
  status: "active" | "archived";
};

export type PokerRoom = {
  id: string;
  countryId: string;
  name: string;
  address?: string;
  status: "active" | "archived";
};

export type PokerTable = {
  id: string;
  roomId: string;
  name: string;
  seatCount: number;
  sortOrder: number;
  status: "active" | "archived";
};

export type RateOption = {
  id: string;
  roomId: string;
  label: string;         // e.g. "1/2 NL", "2/5 NL"
  amountMinor: number;   // smallest currency unit
  currencyCode: string;
  sortOrder: number;
  status: "active" | "archived";
};

export type Player = {
  id: string;
  email: string;
  realNameAlpha: string;
  dateOfBirth: string; // YYYY-MM-DD（パスポート同一）
  screenName: string;
  phone?: string;
  status: "active" | "suspended" | "deleted";
  registrationStage: RegistrationStage;
  lastActiveAt?: string;
  createdAt: string;
  favoriteBuyinRanges?: string[]; // よく参加する参加費
  frequentRegions?: string[];     // よく行く地域
  onboardingCompleted?: boolean;  // チュートリアル・アンケート完了フラグ
};

export type Admin = {
  id: string;
  email: string;
  name: string;
  status: "active" | "suspended";
  createdAt: string;
};

export type ShopStaff = {
  id: string;
  email: string;
  name: string;
  roomId: string;
  mustChangePassword: boolean;
  status: "active" | "suspended";
  createdAt: string;
};

export type PromoApplication = {
  id: string;
  playerId: string;
  promotionId?: string;
  countryId: string;
  passportImageKey: string;
  flightTicketImageKey: string;
  visitStartDate: string;
  visitEndDate: string;
  adminStatus: "pending" | "approved" | "rejected";
  adminReviewedAt?: string;
  adminReviewedByAdminId?: string;
  adminRejectReason?: string;
  createdAt: string;
};

export type ShopApproval = {
  id: string;
  promoApplicationId: string;
  roomId: string;
  shopStatus: "pending" | "approved" | "rejected";
  shopReviewedAt?: string;
  shopReviewedByStaffId?: string;
  rejectReason?: string;
  createdAt: string;
};

export type PlayerCard = {
  id: string;
  playerId: string;
  roomId: string;
  cardNumber: string;
  registeredByActorType: ActorType;
  registeredByActorId: string;
  createdAt: string;
};

export type TimeSlot = "morning" | "afternoon" | "evening" | "night";

export type Availability = {
  id: string;
  playerId: string;
  countryId: string;
  startDate: string;
  endDate: string;
  timeSlot: TimeSlot;
  createdAt: string;
};

export type SessionStatus =
  | "active"
  | "on_break"
  | "completed"
  | "force_closed";

export type SessionEventType =
  | "start"
  | "break"
  | "resume"
  | "seat_change"
  | "transfer"
  | "end"
  | "force_end"
  | "end_request"
  | "end_request_approved"
  | "end_request_rejected"
  | "seat_conflict_report";

// 旧seed/cacheでの省略と、DB同期で保存するnull・文字列値の両方を表す。
export type Session = {
  id: string;
  playerId: string;
  roomId: string;
  status: string;
  startedAt: string;
  endedAt?: string | null;
  totalPlayMinutes?: number | null;
  totalBreakMinutes?: number | null;
  endedByActorType?: string | null;
  endedByActorId?: string | null;
  currentTableId?: string | null;
  currentRateLabel?: string | null;
  currentRateAmountMinor?: number | null;
  currentCurrencyCode?: string | null;
  currentSeatNo?: number | null;
  createdAt: string;
  updatedAt?: string;
};

export type SessionEvent = {
  id: string;
  sessionId: string;
  eventType: SessionEventType;
  occurredAt: string;
  tableId?: string;
  rateLabel?: string;
  rateAmountMinor?: number;
  currencyCode?: string;
  seatNo?: number;
  performedByActorType: ActorType;
  performedByActorId: string;
  editedByActorType?: ActorType;
  editedByActorId?: string;
  editedAt?: string;
  note?: string;
};

export type ExchangeRate = {
  id: string;
  countryId: string;
  currencyCode: string;
  pointsPerCurrencyUnit: number;
  effectiveFrom: string;
  effectiveTo?: string;
  createdByAdminId: string;
  createdAt: string;
};

export type Campaign = {
  id: string;
  name: string;
  description?: string;
  startDate: string;
  endDate: string;
  status: "draft" | "active" | "ended";
  createdAt: string;
};

export type PointRuleType = "continuous" | "achievement";

export type PointRule = {
  id: string;
  campaignId: string;
  type: PointRuleType;
  targetRoomId?: string;
  targetRoomIds?: string[];
  targetRateLabel?: string;
  targetRateLabels?: string[];
  params:
    | {
        minutesPerPoint: number;
        pointsPerUnit: number;
        targetRoomIds?: string[];
        tiers?: {
          minHours: number;
          intervalMinutes: number;
          points: number;
          specialReward?: string;
        }[];
      }
    | {
        thresholdMinutes: number;
        bonusPoints: number;
        targetRoomIds?: string[];
        milestones?: { thresholdHours: number; points: number }[];
        loop?: {
          enabled: boolean;
          startHours: number;
          intervalHours: number;
          points: number;
        };
      };
  status: "active" | "inactive";
  createdAt: string;
};

export type LedgerEntryType =
  | "grant"
  | "grant_bonus"
  | "expire"
  | "exchange_reserve"
  | "exchange_confirm"
  | "exchange_cancel"
  | "purchase"
  | "purchase_refund"
  | "adjust"
  | "point2_preload"
  | "point2_activate";

export type LedgerStatus = "pending" | "approved" | "rejected" | "applied";

export type PointLedgerEntry = {
  id: string;
  playerId: string;
  entryType: LedgerEntryType;
  pointsDelta: number;
  balanceAfter: number;
  coolStartAt?: string;
  relatedSessionId?: string;
  relatedRuleId?: string;
  relatedExchangeId?: string;
  status: LedgerStatus;
  approvedByActorType?: ActorType;
  approvedByActorId?: string;
  approvedAt?: string;
  effectiveAt: string;
  expiresAt?: string;
  sourceCurrencyCode?: string;
  sourceAmountMinor?: number;
  appliedExchangeRate?: number;
  note?: string;
  createdAt: string;
};

export type ExchangeMenu = {
  id: string;
  name: string;
  description?: string;
  pricePoints: number;
  category: "lodging" | "meal" | "other";
  status: "active" | "archived";
  sortOrder: number;
  updatedAt: string;
};

export type PointExchangeRequest = {
  id: string;
  playerId: string;
  menuId: string;
  pointsUsed: number;
  status: "requested" | "approved" | "rejected" | "completed" | "cancelled";
  verificationCode?: string;
  requestedAt: string;
  processedAt?: string;
  processedByAdminId?: string;
  note?: string;
};

export type UnapprovedPointAllocation = {
  id: string;
  playerId: string;
  promotionId: string;
  totalPoints: number;           // Total unapproved points allocated
  remainingPoints: number;       // Points remaining to consume
  pointsPerHour: number;         // How many points consumed per hour of play
  requiredHours: number;         // Total hours needed to complete mission
  completedHours: number;        // Hours completed so far
  status: "active" | "completed" | "expired" | "cancelled";
  activatedAt?: string;          // When mission was completed
  createdAt: string;
};

export type KycVerification = {
  id: string;
  playerId: string;
  passportImageKey: string;
  selfieImageKey?: string;
  status: "pending" | "approved" | "rejected";
  reviewedAt?: string;
  reviewedByAdminId?: string;
  rejectReason?: string;
  createdAt: string;
};

export type Promotion = {
  requiresPassport?: boolean;
  requiresFlightTicket?: boolean;
  id: string;
  kind: "promo" | "ad";
  title: string;
  summary?: string;          // カード用の短文（body の要約）
  body?: string;             // 詳細ページ本文（改行含む）
  imageKey?: string;
  sponsorName?: string;
  placement: "top_hero" | "sponsor" | "topics" | "event" | "other" | "inline" | "sidebar";
  displayStart: string;
  displayEnd: string;
  period?: string;           // 詳細ページに表示する開催期間（表示用文字列）
  rooms?: string;            // 対象店舗（promo の場合）
  targetAllRooms?: boolean;
  targetRoomIds?: string[];
  targetRooms?: Array<{
    id: string;
    name: string;
    countryId: string;
    countryName: string;
  }>;
  terms?: string[];          // 注意事項（箇条書き）
  sortOrder: number;
  status: "draft" | "active" | "archived";
  createdAt: string;
};

// 認証モック（バックエンド無しのため、ロール+IDをlocalStorageに保持）
export type AuthState =
  | { role: "player"; playerId: string }
  | { role: "admin"; adminId: string }
  | { role: "shop_staff"; staffId: string; roomId: string }
  | { role: null };

export type MockState = {
  countries: Country[];
  rooms: PokerRoom[];
  tables: PokerTable[];
  rateOptions: RateOption[];
  players: Player[];
  admins: Admin[];
  shopStaffs: ShopStaff[];
  promoApplications: PromoApplication[];
  shopApprovals: ShopApproval[];
  playerCards: PlayerCard[];
  availabilities: Availability[];
  sessions: Session[];
  sessionEvents: SessionEvent[];
  exchangeRates: ExchangeRate[];
  campaigns: Campaign[];
  pointRules: PointRule[];
  ledger: PointLedgerEntry[];
  exchangeMenus: ExchangeMenu[];
  exchangeRequests: PointExchangeRequest[];
  unapprovedPointAllocations: UnapprovedPointAllocation[];
  kycVerifications: KycVerification[];
  promotions: Promotion[];
  auth: AuthState;
};
