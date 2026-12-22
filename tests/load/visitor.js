// Load test of the visitor flow (k6). The demo answers /api/* in the browser, so what reaches the
// server is one page per screen the visitor opens, plus the login and the privacy page.
//
//   k6 run -e VUS=10 tests/load/visitor.js                       local (npm run build && npm start)
//   k6 run -e VUS=10 -e BASE_URL=https://… tests/load/visitor.js production: 100 users at most
//
// setup() enters the demo ONCE and every virtual user shares that cookie: /auth/demo accepts
// 5 sign-ins per minute per IP, and that limit is not to be loosened for a test.
import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = (__ENV.BASE_URL || "http://localhost:8787").replace(/\/$/, "");
const VUS = Number(__ENV.VUS || 10);
const SECONDS = Number(__ENV.SECONDS || 60);
// A visitor reads for 3 to 7 seconds before opening the next screen.
const THINK_MIN = 3, THINK_MAX = 7;
const EXPECTED = Math.ceil((VUS * SECONDS) / ((THINK_MIN + THINK_MAX) / 2)) + VUS;
const LOCAL = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(BASE_URL);
// The Free plan has 100,000 requests a day for the whole account.
if (!LOCAL && (VUS > 100 || EXPECTED > 20000)) throw new Error(`Refused outside localhost: ${VUS} users, about ${EXPECTED} requests.`);

const PAGES = ["/", "/practice", "/mock-exams", "/mock-exams/history", "/notebook", "/review", "/bank", "/history", "/analytics", "/settings", "/auth/login", "/privacy"];

export const options = {
  scenarios: { visitors: { executor: "constant-vus", vus: VUS, duration: `${SECONDS}s`, gracefulStop: "10s" } },
  thresholds: {
    "http_req_duration{flow:visit}": ["p(95)<500"],
    "http_req_failed{flow:visit}": ["rate<0.01"],
    checks: ["rate>0.99"],
  },
  summaryTrendStats: ["med", "p(95)", "p(99)", "max"],
};

export function setup() {
  const login = http.post(`${BASE_URL}/auth/demo`, null, { headers: { Origin: BASE_URL }, redirects: 0 });
  if (login.status !== 303) throw new Error(`Demo sign-in answered ${login.status}.`);
  const [name, [cookie]] = Object.entries(login.cookies).find(([key]) => key.endsWith("banco_session"));
  return { cookie: `${name}=${cookie.value}` };
}

export default function visit({ cookie }) {
  // Users arrive spread over the first seconds instead of all in the same instant.
  if (__ITER === 0) sleep(Math.random() * THINK_MAX);
  const path = PAGES[Math.floor(Math.random() * PAGES.length)];
  const response = http.get(BASE_URL + path, { headers: { Cookie: cookie }, redirects: 0, tags: { name: path, flow: "visit" } });
  check(response, { "status 200": (r) => r.status === 200, "is a page": (r) => String(r.body).includes("</html>") });
  sleep(THINK_MIN + Math.random() * (THINK_MAX - THINK_MIN));
}
