export type MovementPageSize = 25 | 50 | 100;

export type MovementPageInput = {
  query?: string;
  page: number;
  pageSize: MovementPageSize;
};

export type MovementLocation = {
  tableId: string | null;
  tableName: string | null;
  rateLabel: string | null;
  rateAmountMinor: number | null;
  currencyCode: string | null;
};

export type MovementItem = {
  event: {
    id: string;
    eventType: string;
    occurredAt: string;
    createdAt: string;
  };
  session: { id: string };
  player: {
    id: string;
    screenName: string;
    realNameAlpha: string;
    email: string;
  };
  room: { id: string; name: string };
  /** 店舗の国のタイムゾーン（IANA）。日時は店舗の現地時刻で表示する。 */
  roomTimezone: string | null;
  from: MovementLocation | null;
  to: MovementLocation;
  actor: { type: string; id: string };
};

export type MovementPage = {
  items: MovementItem[];
  total: number;
  page: number;
  pageSize: MovementPageSize;
  totalPages: number;
};

export type MovementTransferRow = {
  id: string;
  sessionId: string;
  eventType: string;
  occurredAt: Date;
  createdAt: Date;
  tableId: string | null;
  rateLabel: string | null;
  rateAmountMinor: number | null;
  currencyCode: string | null;
  performedByActorType: string;
  performedByActorId: string;
  session: {
    id: string;
    player: {
      id: string;
      screenName: string;
      realNameAlpha: string;
      email: string;
    };
    room: { id: string; name: string; country?: { timezone: string } | null };
  };
};

export type MovementSessionEventRow = {
  id: string;
  sessionId: string;
  occurredAt: Date;
  createdAt: Date;
  tableId: string | null;
  rateLabel: string | null;
  rateAmountMinor: number | null;
  currencyCode: string | null;
};

export type MovementTableRow = { id: string; name: string };

type MovementWhere = {
  eventType: "transfer";
  session?: {
    OR: Array<
      | { player: { screenName: { contains: string; mode: "insensitive" } } }
      | { player: { realNameAlpha: { contains: string; mode: "insensitive" } } }
      | { player: { email: { contains: string; mode: "insensitive" } } }
      | { room: { name: { contains: string; mode: "insensitive" } } }
    >;
  };
};

export type MovementRepository = {
  countTransfers: (args: { where: MovementWhere }) => Promise<number>;
  findTransfers: (args: {
    where: MovementWhere;
    select: Record<string, unknown>;
    orderBy: Array<Record<string, "desc">>;
    skip: number;
    take: number;
  }) => Promise<MovementTransferRow[]>;
  findSessionEvents: (args: {
    where: { sessionId: { in: string[] } };
    select: Record<string, boolean>;
    orderBy: Array<Record<string, "asc">>;
  }) => Promise<MovementSessionEventRow[]>;
  findTables: (args: {
    where: { id: { in: string[] } };
    select: { id: true; name: true };
  }) => Promise<MovementTableRow[]>;
};

const transferSelect = {
  id: true,
  sessionId: true,
  eventType: true,
  occurredAt: true,
  createdAt: true,
  tableId: true,
  rateLabel: true,
  rateAmountMinor: true,
  currencyCode: true,
  performedByActorType: true,
  performedByActorId: true,
  session: {
    select: {
      id: true,
      player: {
        select: {
          id: true,
          screenName: true,
          realNameAlpha: true,
          email: true,
        },
      },
      room: { select: { id: true, name: true, country: { select: { timezone: true } } } },
    },
  },
};

const sessionEventSelect = {
  id: true,
  sessionId: true,
  occurredAt: true,
  createdAt: true,
  tableId: true,
  rateLabel: true,
  rateAmountMinor: true,
  currencyCode: true,
};

function movementWhere(query?: string): MovementWhere {
  const keyword = query?.trim();
  if (!keyword) return { eventType: "transfer" };
  const search = { contains: keyword, mode: "insensitive" as const };
  return {
    eventType: "transfer",
    session: {
      OR: [
        { player: { screenName: search } },
        { player: { realNameAlpha: search } },
        { player: { email: search } },
        { room: { name: search } },
      ],
    },
  };
}

function location(
  row: Pick<
    MovementSessionEventRow,
    "tableId" | "rateLabel" | "rateAmountMinor" | "currencyCode"
  >,
  tableNames: Map<string, string>,
): MovementLocation {
  return {
    tableId: row.tableId,
    tableName: row.tableId ? (tableNames.get(row.tableId) ?? null) : null,
    rateLabel: row.rateLabel,
    rateAmountMinor: row.rateAmountMinor,
    currencyCode: row.currencyCode,
  };
}

export async function loadMovementPage(
  input: MovementPageInput,
  repository: MovementRepository,
): Promise<MovementPage> {
  const where = movementWhere(input.query);
  const total = await repository.countTransfers({ where });
  const totalPages = Math.max(1, Math.ceil(total / input.pageSize));
  const page = Math.min(input.page, totalPages);
  const transfers = await repository.findTransfers({
    where,
    select: transferSelect,
    orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * input.pageSize,
    take: input.pageSize,
  });

  if (transfers.length === 0) {
    return { items: [], total, page, pageSize: input.pageSize, totalPages };
  }

  const sessionIds = [...new Set(transfers.map((row) => row.sessionId))];
  const events = await repository.findSessionEvents({
    where: { sessionId: { in: sessionIds } },
    select: sessionEventSelect,
    orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
  const eventsBySession = new Map<string, MovementSessionEventRow[]>();
  for (const row of events) {
    const sessionEvents = eventsBySession.get(row.sessionId) ?? [];
    sessionEvents.push(row);
    eventsBySession.set(row.sessionId, sessionEvents);
  }

  const priorByTransfer = new Map<string, MovementSessionEventRow | null>();
  for (const transfer of transfers) {
    const sessionEvents = eventsBySession.get(transfer.sessionId) ?? [];
    const transferIndex = sessionEvents.findIndex((row) => row.id === transfer.id);
    let prior: MovementSessionEventRow | null = null;
    for (let index = transferIndex - 1; index >= 0; index -= 1) {
      if (sessionEvents[index].tableId !== null) {
        prior = sessionEvents[index];
        break;
      }
    }
    priorByTransfer.set(transfer.id, prior);
  }

  const tableIds = new Set<string>();
  for (const transfer of transfers) {
    const prior = priorByTransfer.get(transfer.id);
    if (prior?.tableId) tableIds.add(prior.tableId);
    if (transfer.tableId) tableIds.add(transfer.tableId);
  }
  const tables = await repository.findTables({
    where: { id: { in: [...tableIds] } },
    select: { id: true, name: true },
  });
  const tableNames = new Map(tables.map((table) => [table.id, table.name]));

  const items = transfers.map((row): MovementItem => {
    const prior = priorByTransfer.get(row.id) ?? null;
    return {
      event: {
        id: row.id,
        eventType: row.eventType,
        occurredAt: row.occurredAt.toISOString(),
        createdAt: row.createdAt.toISOString(),
      },
      session: { id: row.session.id },
      player: row.session.player,
      room: { id: row.session.room.id, name: row.session.room.name },
      roomTimezone: row.session.room.country?.timezone ?? null,
      from: prior ? location(prior, tableNames) : null,
      to: location(row, tableNames),
      actor: {
        type: row.performedByActorType,
        id: row.performedByActorId,
      },
    };
  });

  return { items, total, page, pageSize: input.pageSize, totalPages };
}

export type MovementRequestState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
};

export type MovementRequestController<T> = {
  start: () => Promise<MovementRequestState<T>>;
  retry: () => Promise<MovementRequestState<T>>;
  stop: () => void;
  getState: () => MovementRequestState<T>;
};

const LOAD_ERROR = "移動履歴を取得できませんでした。もう一度お試しください。";

export function createMovementRequestController<T>({
  initialData,
  load: loadData,
  onState,
}: {
  initialData: T | null;
  load: () => Promise<T>;
  onState: (state: MovementRequestState<T>) => void;
}): MovementRequestController<T> {
  let active = false;
  let requestId = 0;
  let inFlight: Promise<MovementRequestState<T>> | null = null;
  let state: MovementRequestState<T> = {
    data: initialData,
    loading: false,
    error: null,
  };

  const emit = (next: MovementRequestState<T>) => {
    state = next;
    onState(state);
  };

  const load = () => {
    if (!active) return Promise.resolve(state);
    if (inFlight) return inFlight;
    const currentRequest = ++requestId;
    emit({ ...state, loading: true, error: null });
    let tracked: Promise<MovementRequestState<T>>;
    tracked = Promise.resolve()
      .then(loadData)
      .then((data) => {
        if (active && currentRequest === requestId) {
          emit({ data, loading: false, error: null });
        }
        return state;
      })
      .catch(() => {
        if (active && currentRequest === requestId) {
          emit({ ...state, loading: false, error: LOAD_ERROR });
        }
        return state;
      })
      .finally(() => {
        if (inFlight === tracked) inFlight = null;
      });
    inFlight = tracked;
    return tracked;
  };

  return {
    start() {
      if (active) return inFlight ?? Promise.resolve(state);
      active = true;
      return load();
    },
    retry: load,
    stop() {
      active = false;
      requestId += 1;
    },
    getState: () => state,
  };
}
