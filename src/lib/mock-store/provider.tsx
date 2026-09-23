"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSession } from "next-auth/react";
import type { AuthState, MockState, Session } from "./types";
import { buildSeed } from "./seed";
import { fetchJson } from "@/lib/api/fetch-json";
import type { PlayerBootstrapData, PlayerProfileData } from "@/lib/player/bootstrap-data";

const STORAGE_KEY = "poker-rakeback-mock-v3";
type Principal = Exclude<AuthState, { role: null }>;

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
  prepareForNavigation: () => void;
};

type BackgroundSyncTask = () => Promise<unknown>;

async function runBackgroundSyncTasks(
  tasks: BackgroundSyncTask[],
  isCurrent: () => boolean,
) {
  await Promise.all(tasks.map((task) =>
    isCurrent() ? task().catch(() => undefined) : Promise.resolve()
  ));
}

const MockStoreContext = createContext<MockStoreContextValue | null>(null);

function principalFromUser(user: unknown): Principal | null {
  if (!user || typeof user !== "object") return null;
  const candidate = user as { id?: unknown; role?: unknown; scopeId?: unknown };
  if (typeof candidate.id !== "string" || candidate.id.length === 0) return null;
  if (candidate.role === "player") return { role: "player", playerId: candidate.id };
  if (candidate.role === "admin") return { role: "admin", adminId: candidate.id };
  if (
    candidate.role === "shop_staff" &&
    typeof candidate.scopeId === "string" &&
    candidate.scopeId.length > 0
  ) {
    return {
      role: "shop_staff",
      staffId: candidate.id,
      roomId: candidate.scopeId,
    };
  }
  return null;
}

function authMatches(auth: unknown, principal: Principal): boolean {
  if (!auth || typeof auth !== "object") return false;
  const candidate = auth as Partial<Principal> & { role?: unknown };
  if (candidate.role !== principal.role) return false;
  if (principal.role === "player") {
    return candidate.role === "player" && candidate.playerId === principal.playerId;
  }
  if (principal.role === "admin") {
    return candidate.role === "admin" && candidate.adminId === principal.adminId;
  }
  return candidate.role === "shop_staff" &&
    candidate.staffId === principal.staffId &&
    candidate.roomId === principal.roomId;
}

function freshState(principal?: Principal): MockState {
  return { ...buildSeed(), auth: principal ?? { role: null } };
}

function isMockState(value: unknown): value is MockState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return Object.keys(buildSeed()).every((key) =>
    key === "auth" ||
    (key === "kycVerifications" && candidate[key] === undefined) ||
    Array.isArray(candidate[key])
  );
}

function loadFromStorage(principal: Principal): {
  state: MockState | null;
  invalid: boolean;
} {
  if (typeof window === "undefined") return { state: null, invalid: false };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { state: null, invalid: false };
    const parsed = JSON.parse(raw) as unknown;
    if (!isMockState(parsed) || !authMatches(parsed.auth, principal)) {
      return { state: null, invalid: true };
    }
    // マイグレーション: 新しいフィールドが欠けている場合はデフォルト値を補完
    if (!parsed.kycVerifications) {
      return { state: { ...parsed, kycVerifications: [] }, invalid: false };
    }
    return { state: parsed, invalid: false };
  } catch {
    return { state: null, invalid: true };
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
  const [state, setStateRaw] = useState<MockState>(() => freshState());
  const [syncEpoch, setSyncEpoch] = useState(0);
  const generationRef = useRef(0);
  const principalRef = useRef<Principal | null>(null);
  const persistenceReadyRef = useRef(false);
  const syncControllerRef = useRef<AbortController | null>(null);
  const navigationPendingRef = useRef(false);

  // Sync NextAuth session → mock store auth + fetch real data from DB
  const { data: session, status } = useSession();
  const user = session?.user as {
    id?: string;
    email?: string;
    name?: string;
    role?: string;
    scopeId?: string;
  } | undefined;

  const eraseLocalState = useCallback(() => {
    generationRef.current += 1;
    persistenceReadyRef.current = false;
    principalRef.current = null;
    setStateRaw(freshState());
    if (typeof window !== "undefined") window.localStorage.removeItem(STORAGE_KEY);
  }, []);

  const prepareForNavigation = useCallback(() => {
    navigationPendingRef.current = true;
    generationRef.current += 1;
    persistenceReadyRef.current = false;
    syncControllerRef.current?.abort();
    syncControllerRef.current = null;
  }, []);

  useEffect(() => {
    const resumeRestoredDocument = (event: PageTransitionEvent) => {
      if (!event.persisted || !navigationPendingRef.current) return;
      navigationPendingRef.current = false;
      setSyncEpoch((epoch) => epoch + 1);
    };
    window.addEventListener("pageshow", resumeRestoredDocument);
    return () => window.removeEventListener("pageshow", resumeRestoredDocument);
  }, []);

  useEffect(() => {
    if (navigationPendingRef.current) return;
    if (status === "loading") {
      generationRef.current += 1;
      persistenceReadyRef.current = false;
      principalRef.current = null;
      setStateRaw(freshState());
      return;
    }

    const principal = status === "authenticated" ? principalFromUser(user) : null;
    if (!principal) {
      eraseLocalState();
      return;
    }
    if (!user) return;

    const generation = generationRef.current + 1;
    generationRef.current = generation;
    persistenceReadyRef.current = false;
    principalRef.current = principal;

    const loaded = loadFromStorage(principal);
    if (loaded.invalid && typeof window !== "undefined") {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    setStateRaw(loaded.state ?? freshState(principal));
    persistenceReadyRef.current = true;

    const isCurrent = () =>
      generationRef.current === generation &&
      principalRef.current !== null &&
      authMatches(principalRef.current, principal);
    const commit = (updater: (prev: MockState) => MockState) => {
      if (!isCurrent()) return;
      setStateRaw((prev) =>
        isCurrent() && authMatches(prev.auth, principal) ? updater(prev) : prev
      );
    };

    const role = principal.role;
    const controller = new AbortController();
    syncControllerRef.current = controller;

    // Set auth state immediately
    commit((prev) => ({ ...prev, auth: principal }));

    // Fetch full profile from DB and merge into mock store
    if (role === "player") {
      const bootstrap = fetchJson<PlayerBootstrapData>("/api/player/bootstrap", {
        cache: "no-store",
        signal: controller.signal,
      });
      // プロフィールの取得を待たずに開始し、失敗は各同期タスクでも処理する。
      void bootstrap.catch((error: unknown) => {
        if (!controller.signal.aborted) console.error("[mock-store] background sync", error);
      });
      fetchJson<PlayerProfileData>("/api/player/bootstrap?section=profile", {
        cache: "no-store",
        signal: controller.signal,
      }).then((profile) => {
          if (!profile || profile.id !== principal.playerId || !isCurrent()) return;
          commit((prev) => {
            const exists = prev.players.some((p) => p.id === profile.id);
            const playerData = {
              id: profile.id,
              // 代行型はメール未設定になり得るが、ログイン中の本人プレイヤーは常にメールを持つ。
              email: profile.email ?? "",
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
          const syncTasks: BackgroundSyncTask[] = [];

          // DBのポイント履歴もモックストアに同期
          syncTasks.push(async () => {
            const history = (await bootstrap).pointHistory;
              if (!history) return;
              commit((prev) => {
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
          });

          // DBのプロモ申請・店舗承認情報をモックストアに同期
          syncTasks.push(() => fetchJson<{ application?: any }>("/api/promo/me", { cache: "no-store", signal: controller.signal })
            .then((data) => {
              if (data?.application) {
                const app = data.application;
                commit((prev) => {
                  const existsApp = prev.promoApplications.some((a) => a.id === app.id);
                  const newApps = existsApp
                    ? prev.promoApplications.map((a) =>
                        a.id === app.id
                          ? {
                              ...a,
                              promotionId: app.promotionId ?? undefined,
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
                          promotionId: app.promotionId ?? undefined,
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
          );

          // DBのプレイヤーズカード情報をモックストアに同期
          syncTasks.push(async () => {
            const cards = (await bootstrap).playerCards;
              if (!cards) return;
              commit((prev) => {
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
          });

          // DBの稼働可能日（PlayerAvailability）情報をモックストアに同期
          syncTasks.push(async () => {
            const avails = (await bootstrap).availabilities;
              if (!avails) return;
              commit((prev) => {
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
          });

          // DBのセッション（Sessions）情報をモックストアに同期
          syncTasks.push(async () => {
            const dbSessions: Session[] | null = (await bootstrap).sessions;
            if (dbSessions === null) return;
            commit((prev) => ({
              ...prev,
              sessions: [
                ...prev.sessions.filter((s) => s.playerId !== profile.id),
                ...dbSessions,
              ],
            }));
          });

          // DBの交換メニュー情報をモックストアに同期
          syncTasks.push(async () => {
            const menus = (await bootstrap).exchangeMenus;
              if (!menus) return;
              commit((prev) => {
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
          });

          // DBの交換申請情報をモックストアに同期
          syncTasks.push(async () => {
            const reqs = (await bootstrap).exchangeRequests;
              if (!reqs) return;
              commit((prev) => {
                const dbReqs = reqs.map((r) => ({
                  id: r.id,
                  playerId: r.playerId,
                  menuId: r.menuId,
                  pointsUsed: r.pointsUsed,
                  status: r.status as any,
                  verificationCode: r.verificationCode ?? undefined,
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
          });

          // DBの未承認ポイント（事前配布プロモ）をモックストアに同期
          syncTasks.push(async () => {
            const allocations = (await bootstrap).unapprovedAllocations;
              if (!allocations) return;
              commit((prev) => {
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
          });

          return runBackgroundSyncTasks(syncTasks, isCurrent);
      }).catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error("[mock-store] provider sync", error);
      });
    } else if (role === "admin") {
      const adminId = principal.adminId;
      commit((prev) => {
        if (prev.admins.some((a) => a.id === adminId)) return prev;
        return {
          ...prev,
          admins: [...prev.admins, {
            id: adminId,
            email: user.email ?? "",
            name: user.name ?? "",
            status: "active" as const,
            createdAt: new Date().toISOString(),
          }],
        };
      });
    } else if (role === "shop_staff") {
      const { staffId, roomId } = principal;
      commit((prev) => {
        if (prev.shopStaffs.some((s) => s.id === staffId)) return prev;
        return {
          ...prev,
          shopStaffs: [...prev.shopStaffs, {
            id: staffId,
            email: user.email ?? "",
            name: user.name ?? "",
            roomId,
            mustChangePassword: false,
            status: "active" as const,
            createdAt: new Date().toISOString(),
          }],
        };
      });
    }
    return () => {
      controller.abort();
      if (syncControllerRef.current === controller) syncControllerRef.current = null;
      if (generationRef.current !== generation) return;
      generationRef.current += 1;
      persistenceReadyRef.current = false;
      principalRef.current = null;
    };
  }, [
    eraseLocalState,
    syncEpoch,
    status,
    user?.email,
    user?.id,
    user?.name,
    user?.role,
    user?.scopeId,
  ]);

  useEffect(() => {
    const principal = principalRef.current;
    if (
      !persistenceReadyRef.current ||
      !principal ||
      !authMatches(state.auth, principal)
    ) return;
    saveToStorage(state);
  }, [state]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY && event.newValue === null) eraseLocalState();
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [eraseLocalState]);

  // 関数は useCallback で参照安定化（H-1）
  const setState = useCallback<MockStoreContextValue["setState"]>((updater) => {
    setStateRaw((prev) => {
      const principal = principalRef.current;
      return persistenceReadyRef.current && principal && authMatches(prev.auth, principal)
        ? updater(prev)
        : prev;
    });
  }, []);

  const resetAll = eraseLocalState;

  const signInAs = useCallback<MockStoreContextValue["signInAs"]>((auth) => {
    const principal = principalRef.current;
    if (!principal || !authMatches(auth, principal)) return;
    setStateRaw((prev) => ({ ...prev, auth: principal }));
  }, []);

  const livePrincipal = status === "authenticated" ? principalFromUser(user) : null;
  const visibleState = livePrincipal && authMatches(state.auth, livePrincipal)
    ? state
    : freshState();

  const value = useMemo(
    () => ({ state: visibleState, setState, resetAll, signInAs, prepareForNavigation }),
    [visibleState, setState, resetAll, signInAs, prepareForNavigation]
  );

  return <MockStoreContext.Provider value={value}>{children}</MockStoreContext.Provider>;
}

export function useMockStore(): MockStoreContextValue {
  const ctx = useContext(MockStoreContext);
  if (!ctx) throw new Error("useMockStore must be used within MockStoreProvider");
  return ctx;
}
