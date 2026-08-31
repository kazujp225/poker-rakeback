/**
 * M-16: ピーク負荷シナリオ（k6）。閾値をリリース判定に使う。
 *
 *   k6 run -e BASE_URL=https://stg.example \
 *          -e ADMIN_SESSION_COOKIE=... \
 *          tests/load/peak.js
 *
 * player-ids.txt はステージングのQAデータから生成すること。
 * 本番IDは使わない／本番へは絶対に向けない。
 */
import http from "k6/http";
import { check, sleep } from "k6";
import { SharedArray } from "k6/data";

const BASE_URL = __ENV.BASE_URL;
if (!BASE_URL) throw new Error("BASE_URL is required");
if (/prod|www\./i.test(BASE_URL)) {
  throw new Error("refusing to run against a production-looking BASE_URL");
}

const ADMIN_COOKIE = __ENV.ADMIN_SESSION_COOKIE || "";

const playerIds = new SharedArray("playerIds", () =>
  open("./player-ids.txt")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean),
);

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
    http_req_failed: ["rate<0.01"],
    "http_req_duration{scenario:seated}": ["p(95)<800"],
    "http_req_duration{scenario:lp}": ["p(95)<400"],
    "http_req_duration{scenario:admin}": ["p(95)<3000"],
  },
};

export function seatedPlayers() {
  const playerId = playerIds[Math.floor(Math.random() * playerIds.length)];
  const res = http.get(
    `${BASE_URL}/api/players/play-time-summary?playerId=${encodeURIComponent(playerId)}`,
    { tags: { scenario: "seated" } },
  );
  check(res, { "seated 2xx/4xx (not 5xx)": (r) => r.status < 500 });
  sleep(60);
}

export function landing() {
  const res = http.get(`${BASE_URL}/api/content/published`, { tags: { scenario: "lp" } });
  check(res, { "lp 200": (r) => r.status === 200 });
}

export function adminDashboard() {
  const res = http.get(`${BASE_URL}/api/players/list?pageSize=50`, {
    headers: ADMIN_COOKIE ? { Cookie: ADMIN_COOKIE } : {},
    tags: { scenario: "admin" },
  });
  check(res, { "admin not 5xx": (r) => r.status < 500 });
  sleep(5);
}

export function loginBurst() {
  const res = http.post(
    `${BASE_URL}/api/auth/callback/credentials`,
    JSON.stringify({ email: "loadtest@example.invalid", password: "invalid-password" }),
    { headers: { "Content-Type": "application/json" }, tags: { scenario: "login" } },
  );
  // 認証は必ず失敗する想定。ここで測るのは bcrypt の CPU 占有。
  check(res, { "login handled": (r) => r.status < 500 });
}
