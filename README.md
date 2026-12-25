<div align="center">

# LinkPulse

**High-performance URL Shortener & Link-in-Bio platform engineered with Redis cache-aside redirects, asynchronous click analytics via Redis Streams, sliding-window rate limiting, and real `k6` benchmarks.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://linkpulse-eight-neon.vercel.app)
[![API Health](https://img.shields.io/badge/API-Render-46E3B7?style=for-the-badge&logo=render&logoColor=black)](https://linkpulse-api-cvjc.onrender.com/health)
[![CI](https://github.com/SanthoshKattamuri/linkpulse/actions/workflows/ci.yml/badge.svg?style=for-the-badge)](https://github.com/SanthoshKattamuri/linkpulse/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-6366F1?style=for-the-badge)](LICENSE)

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-15.5-000000?style=flat-square&logo=next.js&logoColor=white)](https://nextjs.org/)
[![Fastify](https://img.shields.io/badge/Fastify-5-000000?style=flat-square&logo=fastify&logoColor=white)](https://fastify.dev/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-7%20%2F%20Streams-DC382D?style=flat-square&logo=redis&logoColor=white)](https://redis.io/)
[![Prisma](https://img.shields.io/badge/Prisma-5.22-2D3748?style=flat-square&logo=prisma&logoColor=white)](https://www.prisma.io/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)](https://www.docker.com/)
[![k6](https://img.shields.io/badge/k6-Load%20Tested-7D64FF?style=flat-square&logo=k6&logoColor=white)](https://k6.io/)

[**Live App**](https://linkpulse-eight-neon.vercel.app) · [**API Health Check**](https://linkpulse-api-cvjc.onrender.com/health) · [**Deployment Guide**](DEPLOYMENT.md) · [**Load Test Script**](loadtest/redirect.js)

</div>

---

## Live Deployment

| Service | Host | Endpoint |
|---|---|---|
| **Web Frontend** | Vercel | https://linkpulse-eight-neon.vercel.app |
| **REST API & Redirects** | Render (Node 22) | https://linkpulse-api-cvjc.onrender.com/health |
| **PostgreSQL Database** | Neon (ap-southeast-1) | Managed Serverless Postgres |
| **Redis Cache & Streams** | Upstash (ap-southeast-1) | TLS `rediss://` Managed Redis |

> **Note:** The API runs on Render's free tier, so the very first request after inactivity may take ~50s to wake up.

---

## Architecture

LinkPulse separates the **hot redirect read path** from the **analytics write path** so click tracking never slows down users.

```mermaid
flowchart LR
    Client["Client / Browser / Mobile"]

    subgraph API["Fastify API (Node.js + TypeScript)"]
        Create["POST /api/links\n(JWT + Rate Limiter + Base62)"]
        Redirect["GET /:code\n(Cache-Aside 302)"]
        Worker["Click Worker\n(Consumer Group + Batch Flush)"]
    end

    subgraph Data["Data Layer"]
        Redis[("Redis\nCache + Rate Limit + Streams")]
        PG[("PostgreSQL\nusers · links · click_events")]
    end

    Client --> Create
    Create -->|"Sliding-window ZSET"| Redis
    Create -->|"Save + Warm Cache"| PG
    Create -->|"SETEX link:v1:code"| Redis

    Client --> Redirect
    Redirect -->|"1. Lookup (HIT fast path)"| Redis
    Redirect -.->|"2. Fallback on MISS"| PG
    Redirect -->|"3. Non-blocking XADD"| Redis
    Redirect -->|"4. Immediate HTTP 302"| Client

    Redis -->|"XREADGROUP (batches of 100)"| Worker
    Worker -->|"Filter deleted links + $transaction"| PG
    Worker -->|"XACK after commit"| Redis
```

---

## Performance Benchmarks (`k6`)

Benchmarked locally with [`loadtest/redirect.js`](loadtest/redirect.js) — **up to 50 virtual users**, 40s stage ramp (`10s → 20s → 10s`), `sleep(0.05)` pacing, against Dockerized PostgreSQL 16 and Redis 7 (**41,055 total redirect requests**, `redirects: 0`).

| Mode | Total Reqs | Throughput | Avg | p50 (Median) | p95 | p99 | Max Spike | Error Rate |
|---|---|---|---|---|---|---|---|---|
| **Uncached** (Postgres only) | 20,214 | 504.7 req/s | 4.57 ms | 4.09 ms | 8.00 ms | 12.44 ms | 79.37 ms | **0.00%** |
| **Cached** (Redis cache-aside) | 20,841 | 520.5 req/s | **2.75 ms** | **2.22 ms** | **6.21 ms** | **10.05 ms** | **28.70 ms** | **0.00%** |

**Measured Redis impact:**
- **45.7% lower** median latency (`p50`: `4.09 ms → 2.22 ms`)
- **39.8% lower** average latency (`4.57 ms → 2.75 ms`)
- **22.4% lower** `p95` tail latency (`8.00 ms → 6.21 ms`)
- **63.8% lower** max latency spike (`79.37 ms → 28.70 ms`)
- **100.00%** of `k6` checks passed (`status is 302` & `Location` header present)

---

## Key Features

- **Fast Shortening & Custom Aliases:** Atomic Redis counter + Base62 encoding (with CSPRNG fail-open fallback and Postgres uniqueness guard). Blocks reserved routes (`api`, `health`, `admin`, `dashboard`, etc.).
- **Smart Link Controls:** Expiration timestamps, max-click limits, pause/resume toggle with instant Redis cache invalidation (`410 Gone`), and bcrypt **password-protected links** (`/unlock/:code`).
- **Async Click Analytics:** Non-blocking Redis Streams consumer group batches click events into PostgreSQL and tracks clicks over time, devices, browsers, OS, top referrers, unique visitors, and bot/benchmark hits — visualized with **Recharts**.
- **Public Link-in-Bio Pages:** Server-side rendered `/u/:username` profile pages aggregating a user's active public links.
- **Downloadable QR Codes:** Instant SVG QR code generation and preview modal for every link.
- **Security & Abuse Protection:**
  - Sliding-window rate limiter implemented with Redis Sorted Sets (`ZREMRANGEBYSCORE`, `ZADD`, `ZCARD`, `EXPIRE`).
  - Negative caching (`__NOT_FOUND__` sentinel, 60s TTL) to defend against cache-penetration scans.
  - Strict URL validation blocking unsafe schemes (`javascript:`, `data:`).
  - Salted **bcrypt** password hashing and privacy-preserving `SHA-256(salt:ip)` visitor hashing (raw IPs are never stored).
  - TLS support for cloud Redis (`rediss://`), configurable CORS, and automatic private-LAN access for local mobile testing.

---

## Engineering Decisions & Lessons Learned

- **Why `HTTP 302` instead of `301`?** Browsers permanently cache `301` redirects, causing repeat clicks to bypass the server — breaking click analytics and preventing link edits/pauses. `302` keeps analytics accurate and makes pause/delete take effect immediately.
- **Poison-Pill Protection in Redis Streams:** During load testing, deleting a link while thousands of its click events were still queued in `clicks:stream` triggered `P2003` foreign-key errors before `XACK`, causing infinite retry loops. [`clickWorker.ts`](api/src/worker/clickWorker.ts) now verifies which `link_id`s still exist in Postgres before inserting, logs and drops orphaned events cleanly, and always `XACK`s the batch.
- **Base62 Keyspace Capacity:** 6 characters yield $62^6 \approx 56.8\text{B}$ unique codes; 7 characters yield $62^7 \approx 3.5\text{T}$.
- **Fail-Open Design:** Rate limiting and cache reads gracefully degrade to PostgreSQL if Redis is temporarily unreachable, keeping redirects available.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | Next.js 15.5 (App Router), React 19, TypeScript, Tailwind CSS, Recharts, Lucide Icons |
| **Backend** | Fastify 5, Node.js 22, TypeScript, Prisma 5.22, Zod, JWT, `bcryptjs`, `ioredis`, `qrcode` |
| **Data & Infra** | PostgreSQL 16 (Neon), Redis 7 / Streams (Upstash), Docker Compose |
| **Testing & CI** | Node Test Runner (unit), live E2E suite (`api/tests/e2e.mjs`), `k6`, GitHub Actions |
| **Hosting** | Vercel (Web), Render Blueprint (`render.yaml`, API) |

---

## Project Structure

```text
linkpulse/
├── api/
│   ├── prisma/schema.prisma       # User, Link, ClickEvent models & composite indexes
│   ├── src/
│   │   ├── env.ts                 # Zod-validated environment configuration
│   │   ├── server.ts              # Fastify bootstrap, dynamic CORS, graceful shutdown
│   │   ├── lib/                   # Base62, Redis TLS, cache-aside, rate limiter, UA parser
│   │   ├── routes/                # auth, links (CRUD/QR/analytics), public (302/unlock/bio)
│   │   └── worker/clickWorker.ts  # Redis Streams consumer group + orphan-safe batch flush
│   ├── tests/
│   │   ├── core.test.ts           # Unit tests (Base62, URL guards, IP hash, UA parser)
│   │   └── e2e.mjs                # 11-step live E2E integration test suite
│   └── Dockerfile
├── web/
│   ├── src/app/
│   │   ├── page.tsx               # Landing page
│   │   ├── login/ & register/     # JWT authentication views
│   │   ├── dashboard/             # Link management, QR modal, controls
│   │   ├── dashboard/links/[id]/  # Recharts analytics view
│   │   ├── u/[username]/          # SSR public Link-in-Bio page
│   │   └── unlock/[code]/         # Password-protected link prompt
│   ├── src/lib/api.ts             # Typed API client with LAN auto-detection
│   └── Dockerfile
├── loadtest/redirect.js           # k6 benchmark script
├── .github/workflows/ci.yml       # Typecheck, unit tests & production builds
├── docker-compose.yml             # Local Postgres 16 + Redis 7 with healthchecks
├── render.yaml                    # One-click Render Blueprint
└── DEPLOYMENT.md                  # Step-by-step free cloud & Wi-Fi testing guide
```

---

## API Reference

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | No | Service, Postgres, and Redis health check |
| `POST` | `/api/auth/register` | No | Create account (`email`, `username`, `password`) |
| `POST` | `/api/auth/login` | No | Sign in and receive JWT |
| `GET` | `/api/auth/me` | JWT | Current user profile |
| `PATCH` | `/api/auth/profile` | JWT | Update display name and bio |
| `GET` | `/api/links` | JWT | List authenticated user's links |
| `POST` | `/api/links` | JWT | Create short link (rate-limited, alias/expiry/password/max-clicks) |
| `PATCH` | `/api/links/:id` | JWT | Update target URL, title, status, or expiry (+ cache refresh) |
| `DELETE` | `/api/links/:id` | JWT | Delete link and invalidate Redis cache |
| `GET` | `/api/links/:id/analytics` | JWT | Time-series clicks, devices, browsers, referrers, unique visitors |
| `GET` | `/api/links/:id/qr` | JWT | Downloadable SVG QR code |
| `GET` | `/api/bio/:username` | No | Public Link-in-Bio profile data |
| `GET` | `/:code` | No | Fast `302` redirect (with `X-Cache: HIT/MISS` header) |
| `POST` | `/:code/unlock` | No | Verify password for protected link |

---

## Local Development Setup

### Prerequisites
- Node.js 20+ (LTS)
- Docker Desktop
- `k6` *(optional, for load testing)*

### 1. Start PostgreSQL & Redis
```bash
docker compose up -d
```

### 2. Run the Backend API
```bash
cd api
cp ../.env.example .env
npm install
npx prisma generate
npx prisma db push
npm run dev
```
API runs at `http://localhost:4000` (health check: `http://localhost:4000/health`).

### 3. Run the Frontend
```bash
cd web
printf "NEXT_PUBLIC_API_URL=http://localhost:4000\nNEXT_PUBLIC_SHORT_BASE_URL=http://localhost:4000\n" > .env.local
npm install
npm run dev
```
Frontend runs at `http://localhost:3000`.

### 4. Run Tests & Benchmarks
```bash
# Unit tests
cd api && npm test

# Full live E2E integration suite (11 checks, requires running API)
node tests/e2e.mjs

# k6 redirect benchmark (replace YOUR_CODE with an active short code)
k6 run -e BASE_URL=http://127.0.0.1:4000 -e SHORT_CODE=YOUR_CODE ../loadtest/redirect.js
```

> Want to run your own cloud copy on **Neon + Upstash + Render + Vercel** (free tier) or test on a phone over Wi-Fi? See **[DEPLOYMENT.md](DEPLOYMENT.md)**.

---

## License

Licensed under the [MIT License](LICENSE) © 2026 [Santhosh Kattamuri](https://github.com/SanthoshKattamuri).
