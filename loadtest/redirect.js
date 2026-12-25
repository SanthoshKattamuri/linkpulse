import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:4000";
const SHORT_CODE = __ENV.SHORT_CODE || "demo";

export const options = {
  stages: [
    { duration: "10s", target: 25 },
    { duration: "20s", target: 50 },
    { duration: "10s", target: 0 },
  ],
  thresholds: {
    http_req_duration: ["p(95)<150", "p(99)<300"],
    http_req_failed: ["rate<0.01"],
  },
};

export default function () {
  // redirects: 0 prevents k6 from fetching the external target URL,
  // so we benchmark our redirect service itself.
  const res = http.get(`${BASE_URL}/${SHORT_CODE}`, { redirects: 0 });
  check(res, {
    "status is 302": (r) => r.status === 302,
    "has Location header": (r) => Boolean(r.headers["Location"] || r.headers["location"]),
  });
  sleep(0.05);
}
