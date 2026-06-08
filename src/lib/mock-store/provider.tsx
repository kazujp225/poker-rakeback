"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useSession } from "next-auth/react";
import type { AuthState, MockState } from "./types";
import { buildSeed } from "./seed";
import { THEME_STYLES, COLORS } from "@/lib/theme";

const STORAGE_KEY = "poker-rakeback-mock-v3";

function toISO(val: any): string {
  if (!val) return "";
  return (val instanceof Date ? val : new Date(val)).toISOString();
}

function toISOOpt(val: any): string | undefined {
  if (!val) return undefined;
  return (val instanceof Date ? val : new Date(val)).toISOString();
}

type MockStoreContextValue = {
  state: MockState;
  setState: (updater: (prev: MockState) => MockState) => void;
  resetAll: () => void;
  signInAs: (auth: AuthState) => void;
  signOut: () => void;
};

const MockStoreContext = createContext<MockStoreContextValue | null>(null);

function loadFromStorage(): MockState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MockState;
    // マイグレーション: 新しいフィールドが欠けている場合はデフォルト値を補完
    if (!parsed.kycVerifications) {
      return { ...parsed, kycVerifications: [] };
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveToStorage(state: MockState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // quota exceeded等は無視
  }
}

export function MockStoreProvider({ children }: { children: React.ReactNode }) {
  // SSRとのhydrationズレを防ぐため、初期はseedで同じ値にする
  const [state, setStateRaw] = useState<MockState>(() => buildSeed());
  const [hydrated, setHydrated] = useState(false);

  // Apply theme & color styling globally
  useEffect(() => {
    if (typeof window === "undefined") return;

    const activeTheme = state.activeTheme || "cyberpunk";
    const activeColor = state.activeColor || "red";

    const themeStyle = THEME_STYLES[activeTheme] || THEME_STYLES.cyberpunk;
    const palette = COLORS.find((c) => c.id === activeColor) || COLORS[0];

    const root = document.documentElement;
    root.style.setProperty("--theme-bg", themeStyle.bg);
    root.style.setProperty("--theme-card-bg", themeStyle.cardBg);
    root.style.setProperty("--theme-border", themeStyle.border);
    root.style.setProperty("--theme-text", themeStyle.text);
    root.style.setProperty("--theme-text-muted", themeStyle.textMuted);
    root.style.setProperty("--theme-primary", palette.primary);
    root.style.setProperty("--theme-primary-hover", palette.primary);
    root.style.setProperty("--theme-primary-glow", palette.glow);
    root.style.setProperty("--theme-card-radius", themeStyle.cardRadius);
    root.style.setProperty("--font-family-sans", themeStyle.fontFamily);
  }, [state.activeTheme, state.activeColor]);

  // Sync NextAuth session → mock store auth + fetch real data from DB
  const { data: session } = useSession();

  useEffect(() => {
    if (!session?.user) return;
    const user = session.user as { id: string; email?: string; name?: string; role?: string; scopeId?: string };
    const role = user.role as AuthState["role"] | undefined;
    if (!role) return;

    // Set auth state immediately
    setStateRaw((prev) => {
      if (role === "player") return { ...prev, auth: { role: "player", playerId: user.id } };
      if (role === "admin") return { ...prev, auth: { role: "admin", adminId: user.id } };
      if (role === "shop_staff") return { ...prev, auth: { role: "shop_staff", staffId: user.id, roomId: user.scopeId ?? "" } };
      return prev;
    });

    // Fetch full profile from DB and merge into mock store
    if (role === "player") {
      import("@/lib/actions/players").then(({ getMyPlayerProfile }) =>
        getMyPlayerProfile().then((profile) => {
          if (!profile) return;
          setStateRaw((prev) => {
            const exists = prev.players.some((p) => p.id === profile.id);
            const playerData = {
              id: profile.id,
              email: profile.email,
              realNameAlpha: profile.realNameAlpha,
              dateOfBirth: profile.dateOfBirth,
              screenName: profile.screenName,
              phone: profile.phone ?? undefined,
              status: profile.status as "active" | "suspended" | "deleted",
              registrationStage: profile.registrationStage as "tier1" | "tier2_applied" | "tier2_approved" | "tier3",
              lastActiveAt: toISOOpt(profile.lastActiveAt),
              createdAt: toISO(profile.createdAt),
            };
            return {
              ...prev,
              players: exists
                ? prev.players.map((p) => (p.id === profile.id ? playerData : p))
                : [...prev.players, playerData],
            };
          });

          // DBのポイント履歴もモックストアに同期
          import("@/lib/actions/points").then(({ getPointHistory }) =>
            getPointHistory(profile.id).then((history) => {
              if (!history) return;
              setStateRaw((prev) => {
                const dbLedger = history.map((h) => ({
                  id: h.id,
                  playerId: h.playerId,
                  entryType: h.entryType as any,
                  pointsDelta: h.pointsDelta,
                  balanceAfter: h.balanceAfter,
                  relatedSessionId: h.relatedSessionId ?? undefined,
                  relatedRuleId: h.relatedRuleId ?? undefined,
                  relatedExchangeId: h.relatedExchangeId ?? undefined,
                  status: h.status as any,
                  note: h.note ?? undefined,
                  createdAt: toISO(h.createdAt),
                  effectiveAt: toISO(h.effectiveAt),
                }));

                const otherLedger = prev.ledger.filter(
                  (e) => e.playerId !== profile.id
                );

                return {
                  ...prev,
                  ledger: [...otherLedger, ...dbLedger],
                };
              });
            })
          );

          // DBのプロモ申請・店舗承認情報をモックストアに同期
          fetch("/api/promo/me")
            .then((res) => res.json())
            .then((data) => {
              if (data?.application) {
                const app = data.application;
                setStateRaw((prev) => {
                  const existsApp = prev.promoApplications.some((a) => a.id === app.id);
                  const newApps = existsApp
                    ? prev.promoApplications.map((a) =>
                        a.id === app.id
                          ? {
                              ...a,
                              countryId: app.countryId,
                              visitStartDate: app.visitStartDate,
                              visitEndDate: app.visitEndDate,
                              adminStatus: app.adminStatus,
                            }
                          : a
                      )
                    : [
                        ...prev.promoApplications,
                        {
                          id: app.id,
                          playerId: profile.id,
                          countryId: app.countryId,
                          passportImageKey: "mock/passport/" + profile.id + ".jpg",
                          flightTicketImageKey: "mock/flight/" + profile.id + ".jpg",
                          visitStartDate: app.visitStartDate,
                          visitEndDate: app.visitEndDate,
                          adminStatus: app.adminStatus,
                          createdAt: new Date().toISOString(),
                        },
                      ];

                  const dbShopApprovals = (app.shopApprovals ?? []).map((sa: any) => ({
                    id: sa.id,
                    promoApplicationId: app.id,
                    roomId: sa.roomId,
                    shopStatus: sa.shopStatus,
                    rejectReason: sa.rejectReason ?? undefined,
                    createdAt: new Date().toISOString(),
                  }));

                  const otherShopApprovals = prev.shopApprovals.filter(
                    (sa) => sa.promoApplicationId !== app.id
                  );

                  return {
                    ...prev,
                    promoApplications: newApps,
                    shopApprovals: [...otherShopApprovals, ...dbShopApprovals],
                  };
                });
              }
            })
            .catch(() => {});

          // DBのプレイヤーズカード情報をモックストアに同期
          import("@/lib/actions/player-cards").then(({ getMyPlayerCards }) =>
            getMyPlayerCards().then((cards) => {
              if (!cards) return;
              setStateRaw((prev) => {
                const dbCards = cards.map((c) => ({
                  id: c.id,
                  playerId: c.playerId,
                  roomId: c.roomId,
                  cardNumber: c.cardNumber,
                  registeredByActorType: c.registeredByActorType as any,
                  registeredByActorId: c.registeredByActorId,
                  createdAt: toISO(c.createdAt),
                }));

                const otherCards = prev.playerCards.filter(
                  (pc) => pc.playerId !== profile.id
                );

                return {
                  ...prev,
                  playerCards: [...otherCards, ...dbCards],
                };
              });
            })
          );

          // DBの稼働可能日（PlayerAvailability）情報をモックストアに同期
          import("@/lib/actions/availability").then(({ getMyAvailabilities }) =>
            getMyAvailabilities(profile.id).then((avails) => {
              if (!avails) return;
              setStateRaw((prev) => {
                const dbAvails: any[] = [];
                for (const a of avails) {
                  for (const slot of a.timeSlots) {
                    dbAvails.push({
                      id: `${a.id}-${slot}`,
                      playerId: a.playerId,
                      countryId: a.countryId,
                      startDate: a.startDate,
                      endDate: a.endDate,
                      timeSlot: slot,
                      createdAt: a.createdAt,
                    });
                  }
                }

                const otherAvails = prev.availabilities.filter(
                  (av) => av.playerId !== profile.id
                );

                return {
                  ...prev,
                  availabilities: [...otherAvails, ...dbAvails],
                };
              });
            })
          );

          // DBのセッション（Sessions）情報をモックストアに同期
          import("@/lib/actions/sessions").then(({ getActiveSessionWithDetails, getPlayerSessionHistory }) => {
            Promise.all([
              getActiveSessionWithDetails(profile.id),
              getPlayerSessionHistory(profile.id, 30),
            ]).then(([activeSess, historySess]) => {
              setStateRaw((prev) => {
                const dbSessions: any[] = [];
                if (activeSess) {
                  dbSessions.push({
                    id: activeSess.id,
                    playerId: activeSess.playerId,
                    roomId: activeSess.roomId,
                    status: activeSess.status,
                    startedAt: activeSess.startedAt.toISOString(),
                    endedAt: activeSess.endedAt?.toISOString() ?? null,
                    totalPlayMinutes: activeSess.totalPlayMinutes ?? null,
                    totalBreakMinutes: activeSess.totalBreakMinutes ?? null,
                    endedByActorType: activeSess.endedByActorType ?? null,
                    endedByActorId: activeSess.endedByActorId ?? null,
                    currentTableId: activeSess.currentTableId ?? null,
                    currentRateLabel: activeSess.currentRateLabel ?? null,
                    currentRateAmountMinor: activeSess.currentRateAmountMinor ?? null,
                    currentCurrencyCode: activeSess.currentCurrencyCode ?? null,
                    currentSeatNo: activeSess.currentSeatNo ?? null,
                    createdAt: activeSess.createdAt.toISOString(),
                    updatedAt: activeSess.updatedAt.toISOString(),
                  });
                }
                for (const s of historySess || []) {
                  if (activeSess && s.id === activeSess.id) continue;
                  dbSessions.push({
                    id: s.id,
                    playerId: s.playerId,
                    roomId: s.roomId,
                    status: s.status,
                    startedAt: s.startedAt.toISOString(),
                    endedAt: s.endedAt?.toISOString() ?? null,
                    totalPlayMinutes: s.totalPlayMinutes ?? null,
                    totalBreakMinutes: s.totalBreakMinutes ?? null,
                    endedByActorType: s.endedByActorType ?? null,
                    endedByActorId: s.endedByActorId ?? null,
                    currentTableId: s.currentTableId ?? null,
                    currentRateLabel: s.currentRateLabel ?? null,
                    currentRateAmountMinor: s.currentRateAmountMinor ?? null,
                    currentCurrencyCode: s.currentCurrencyCode ?? null,
                    currentSeatNo: s.currentSeatNo ?? null,
                    createdAt: s.createdAt.toISOString(),
                    updatedAt: s.updatedAt.toISOString(),
                  });
                }

                const otherSessions = prev.sessions.filter(
                  (s) => s.playerId !== profile.id
                );

                return {
                  ...prev,
                  sessions: [...otherSessions, ...dbSessions],
                };
              });
            });
          });

          // DBの交換メニュー情報をモックストアに同期
          import("@/lib/actions/exchange").then(({ getExchangeMenus }) =>
            getExchangeMenus().then((menus) => {
              if (!menus) return;
              setStateRaw((prev) => {
                const dbMenus = menus.map((m) => ({
                  id: m.id,
                  name: m.name,
                  description: m.description ?? undefined,
                  pricePoints: m.pricePoints,
                  category: m.category as any,
                  status: m.status as any,
                  sortOrder: m.sortOrder,
                  updatedAt: toISO(m.updatedAt),
                }));
                return {
                  ...prev,
                  exchangeMenus: dbMenus,
                };
              });
            })
          );

          // DBの交換申請情報をモックストアに同期
          import("@/lib/actions/exchange").then(({ getMyExchangeRequests }) =>
            getMyExchangeRequests().then((reqs) => {
              if (!reqs) return;
              setStateRaw((prev) => {
                const dbReqs = reqs.map((r) => ({
                  id: r.id,
                  playerId: r.playerId,
                  menuId: r.menuId,
                  pointsUsed: r.pointsUsed,
                  status: r.status as any,
                  requestedAt: toISO(r.requestedAt),
                  processedAt: toISOOpt(r.processedAt),
                  processedByAdminId: r.processedByAdminId ?? undefined,
                  note: r.note ?? undefined,
                }));

                const otherReqs = prev.exchangeRequests.filter(
                  (er) => er.playerId !== profile.id
                );

                return {
                  ...prev,
                  exchangeRequests: [...otherReqs, ...dbReqs],
                };
              });
            })
          );

          // DBの未承認ポイント（事前配布プロモ）をモックストアに同期
          import("@/lib/actions/points").then(({ getMyUnapprovedAllocations }) =>
            getMyUnapprovedAllocations().then((allocations) => {
              if (!allocations) return;
              setStateRaw((prev) => {
                const dbAllocations = allocations.map((a) => ({
                  id: a.id,
                  playerId: a.playerId,
                  promotionId: a.promotionId,
                  totalPoints: a.totalPoints,
                  remainingPoints: a.remainingPoints,
                  pointsPerHour: a.pointsPerHour,
                  requiredHours: a.requiredHours,
                  completedHours: a.completedHours,
                  status: a.status as any,
                  createdAt: toISO(a.createdAt),
                  activatedAt: toISOOpt(a.activatedAt),
                }));

                const otherAllocations = (prev.unapprovedPointAllocations ?? []).filter(
                  (a) => a.playerId !== profile.id
                );

                return {
                  ...prev,
                  unapprovedPointAllocations: [...otherAllocations, ...dbAllocations],
                };
              });
            })
          );
        })
      );
    } else if (role === "admin") {
      setStateRaw((prev) => {
        if (prev.admins.some((a) => a.id === user.id)) return prev;
        return {
          ...prev,
          admins: [...prev.admins, {
            id: user.id,
            email: user.email ?? "",
            name: user.name ?? "",
            status: "active" as const,
            createdAt: new Date().toISOString(),
          }],
        };
      });
    } else if (role === "shop_staff") {
      setStateRaw((prev) => {
        if (prev.shopStaffs.some((s) => s.id === user.id)) return prev;
        return {
          ...prev,
          shopStaffs: [...prev.shopStaffs, {
            id: user.id,
            email: user.email ?? "",
            name: user.name ?? "",
            roomId: user.scopeId ?? "",
            mustChangePassword: false,
            status: "active" as const,
            createdAt: new Date().toISOString(),
          }],
        };
      });
    }
  }, [session]);

  useEffect(() => {
    const loaded = loadFromStorage();
    if (loaded) setStateRaw(loaded);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) saveToStorage(state);
  }, [state, hydrated]);

  // 関数は useCallback で参照安定化（H-1）
  const setState = useCallback<MockStoreContextValue["setState"]>((updater) => {
    setStateRaw((prev) => updater(prev));
  }, []);

  const resetAll = useCallback(() => {
    setStateRaw(buildSeed());
    if (typeof window !== "undefined") window.localStorage.removeItem(STORAGE_KEY);
  }, []);

  const signInAs = useCallback<MockStoreContextValue["signInAs"]>((auth) => {
    setStateRaw((prev) => ({ ...prev, auth }));
  }, []);

  const signOut = useCallback(() => {
    setStateRaw((prev) => ({ ...prev, auth: { role: null } }));
  }, []);

  const value = useMemo(
    () => ({ state, setState, resetAll, signInAs, signOut }),
    [state, setState, resetAll, signInAs, signOut]
  );

  return <MockStoreContext.Provider value={value}>{children}</MockStoreContext.Provider>;
}

export function useMockStore(): MockStoreContextValue {
  const ctx = useContext(MockStoreContext);
  if (!ctx) throw new Error("useMockStore must be used within MockStoreProvider");
  return ctx;
}
