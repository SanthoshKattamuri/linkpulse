# LinkPulse

A high-performance **URL Shortener & Link-in-Bio platform** with Redis cache-aside redirects, asynchronous click analytics via Redis Streams, sliding-window rate limiting, QR generation, and k6 load-test benchmarks.

## Architecture

```text
Client
  │
  ├─ POST /api/links ──► JWT Auth + Redis Sliding-Window Rate Limit ──► Base62 Code Gen ──► Postgres + Warm Redis
  │
  └─ GET /:code      ──► 1. Check Redis cache (fast path)
                         2. On miss: query Postgres → backfill Redis (TTL)
                         3. Return HTTP 302 immediately (analytics never block redirects)
                         4. XADD click event → Redis Stream (clicks:stream)
                                                   │
                                                   ▼
                                          Background Worker
                                (Consumer Group + batch flush + XACK)
                                                   │
                                                   ▼
                                              PostgreSQL
                                  (click_events + links.click_count)
```

> **Why `302` instead of `301`?** Browsers permanently cache `301` redirects, causing repeat clicks to bypass your server and break analytics. `302` ensures accurate click counting and allows instant URL updates/deactivation.

## Tech Stack

- **Backend:** Node.js, TypeScript, Fastify, Prisma, PostgreSQL, Redis (`ioredis`), Zod
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, Recharts
- **Testing & Ops:** Node test runner, k6 load testing, Docker Compose, GitHub Actions CI

## Local Setup (Windows PowerShell)

### 1. Start PostgreSQL & Redis
```powershell
docker compose up -d
```

### 2. Configure & start the API
```powershell
cd api
copy ..\.env.example .env
# Trim the frontend lines or leave as-is (dotenv ignores unused keys)
npm install
npx prisma generate
npx prisma db push
npm run dev
```
API runs at `http://localhost:4000` (health check: `http://localhost:4000/health`).

### 3. Configure & start the Frontend
Open a second terminal:
```powershell
cd web
"NEXT_PUBLIC_API_URL=http://localhost:4000" | Out-File -Encoding ascii .env.local
"NEXT_PUBLIC_SHORT_BASE_URL=http://localhost:4000" | Out-File -Encoding ascii -Append .env.local
npm install
npm run dev
```
Frontend runs at `http://localhost:3000`.

### 4. Run Tests
```powershell
cd api
npm test
```

### 5. Run k6 Load Benchmark
Create a short link in the dashboard, then benchmark cached redirects:
```powershell
k6 run -e BASE_URL=http://localhost:4000 -e SHORT_CODE=yourcode loadtest/redirect.js
```

| Mode | Total Reqs | RPS | Avg | p50 | p95 | p99 | Max | Error Rate |
|---|---|---|---|---|---|---|---|---|
| Uncached (Postgres only) | 20,214 | 504.7 | 4.57 ms | 4.09 ms | 8.00 ms | 12.44 ms | 79.37 ms | 0.00% |
| Cached (Redis cache-aside) | 20,841 | 520.5 | 2.75 ms | 2.22 ms | 6.21 ms | 10.05 ms | 28.70 ms | 0.00% |

*Measured locally with `k6` (up to 50 VUs, 40s stage ramp, `sleep(0.05)` pacing) against Dockerized Postgres 16 & Redis 7. Redis cut median latency by **45.7%**, average latency by **39.8%**, p95 by **22.4%**, and max spike by **63.8%** with 0% errors across 41,055 requests.*

*(Note: for free public deployment to **any device** via Neon + Upstash + Render + Vercel — or same-Wi-Fi phone testing — see [DEPLOYMENT.md](DEPLOYMENT.md).)*

## Key API Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Service + DB + Redis health check |
| `POST` | `/api/auth/register` | Create account (`email`, `username`, `password`) |
| `POST` | `/api/auth/login` | Sign in and receive JWT |
| `GET` | `/api/auth/me` | Current user profile |
| `GET` | `/api/links` | List user's links |
| `POST` | `/api/links` | Create short link (rate-limited, custom alias, expiry, password) |
| `PATCH` | `/api/links/:id` | Update target URL, title, active state, expiry |
| `DELETE` | `/api/links/:id` | Delete link + invalidate Redis cache |
| `GET` | `/api/links/:id/analytics` | Time-series clicks, devices, browsers, referrers, unique visitors |
| `GET` | `/api/links/:id/qr` | Downloadable SVG QR code |
| `GET` | `/api/bio/:username` | Public Link-in-Bio data |
| `GET` | `/:code` | Fast `302` redirect (with password/expiry/max-click checks) |
| `POST` | `/:code/unlock` | Verify password for protected link |

## Interview Talking Points

1. **Base62 capacity:** 6 chars = $62^6 \approx 56.8\text{B}$ unique codes; 7 chars = $62^7 \approx 3.5\text{T}$.
2. **Race-condition safety:** Atomic Redis `INCR` counter seeded past `1000000` (with Postgres unique constraint + retry fallback).
3. **Resilience:** Redis Streams consumer group only calls `XACK` after Postgres commits the batch, preventing event loss on worker crash.
4. **Privacy:** Raw visitor IPs are never stored — only `SHA-256(ip + salt)` for unique-visitor estimation.
5. **Security:** Blocks unsafe URI schemes (`javascript:`, `data:`), reserves system routes (`api`, `health`, `dashboard`), hashes link passwords with bcrypt, and enforces sliding-window rate limits in Redis.
