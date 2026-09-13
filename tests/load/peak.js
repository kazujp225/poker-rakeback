/**
 * M-16: ピーク負荷シナリオ（k6）。閾値をリリース判定に使う。
 *
 *   k6 run -e BASE_URL=https://127.0.0.1:3443 \
 *          -e PLAYER_IDS_FILE=/tmp/qa-player-ids.txt \
 *          -e ADMIN_SESSION_COOKIE=... \
 *          -e QA_LOGIN_EMAIL=qa-...@qa.poker-banana.test \
 *          -e QA_LOGIN_PASSWORD=... \
 *          tests/load/peak.js
 *
 * 隔離ローカルDB専用。PLAYER_IDS_FILEには同DBのQAプレイヤーIDを1行ずつ記す。
 * 管理者Cookieで稼働集計と管理者一覧を読み、非デモQAアカウントで正規の
 * CSRF付き成功ログインを測定する。資格情報は環境変数で渡し、保存・出力しない。
 * 開始前に全IDと認証を検証する。本番・外部ホストには実行できない。
 * ローカル自己署名証明書の場合のみ --insecure-skip-tls-verify を指定する。
 */
import http from "k6/http";
import { check, sleep } from "k6";
import { SharedArray } from "k6/data";

const baseMatch = /^(https?):\/\/(127\.0\.0\.1|\[::1\]):([0-9]{1,5})\/?$/.exec(__ENV.BASE_URL || "");
if (!baseMatch || Number(baseMatch[3]) < 1024 || Number(baseMatch[3]) > 65535) {
  throw new Error("BASE_URL must use a loopback IP and an explicit local HTTP(S) port (1024-65535)");
}
const BASE_URL = `${baseMatch[1]}://${baseMatch[2]}:${baseMatch[3]}`;

const ADMIN_COOKIE = __ENV.ADMIN_SESSION_COOKIE || "";
if (!ADMIN_COOKIE || /[\r\n]/.test(ADMIN_COOKIE)) throw new Error("ADMIN_SESSION_COOKIE is required");
const LOGIN_EMAIL = (__ENV.QA_LOGIN_EMAIL || "").trim().toLowerCase();
const LOGIN_PASSWORD = __ENV.QA_LOGIN_PASSWORD || "";
if (!/^[a-z0-9-]+@qa\.poker-banana\.test$/.test(LOGIN_EMAIL) || !LOGIN_PASSWORD) {
  throw new Error("QA_LOGIN_EMAIL and QA_LOGIN_PASSWORD must identify a non-demo QA account");
}

const playerIds = new SharedArray("playerIds", () =>
  open(__ENV.PLAYER_IDS_FILE || "./player-ids.txt")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#")),
);
if (!playerIds.length || playerIds.some((id) => !/^[a-zA-Z0-9_-]+$/.test(id))) {
  throw new Error("PLAYER_IDS_FILE must contain valid QA player IDs, not only comments");
}

function params(scenario, authenticated = false) {
  return {
    // Unexpected redirects must not follow a local response to an external host.
    redirects: 0,
    tags: { scenario },
    ...(authenticated ? { headers: { Cookie: ADMIN_COOKIE } } : {}),
  };
}

function json(response) {
  try { return response.json(); } catch { return null; }
}

function validSummary(response, playerId) {
  const body = json(response);
  return response.status === 200 && body?.playerId === playerId &&
    typeof body?.overall?.totalMinutes === "number" && Array.isArray(body?.promotions);
}

function validPlayers(response) {
  const body = json(response);
  return response.status === 200 && Array.isArray(body?.players) && typeof body?.total === "number";
}

function login(scenario) {
  http.cookieJar().clear(BASE_URL);
  const csrf = http.get(`${BASE_URL}/api/auth/csrf`, params(scenario));
  const csrfToken = json(csrf)?.csrfToken;
  if (!check(csrf, { "login CSRF issued": (r) => r.status === 200 && typeof csrfToken === "string" && csrfToken.length > 0 }, { scenario })) return false;
  const response = http.post(`${BASE_URL}/api/auth/callback/credentials`, {
    // Relative root avoids Auth.js rejecting the IP after Next.js normalizes it to localhost.
    email: LOGIN_EMAIL, password: LOGIN_PASSWORD, csrfToken, callbackUrl: "/",
  }, {
    ...params(scenario),
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Auth-Return-Redirect": "1" },
  });
  const callbackUrls = [`${BASE_URL}/`, `${baseMatch[1]}://localhost:${baseMatch[3]}/`];
  if (!check(response, { "login credentials accepted": (r) => r.status === 200 && callbackUrls.includes(json(r)?.url) }, { scenario })) return false;
  const session = http.get(`${BASE_URL}/api/auth/session`, params(scenario));
  return check(session, { "login authenticated session": (r) => r.status === 200 && json(r)?.user?.email === LOGIN_EMAIL && json(r)?.user?.role === "player" && json(r)?.user?.isDemo === false }, { scenario });
}

export function setup() {
  if (!validPlayers(http.get(`${BASE_URL}/api/players/list?pageSize=1`, params("setup", true)))) {
    throw new Error("Load preflight requires a valid admin session and readable player list");
  }
  for (const playerId of playerIds) {
    if (!validSummary(http.get(`${BASE_URL}/api/players/play-time-summary?playerId=${encodeURIComponent(playerId)}`, params("setup", true)), playerId)) {
      throw new Error("Load preflight found an invalid QA player ID or unreadable play-time summary");
    }
  }
  if (!login("setup")) throw new Error("Load preflight requires a successful non-demo QA password login");
}

export const options = {
  scenarios: {
    seated_players: {
      executor: "ramping-vus",
      exec: "seatedPlayers",
      startVUs: 0,
      stages: [
        { duration: "1m", target: 100 },
        { duration: "3m", target: 300 },
        { duration: "1m", target: 0 },
      ],
      tags: { scenario: "seated" },
    },
    landing: {
      executor: "constant-arrival-rate",
      exec: "landing",
      rate: 30,
      timeUnit: "1s",
      duration: "5m",
      preAllocatedVUs: 50,
      tags: { scenario: "lp" },
    },
    admin_dashboard: {
      executor: "constant-vus",
      exec: "adminDashboard",
      vus: 3,
      duration: "5m",
      tags: { scenario: "admin" },
    },
    login_burst: {
      executor: "constant-arrival-rate",
      exec: "loginBurst",
      rate: 5,
      timeUnit: "1s",
      duration: "2m",
      preAllocatedVUs: 20,
      tags: { scenario: "login" },
    },
  },
  thresholds: {
    checks: ["rate>0.99"],
    "checks{scenario:seated}": ["rate>0.99"],
    "checks{scenario:lp}": ["rate>0.99"],
    "checks{scenario:admin}": ["rate>0.99"],
    "checks{scenario:login}": ["rate>0.99"],
    http_req_failed: ["rate<0.01"],
    "http_req_failed{scenario:seated}": ["rate<0.01"],
    "http_req_failed{scenario:lp}": ["rate<0.01"],
    "http_req_failed{scenario:admin}": ["rate<0.01"],
    "http_req_failed{scenario:login}": ["rate<0.01"],
    dropped_iterations: ["count==0"],
    "http_req_duration{scenario:seated}": ["p(95)<800"],
    "http_req_duration{scenario:lp}": ["p(95)<400"],
    "http_req_duration{scenario:admin}": ["p(95)<3000"],
  },
};

export function seatedPlayers() {
  const playerId = playerIds[Math.floor(Math.random() * playerIds.length)];
  const res = http.get(
    `${BASE_URL}/api/players/play-time-summary?playerId=${encodeURIComponent(playerId)}`,
    params("seated", true),
  );
  check(res, { "seated authenticated summary": (r) => validSummary(r, playerId) }, { scenario: "seated" });
  sleep(60);
}

export function landing() {
  const res = http.get(`${BASE_URL}/api/content/published`, params("lp"));
  check(res, { "lp published content": (r) => r.status === 200 && Array.isArray(json(r)) }, { scenario: "lp" });
}

export function adminDashboard() {
  const res = http.get(`${BASE_URL}/api/players/list?pageSize=50`, params("admin", true));
  check(res, { "admin authenticated players": validPlayers }, { scenario: "admin" });
  sleep(5);
}

export function loginBurst() {
  // 成功ログインを使い、10失敗後のrate-limitでbcrypt測定が省略されるのを避ける。
  login("login");
}
