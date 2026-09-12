import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { resolve } from "node:path";
import type { Duplex } from "node:stream";
import { pathToFileURL } from "node:url";

import next from "next";

import { disconnectDatabase as disconnectProductionDatabase } from "./src/lib/db";

const HOSTNAME = "0.0.0.0";
const DEFAULT_PORT = 3000;
const PORT_ERROR = "PORT must be an integer between 1 and 65535";
const START_ERROR = "Server failed to start";
type ShutdownSignal = "SIGINT" | "SIGTERM";

export type NextApplication = {
  prepare(): Promise<void>;
  close(): Promise<void>;
  getRequestHandler(): (
    request: IncomingMessage,
    response: ServerResponse,
  ) => Promise<void>;
};

type SignalTarget = {
  on(signal: ShutdownSignal, listener: () => void): unknown;
  off(signal: ShutdownSignal, listener: () => void): unknown;
};

export type ServerRuntime = {
  env: { PORT: string | undefined };
  signals: SignalTarget;
  logger: {
    log(message: string): void;
    error(message: string, detail?: unknown): void;
  };
  setExitCode(code: number): void;
};

type StartServerOptions = {
  nextFactory?: (options: {
    dev: boolean;
    hostname: string;
    port: number;
  }) => NextApplication;
  createHttpServer?: typeof createServer;
  disconnectDatabase?: () => Promise<void>;
  runtime?: ServerRuntime;
};

export type RunningServer = {
  server: Server;
  port: number;
  shutdown(): Promise<void>;
};

const productionRuntime: ServerRuntime = {
  env: { PORT: process.env.PORT },
  signals: process,
  logger: console,
  setExitCode(code) {
    process.exitCode = code;
  },
};

export function parsePort(value: string | undefined): number {
  if (value === undefined) return DEFAULT_PORT;
  if (!/^[1-9]\d*$/.test(value)) throw new Error(PORT_ERROR);

  const port = Number(value);
  if (!Number.isSafeInteger(port) || port > 65_535) {
    throw new Error(PORT_ERROR);
  }
  return port;
}

function listen(server: Server, port: number): Promise<void> {
  return new Promise((resolveListen, rejectListen) => {
    const cleanup = () => {
      server.off("error", onError);
      server.off("listening", onListening);
    };
    const onError = (error: Error) => {
      cleanup();
      rejectListen(error);
    };
    const onListening = () => {
      cleanup();
      resolveListen();
    };

    server.once("error", onError);
    server.once("listening", onListening);
    try {
      server.listen(port, HOSTNAME);
    } catch (error) {
      cleanup();
      rejectListen(error);
    }
  });
}

function closeHttpServer(server: Server): Promise<void> {
  return new Promise((resolveClose, rejectClose) => {
    try {
      server.close((error) => {
        if (error) rejectClose(error);
        else resolveClose();
      });
    } catch (error) {
      rejectClose(error);
    }
  });
}

async function cleanupFailedStart(
  app: NextApplication | undefined,
  disconnectDatabase: () => Promise<void>,
  runtime: ServerRuntime,
): Promise<void> {
  if (app) {
    try {
      await app.close();
    } catch {
      runtime.logger.error("[server-shutdown] next close failed");
      return;
    }
  }

  try {
    await disconnectDatabase();
  } catch {
    runtime.logger.error("[server-shutdown] database disconnect failed");
  }
}

export async function startServer(
  options: StartServerOptions = {},
): Promise<RunningServer> {
  const runtime = options.runtime ?? productionRuntime;
  const nextFactory = options.nextFactory ?? next;
  const createHttpServer = options.createHttpServer ?? createServer;
  const disconnectDatabase =
    options.disconnectDatabase ?? disconnectProductionDatabase;
  let app: NextApplication | undefined;
  let port: number;
  let server: Server;
  let shutdownStarted = false;
  let upgradeObserverRegistered = false;
  const upgradedSockets = new Set<Duplex>();
  const observeUpgrade = (_request: IncomingMessage, socket: Duplex) => {
    if (shutdownStarted) {
      socket.destroy();
      return;
    }

    upgradedSockets.add(socket);
    socket.once("close", () => upgradedSockets.delete(socket));
  };

  try {
    port = parsePort(runtime.env.PORT);
    app = nextFactory({
      dev: false,
      hostname: HOSTNAME,
      port,
    });
    await app.prepare();
    // Next's request wrapper owns upgrade dispatch. The observer registered
    // after this synchronous setup tracks sockets without invoking a handler.
    const requestHandler = app.getRequestHandler();
    server = createHttpServer((request, response) => {
      void Promise.resolve()
        .then(() => {
          try {
            return requestHandler(request, response);
          } finally {
            if (!upgradeObserverRegistered) {
              server.on("upgrade", observeUpgrade);
              upgradeObserverRegistered = true;
            }
          }
        })
        .catch((error: unknown) => {
          runtime.logger.error("[server-request] failed", errorSummary(error));
          if (!response.headersSent) response.statusCode = 500;
          if (!response.writableEnded) response.end();
        });
    });
    await listen(server, port);
  } catch (error) {
    runtime.logger.error("[server-start] failed", errorSummary(error));
    runtime.setExitCode(1);
    await cleanupFailedStart(app, disconnectDatabase, runtime);
    throw new Error(START_ERROR);
  }

  let shutdownPromise: Promise<void> | undefined;
  const shutdown = (): Promise<void> => {
    shutdownPromise ??= (async () => {
      const httpClosePromise = closeHttpServer(server);
      shutdownStarted = true;
      for (const socket of upgradedSockets) socket.destroy();

      try {
        await httpClosePromise;
      } catch {
        runtime.logger.error("[server-shutdown] http close failed");
        runtime.setExitCode(1);
        return;
      }

      try {
        await app.close();
      } catch {
        runtime.logger.error("[server-shutdown] next close failed");
        runtime.setExitCode(1);
        return;
      }

      try {
        await disconnectDatabase();
      } catch {
        runtime.logger.error("[server-shutdown] database disconnect failed");
        runtime.setExitCode(1);
        return;
      }

      runtime.logger.log("[server-shutdown] complete");
      runtime.setExitCode(0);
    })().finally(() => {
      runtime.signals.off("SIGTERM", signalHandler);
      runtime.signals.off("SIGINT", signalHandler);
    });
    return shutdownPromise;
  };
  const signalHandler = () => {
    void shutdown();
  };

  runtime.signals.on("SIGTERM", signalHandler);
  runtime.signals.on("SIGINT", signalHandler);

  return { server, port, shutdown };
}

function isMainModule(): boolean {
  const entryPoint = process.argv[1];
  return Boolean(
    entryPoint && pathToFileURL(resolve(entryPoint)).href === import.meta.url,
  );
}

if (isMainModule()) {
  void startServer().catch(() => undefined);
}

// リクエスト本文は含めず、原因調査に必要な属性だけを残す。
function errorSummary(error: unknown) {
  if (!(error instanceof Error)) return { value: String(error) };
  const { code } = error as { code?: unknown };
  return { name: error.name, code, message: error.message, stack: error.stack };
}
