export type AdminPointPollingState<T> = {
  data: T;
  error: string | null;
  loading: boolean;
};

export type AdminPointPollingController<T> = {
  start: () => Promise<AdminPointPollingState<T>>;
  retry: () => Promise<AdminPointPollingState<T>>;
  load: () => Promise<AdminPointPollingState<T>>;
  stop: () => void;
  getState: () => AdminPointPollingState<T>;
};

const LOAD_ERROR = "ポイント申請を取得できませんでした。もう一度お試しください。";

export function createAdminPointPollingController<T>({
  initialData,
  load: loadData,
  onState,
  intervalMs = 30_000,
  setTimer = (callback, delay) => setInterval(callback, delay),
  clearTimer = (timer) => clearInterval(timer as ReturnType<typeof setInterval>),
}: {
  initialData: T;
  load: () => Promise<T>;
  onState: (state: AdminPointPollingState<T>) => void;
  intervalMs?: number;
  setTimer?: (callback: () => void, delay: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}): AdminPointPollingController<T> {
  let active = false;
  let timer: unknown;
  let inFlight: Promise<AdminPointPollingState<T>> | null = null;
  let state: AdminPointPollingState<T> = {
    data: initialData,
    error: null,
    loading: false,
  };

  const emit = (next: AdminPointPollingState<T>) => {
    state = next;
    onState(state);
  };

  const load = () => {
    if (!active) return Promise.resolve(state);
    if (inFlight) return inFlight;

    emit({ ...state, loading: true });
    const request = Promise.resolve().then(loadData);
    let tracked: Promise<AdminPointPollingState<T>>;
    tracked = request
      .then((data) => {
        if (active) emit({ data, error: null, loading: false });
        return state;
      })
      .catch(() => {
        if (active) emit({ ...state, error: LOAD_ERROR, loading: false });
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
      timer = setTimer(() => {
        void load();
      }, intervalMs);
      return load();
    },
    retry: load,
    load,
    stop() {
      if (!active) return;
      active = false;
      clearTimer(timer);
    },
    getState: () => state,
  };
}
