export const SHOP_STAFF_LOAD_ERROR =
  "店舗アカウント一覧の取得に失敗しました。もう一度お試しください。";

type LoadStatus = "loading" | "ready" | "error";

export type ShopStaffLoadSnapshot<Staff, Room> = {
  status: LoadStatus;
  staffs: Staff[];
  rooms: Room[];
  error: string | null;
};

type LoadActions<Staff, Room> = {
  getStaffs: () => Promise<Staff[]>;
  getRooms: () => Promise<Room[]>;
};

type SharedLoad = Promise<[unknown[], unknown[]]>;

const sharedLoads = new WeakMap<
  LoadActions<unknown, unknown>["getStaffs"],
  WeakMap<LoadActions<unknown, unknown>["getRooms"], SharedLoad>
>();

function sharedLoad<Staff, Room>(
  actions: LoadActions<Staff, Room>,
): Promise<[Staff[], Room[]]> {
  const staffKey = actions.getStaffs as LoadActions<unknown, unknown>["getStaffs"];
  const roomKey = actions.getRooms as LoadActions<unknown, unknown>["getRooms"];
  let roomLoads = sharedLoads.get(staffKey);
  if (!roomLoads) {
    roomLoads = new WeakMap();
    sharedLoads.set(staffKey, roomLoads);
  }

  const existing = roomLoads.get(roomKey);
  if (existing) return existing as Promise<[Staff[], Room[]]>;

  let request: Promise<[Staff[], Room[]]>;
  try {
    request = Promise.all([actions.getStaffs(), actions.getRooms()]);
  } catch (error) {
    request = Promise.reject(error);
  }
  roomLoads.set(roomKey, request as SharedLoad);
  const clear = () => {
    if (roomLoads?.get(roomKey) === request) roomLoads.delete(roomKey);
  };
  void request.then(clear, clear);
  return request;
}

export function createShopStaffDataLoader<Staff, Room>(
  actions: LoadActions<Staff, Room>,
) {
  let snapshot: ShopStaffLoadSnapshot<Staff, Room> = {
    status: "loading",
    staffs: [],
    rooms: [],
    error: null,
  };
  let currentLoad: Promise<void> | null = null;
  const listeners = new Set<
    (next: ShopStaffLoadSnapshot<Staff, Room>) => void
  >();

  function publish(next: ShopStaffLoadSnapshot<Staff, Room>) {
    snapshot = next;
    for (const listener of listeners) {
      try {
        listener(next);
      } catch {
        // One consumer must not prevent other mounted consumers from updating.
      }
    }
  }

  // force=true は「作成直後の再取得」用。実行中の古いロードに相乗りすると
  // 新規スタッフが一覧に出ないまま成功表示になる。
  function load(force = false): Promise<void> {
    if (currentLoad && !force) return currentLoad;

    publish({ ...snapshot, status: "loading", error: null });
    currentLoad = (force
      ? Promise.all([actions.getStaffs(), actions.getRooms()])
      : sharedLoad(actions))
      .then(([staffs, rooms]) => {
        publish({ status: "ready", staffs, rooms, error: null });
      })
      .catch((error: unknown) => {
        publish({ ...snapshot, status: "error", error: SHOP_STAFF_LOAD_ERROR });
        throw error;
      })
      .finally(() => {
        currentLoad = null;
      });
    return currentLoad;
  }

  return {
    getSnapshot: () => snapshot,
    load,
    subscribe(listener: (next: ShopStaffLoadSnapshot<Staff, Room>) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function selectShopStaffRoomId<Room extends { id: string }>(
  currentRoomId: string,
  rooms: Room[],
): string {
  return currentRoomId || rooms[0]?.id || "";
}

type CreateResponse<Data> =
  | { success: true; data: Data }
  | { success: false; error: string };

type CreationResult<Data> =
  | { created: false; error: string }
  | {
      created: true;
      data: Data;
      refreshFailed: boolean;
      refreshError?: string;
    };

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export async function runShopStaffCreation<Data>(options: {
  create: () => Promise<CreateResponse<Data>>;
  refresh: () => Promise<void>;
}): Promise<CreationResult<Data>> {
  let result: CreateResponse<Data>;
  try {
    result = await options.create();
  } catch {
    return { created: false, error: "作成に失敗しました" };
  }

  if (!result.success) return { created: false, error: result.error };

  try {
    await options.refresh();
    return { created: true, data: result.data, refreshFailed: false };
  } catch (error) {
    return {
      created: true,
      data: result.data,
      refreshFailed: true,
      refreshError: errorMessage(error, "一覧の再読み込みに失敗しました"),
    };
  }
}
