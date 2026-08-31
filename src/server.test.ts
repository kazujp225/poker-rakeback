import { EventEmitter } from "node:events";
import {
  createServer as createNodeServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { request } from "node:http";
import { connect } from "node:net";
import { PassThrough } from "node:stream";
import { spawn } from "node:child_process";
import { afterEach, describe, expect, test, vi } from "vitest";

import {
  parsePort,
  startServer,
  type NextApplication,
  type ServerRuntime,
} from "../server";

type Deferred = {
  promise: Promise<void>;
  resolve: () => void;
};

function deferred(): Deferred {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function withTimeout<T>(promise: Promise<T>, milliseconds: number): Promise<T> {
  let timeout: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(
      () => reject(new Error("Child process did not close in time")),
      milliseconds,
    );
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

function createRuntime(port: number) {
  const signals = new EventEmitter();
  const logs: string[] = [];
  const errors: string[] = [];
  const exitCodes: number[] = [];
  const runtime: ServerRuntime = {
    env: { PORT: String(port) },
    signals,
    logger: {
      log: (message) => logs.push(message),
      error: (message) => errors.push(message),
    },
    setExitCode: (code) => exitCodes.push(code),
  };
  return { runtime, signals, logs, errors, exitCodes };
}

function createApp(
  overrides: Partial<NextApplication> = {},
): NextApplication {
  return {
    prepare: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    getRequestHandler: vi.fn(() => async (
      _request: IncomingMessage,
      response: ServerResponse,
    ) => {
      response.statusCode = 200;
      response.end("ok");
    }),
    ...overrides,
  };
}

async function getFreePort(): Promise<number> {
  const server = createNodeServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Test server did not receive a TCP port");
  }
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  return address.port;
}

function httpGet(port: number, path = "/"): Promise<{
  status: number;
  body: string;
}> {
  return new Promise((resolve, reject) => {
    const clientRequest = request(
      { hostname: "127.0.0.1", port, path, method: "GET", agent: false },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => {
          resolve({ status: response.statusCode ?? 0, body });
        });
      },
    );
    clientRequest.once("error", reject);
    clientRequest.setTimeout(2_000, () => {
      clientRequest.destroy(new Error("Test HTTP request timed out"));
    });
    clientRequest.end();
  });
}

async function expectConnectionRefused(port: number): Promise<void> {
  await expect(httpGet(port)).rejects.toMatchObject({
    code: expect.stringMatching(/ECONNREFUSED|ECONNRESET/),
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("custom server lifecycle", () => {
  test.each(["0", "65536", "-1", "1.5", "abc", " 3000", "3000 "])(
    "不正なPORT=%sを固定messageで拒否する",
    (value) => {
      expect(() => parsePort(value)).toThrow("PORT must be an integer between 1 and 65535");
    },
  );

  test("PORT未指定は3000、上限値までは受理する", () => {
    expect(parsePort(undefined)).toBe(3000);
    expect(parsePort("1")).toBe(1);
    expect(parsePort("65535")).toBe(65535);
  });

  test("0.0.0.0でprepare後にrequest handlerを配線する", async () => {
    const port = await getFreePort();
    const app = createApp();
    const nextFactory = vi.fn(() => app);
    const disconnectDatabase = vi.fn().mockResolvedValue(undefined);
    const { runtime } = createRuntime(port);

    const running = await startServer({ nextFactory, disconnectDatabase, runtime });

    expect(nextFactory).toHaveBeenCalledWith({
      dev: false,
      hostname: "0.0.0.0",
      port,
    });
    expect(app.prepare).toHaveBeenCalledTimes(1);
    expect(app.getRequestHandler).toHaveBeenCalledTimes(1);
    await expect(httpGet(port)).resolves.toEqual({ status: 200, body: "ok" });
    await running.shutdown();
  });

  test("Nextだけがupgradeをdispatchしobserverはsocket追跡だけを行う", async () => {
    const port = await getFreePort();
    let upgradeRegistered = false;
    let upgradeDispatchCount = 0;
    const app = createApp({
      getRequestHandler: vi.fn(() => async (
        request: IncomingMessage,
        response: ServerResponse,
      ) => {
        const requestServer = (request.socket as typeof request.socket & {
          server?: Server;
        }).server;
        if (!upgradeRegistered && requestServer) {
          upgradeRegistered = true;
          requestServer.on("upgrade", () => {
            upgradeDispatchCount += 1;
          });
        }
        response.statusCode = 200;
        response.end("ok");
      }),
    });
    const { runtime } = createRuntime(port);
    const running = await startServer({
      nextFactory: () => app,
      disconnectDatabase: vi.fn().mockResolvedValue(undefined),
      runtime,
    });

    expect(running.server.listenerCount("upgrade")).toBe(0);
    await expect(httpGet(port)).resolves.toEqual({ status: 200, body: "ok" });
    expect(running.server.listenerCount("upgrade")).toBe(2);

    const upgradedSocket = new PassThrough();
    running.server.emit(
      "upgrade",
      {} as IncomingMessage,
      upgradedSocket,
      Buffer.alloc(0),
    );
    expect(upgradeDispatchCount).toBe(1);

    await running.shutdown();
    expect(upgradedSocket.destroyed).toBe(true);
  });

  test("保持されたraw upgrade socketを閉じてからNext、DBへ進む", async () => {
    const port = await getFreePort();
    const order: string[] = [];
    let upgradeDispatchCount = 0;
    let upgradeRegistered = false;
    const app = createApp({
      getRequestHandler: vi.fn(() => async (
        request: IncomingMessage,
        response: ServerResponse,
      ) => {
        const requestServer = (request.socket as typeof request.socket & {
          server?: Server;
        }).server;
        if (!upgradeRegistered && requestServer) {
          upgradeRegistered = true;
          requestServer.on("upgrade", (_request, socket) => {
            upgradeDispatchCount += 1;
            socket.write(
              "HTTP/1.1 101 Switching Protocols\r\n" +
                "Connection: Upgrade\r\n" +
                "Upgrade: test\r\n\r\n",
            );
          });
        }
        response.statusCode = 200;
        response.end("ready");
      }),
      close: vi.fn(async () => {
        order.push("next");
      }),
    });
    const disconnectDatabase = vi.fn(async () => {
      order.push("db");
    });
    const { runtime } = createRuntime(port);
    const running = await startServer({
      nextFactory: () => app,
      disconnectDatabase,
      runtime,
    });
    await expect(httpGet(port)).resolves.toEqual({ status: 200, body: "ready" });

    const socket = connect({ host: "127.0.0.1", port });
    const socketClosed = new Promise<void>((resolve) => {
      socket.once("close", () => resolve());
    });
    const upgradeResponse = new Promise<string>((resolve, reject) => {
      socket.once("data", (chunk) => resolve(String(chunk)));
      socket.once("error", reject);
    });
    socket.write(
      "GET /socket HTTP/1.1\r\n" +
        `Host: 127.0.0.1:${port}\r\n` +
        "Connection: Upgrade\r\n" +
        "Upgrade: test\r\n\r\n",
    );
    await expect(upgradeResponse).resolves.toContain("101 Switching Protocols");

    await running.shutdown();

    await withTimeout(socketClosed, 2_000);
    expect(upgradeDispatchCount).toBe(1);
    expect(order).toEqual(["next", "db"]);
  });

  test.each(["sync", "async"])(
    "requestの%s rejectionは固定logと500だけを返し秘密を漏らさない",
    async (mode) => {
      const port = await getFreePort();
      const secret = "postgresql://app:request-secret@example.test/app";
      const app = createApp({
        getRequestHandler: vi.fn(() => () => {
          if (mode === "sync") throw new Error(secret);
          return Promise.reject(new Error(secret));
        }),
      });
      const { runtime, errors } = createRuntime(port);
      const running = await startServer({
        nextFactory: () => app,
        disconnectDatabase: vi.fn().mockResolvedValue(undefined),
        runtime,
      });

      await expect(httpGet(port)).resolves.toEqual({ status: 500, body: "" });
      expect(errors).toEqual(["[server-request] failed"]);
      expect(errors.join(" ")).not.toContain(secret);

      await running.shutdown();
    },
  );

  test("active HTTP responseを完了してからNext、DBの順で閉じ、新規接続を拒否する", async () => {
    const port = await getFreePort();
    const requestStarted = deferred();
    const releaseResponse = deferred();
    const order: string[] = [];
    const app = createApp({
      getRequestHandler: vi.fn(() => async (
        _request: IncomingMessage,
        response: ServerResponse,
      ) => {
        requestStarted.resolve();
        await releaseResponse.promise;
        response.statusCode = 200;
        response.end("drained");
      }),
      close: vi.fn(async () => {
        order.push("next");
      }),
    });
    const disconnectDatabase = vi.fn(async () => {
      order.push("db");
    });
    const { runtime, exitCodes } = createRuntime(port);
    const running = await startServer({
      nextFactory: () => app,
      disconnectDatabase,
      runtime,
    });
    running.server.once("close", () => order.push("http"));

    const responsePromise = httpGet(port, "/held");
    await requestStarted.promise;
    const shutdownPromise = running.shutdown();
    await expectConnectionRefused(port);
    expect(app.close).not.toHaveBeenCalled();
    expect(disconnectDatabase).not.toHaveBeenCalled();

    releaseResponse.resolve();

    await expect(responsePromise).resolves.toEqual({ status: 200, body: "drained" });
    await shutdownPromise;
    expect(order).toEqual(["http", "next", "db"]);
    expect(exitCodes).toEqual([0]);
  });

  test("SIGTERM/SIGINTと直接shutdownは同じPromiseを共有し各closeを1回だけ実行する", async () => {
    const port = await getFreePort();
    const app = createApp();
    const disconnectDatabase = vi.fn().mockResolvedValue(undefined);
    const { runtime, signals } = createRuntime(port);
    const running = await startServer({
      nextFactory: () => app,
      disconnectDatabase,
      runtime,
    });
    const closeSpy = vi.spyOn(running.server, "close");

    signals.emit("SIGTERM");
    signals.emit("SIGINT");
    const first = running.shutdown();
    const second = running.shutdown();

    expect(first).toBe(second);
    await first;
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(app.close).toHaveBeenCalledTimes(1);
    expect(disconnectDatabase).toHaveBeenCalledTimes(1);
  });

  test.each(["sync", "async"])(
    "prepareの%s失敗は固定logでNext→DB cleanupしexitCode=1にする",
    async (mode) => {
      const port = await getFreePort();
      const secret = "postgresql://app:prepare-secret@example.test/app";
      const app = createApp({
        prepare: vi.fn(() => {
          if (mode === "sync") throw new Error(secret);
          return Promise.reject(new Error(secret));
        }),
      });
      const order: string[] = [];
      app.close = vi.fn(async () => {
        order.push("next");
      });
      const disconnectDatabase = vi.fn(async () => {
        order.push("db");
      });
      const { runtime, errors, exitCodes } = createRuntime(port);

      await expect(
        startServer({ nextFactory: () => app, disconnectDatabase, runtime }),
      ).rejects.toThrow("Server failed to start");

      expect(order).toEqual(["next", "db"]);
      expect(errors).toEqual(["[server-start] failed"]);
      expect(errors.join(" ")).not.toContain(secret);
      expect(exitCodes).toEqual([1]);
    },
  );

  test.each(["sync", "async"])(
    "listenの%s失敗は固定logでNext→DB cleanupする",
    async (mode) => {
      const port = await getFreePort();
      const secret = "postgresql://app:listen-secret@example.test/app";
      const fakeServer = new EventEmitter() as EventEmitter & Server;
      fakeServer.listen = vi.fn((...args: unknown[]) => {
        if (mode === "sync") throw new Error(secret);
        queueMicrotask(() => fakeServer.emit("error", new Error(secret)));
        return fakeServer;
      }) as Server["listen"];
      fakeServer.close = vi.fn() as Server["close"];
      const order: string[] = [];
      const app = createApp({
        close: vi.fn(async () => {
          order.push("next");
        }),
      });
      const disconnectDatabase = vi.fn(async () => {
        order.push("db");
      });
      const { runtime, errors, exitCodes } = createRuntime(port);

      await expect(
        startServer({
          nextFactory: () => app,
          createHttpServer: () => fakeServer,
          disconnectDatabase,
          runtime,
        }),
      ).rejects.toThrow("Server failed to start");

      expect(order).toEqual(["next", "db"]);
      expect(errors).toEqual(["[server-start] failed"]);
      expect(errors.join(" ")).not.toContain(secret);
      expect(exitCodes).toEqual([1]);
    },
  );

  test.each(["sync", "async"])(
    "HTTP closeの%s失敗はNext/DBへ進まず固定logだけを残す",
    async (mode) => {
      const port = await getFreePort();
      const secret = "postgresql://app:http-close-secret@example.test/app";
      const app = createApp();
      const disconnectDatabase = vi.fn().mockResolvedValue(undefined);
      const { runtime, errors, exitCodes } = createRuntime(port);
      const running = await startServer({
        nextFactory: () => app,
        disconnectDatabase,
        runtime,
      });
      const originalClose = running.server.close.bind(running.server);
      running.server.close = vi.fn((callback?: (error?: Error) => void) => {
        if (mode === "sync") throw new Error(secret);
        queueMicrotask(() => callback?.(new Error(secret)));
        return running.server;
      }) as Server["close"];

      await running.shutdown();

      expect(app.close).not.toHaveBeenCalled();
      expect(disconnectDatabase).not.toHaveBeenCalled();
      expect(errors).toEqual(["[server-shutdown] http close failed"]);
      expect(errors.join(" ")).not.toContain(secret);
      expect(exitCodes).toEqual([1]);
      await new Promise<void>((resolve, reject) => {
        originalClose((error) => (error ? reject(error) : resolve()));
      });
    },
  );

  test.each(["sync", "async"])(
    "Next closeの%s失敗はDBへ進まず固定logだけを残す",
    async (mode) => {
      const port = await getFreePort();
      const secret = "postgresql://app:next-close-secret@example.test/app";
      const app = createApp({
        close: vi.fn(() => {
          if (mode === "sync") throw new Error(secret);
          return Promise.reject(new Error(secret));
        }),
      });
      const disconnectDatabase = vi.fn().mockResolvedValue(undefined);
      const { runtime, errors, exitCodes } = createRuntime(port);
      const running = await startServer({
        nextFactory: () => app,
        disconnectDatabase,
        runtime,
      });

      await running.shutdown();

      expect(disconnectDatabase).not.toHaveBeenCalled();
      expect(errors).toEqual(["[server-shutdown] next close failed"]);
      expect(errors.join(" ")).not.toContain(secret);
      expect(exitCodes).toEqual([1]);
    },
  );

  test.each(["sync", "async"])(
    "DB disconnectの%s失敗は固定log、exitCode=1で自然終了させる",
    async (mode) => {
      const port = await getFreePort();
      const secret = "postgresql://app:disconnect-secret@example.test/app";
      const app = createApp();
      const disconnectDatabase = vi.fn(() => {
        if (mode === "sync") throw new Error(secret);
        return Promise.reject(new Error(secret));
      });
      const { runtime, errors, exitCodes } = createRuntime(port);
      const running = await startServer({
        nextFactory: () => app,
        disconnectDatabase,
        runtime,
      });

      await running.shutdown();

      expect(errors).toEqual(["[server-shutdown] database disconnect failed"]);
      expect(errors.join(" ")).not.toContain(secret);
      expect(exitCodes).toEqual([1]);
    },
  );

  test("production pathはprocess.exitを直接呼ばない", async () => {
    const port = await getFreePort();
    const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => undefined as never));
    const { runtime } = createRuntime(port);
    const running = await startServer({
      nextFactory: () => createApp(),
      disconnectDatabase: vi.fn().mockResolvedValue(undefined),
      runtime,
    });

    await running.shutdown();

    expect(exitSpy).not.toHaveBeenCalled();
  });

  test("shutdown後はDB clientを再生成しない", async () => {
    const port = await getFreePort();
    const { runtime } = createRuntime(port);
    const running = await startServer({
      nextFactory: () => createApp(),
      runtime,
    });

    await running.shutdown();

    const { db } = await import("@/lib/db");
    expect(() => Reflect.get(db, "player")).toThrow("Database is shutting down");

    const databaseGlobal = globalThis as {
      prismaDisconnectPromise?: Promise<void>;
      prismaShutdownStarted?: boolean;
    };
    delete databaseGlobal.prismaDisconnectPromise;
    delete databaseGlobal.prismaShutdownStarted;
  });
});

describe("custom server child-process acceptance", () => {
  test.each(["SIGTERM", "SIGINT"] as const)(
    "%s中もactive HTTPを完了し、Next→DB後にcode 0で自然終了する",
    async (signal) => {
      expect(process.versions.node.startsWith("22.")).toBe(true);
      const port = await getFreePort();
      const moduleUrl = new URL("../server.ts", import.meta.url).href;
      const script = `
        import serverModule from ${JSON.stringify(moduleUrl)};
        const { startServer } = serverModule;
        const app = {
          prepare: async () => undefined,
          close: async () => console.log("NEXT_CLOSED"),
          getRequestHandler: () => async (_req, res) => {
            console.log("REQUEST_STARTED");
            await new Promise((resolve) => setTimeout(resolve, 250));
            res.statusCode = 200;
            res.end("child-drained");
          },
        };
        await startServer({
          nextFactory: () => app,
          disconnectDatabase: async () => console.log("DB_CLOSED"),
        });
        console.log("READY");
      `;
      const child = spawn(
        process.execPath,
        ["--import", "tsx", "--input-type=module", "--eval", script],
        {
          cwd: process.cwd(),
          env: { ...process.env, NODE_ENV: "test", PORT: String(port) },
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      let stdout = "";
      let stderr = "";
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (chunk) => {
        stdout += chunk;
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk;
      });
      const closePromise = new Promise<{
        code: number | null;
        signal: NodeJS.Signals | null;
      }>((resolve) => {
        child.once("close", (code, exitSignal) => resolve({ code, signal: exitSignal }));
      });

      try {
        await vi.waitFor(() => expect(stdout).toContain("READY"), { timeout: 10_000 });

        const responsePromise = httpGet(port, "/held");
        await vi.waitFor(() => expect(stdout).toContain("REQUEST_STARTED"));
        child.kill(signal);

        await expect(responsePromise).resolves.toEqual({
          status: 200,
          body: "child-drained",
        });
        await expect(withTimeout(closePromise, 5_000)).resolves.toEqual({
          code: 0,
          signal: null,
        });
        expect(stdout).toContain("NEXT_CLOSED");
        expect(stdout).toContain("DB_CLOSED");
        expect(stdout.indexOf("NEXT_CLOSED")).toBeLessThan(stdout.indexOf("DB_CLOSED"));
        expect(stderr).toBe("");
      } finally {
        if (child.exitCode === null && child.signalCode === null) {
          child.kill("SIGKILL");
        }
        await withTimeout(closePromise, 5_000);
      }
    },
    15_000,
  );
});
