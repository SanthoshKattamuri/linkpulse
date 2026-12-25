# Deploying LinkPulse for Access From Any Device

LinkPulse is ready to run in two ways:
- **Option A (Best — anywhere in the world, free tier):** Deploy to **Neon + Upstash + Render + Vercel** (takes ~10 minutes, works on phones/laptops/recruiters' browsers 24/7).
- **Option B (Instant local Wi-Fi test):** Use your laptop's LAN IP so phones on the same Wi-Fi can open it immediately.

---

## Option A: Free Cloud Deployment (Any Device, Anywhere)

### 1. Push this repo to GitHub
Create a new empty repository on GitHub (e.g. `linkpulse`), then run:
```powershell
cd C:\Users\SANTHOSH\.gemini\antigravity\scratch\linkpulse
git remote add origin https://github.com/<YOUR_USERNAME>/linkpulse.git
git branch -M main
git push -u origin main
```
*(Your local `api/.env` and `web/.env.local` are already in `.gitignore` and will not be pushed.)*

### 2. Create free PostgreSQL on [Neon](https://neon.tech)
1. Create a new project → copy the **Connection string** (`postgresql://...`).
2. Keep `?sslmode=require` at the end. This is your `DATABASE_URL`.

### 3. Create free Redis on [Upstash](https://upstash.com)
1. Create a new Redis database (free tier, choose a region near your Render service).
2. Copy the **TLS Redis URL** starting with `rediss://default:...`. This is your `REDIS_URL`.
   - `api/src/lib/redis.ts` automatically enables TLS for `rediss://` URLs.
   - `render.yaml` sets `CLICK_WORKER_POLL_MS=5000` so background polling stays gentle on free-tier quotas.

### 4. Deploy the Backend API on [Render](https://render.com)
1. Click **New → Blueprint** and select your GitHub repo (`linkpulse`).
   - Render detects `render.yaml` automatically and auto-generates strong `JWT_SECRET` and `IP_HASH_SALT`.
2. Fill in the prompted env vars:
   - `DATABASE_URL` → Neon URL
   - `REDIS_URL` → Upstash `rediss://...` URL
   - `PUBLIC_BASE_URL` → temporarily `https://linkpulse-api.onrender.com` (update if Render assigns a slightly different URL)
   - `WEB_BASE_URL` → temporarily `http://localhost:3000` (you'll replace with your Vercel URL in Step 6)
   - `CORS_ORIGINS` → leave blank (or add extra comma-separated frontend origins later)
3. Deploy and wait for `https://<your-api>.onrender.com/health` to return `{"status":"ok","postgres":"up","redis":"up",...}`.
   - The start command (`npm run start:prod`) automatically runs `prisma db push --skip-generate` before starting Fastify.

### 5. Deploy the Frontend on [Vercel](https://vercel.com)
1. Click **Add New → Project** → import your `linkpulse` GitHub repo.
2. Set **Root Directory** to `web`.
3. Add Environment Variables:
   - `NEXT_PUBLIC_API_URL` = `https://<your-api>.onrender.com`
   - `NEXT_PUBLIC_SHORT_BASE_URL` = `https://<your-api>.onrender.com`
4. Click **Deploy** and copy your live Vercel URL (`https://<your-app>.vercel.app`).

### 6. Connect Vercel Back to Render (1 minute)
In Render → `linkpulse-api` → **Environment**:
- Set `WEB_BASE_URL` = `https://<your-app>.vercel.app` (no trailing slash)
- Confirm `PUBLIC_BASE_URL` = `https://<your-api>.onrender.com` (no trailing slash)
- Save & let Render redeploy (~1 min).

### 7. Optional: Keep Free Render Awake
Sign up for [UptimeRobot](https://uptimerobot.com) (free) and add an HTTP monitor hitting `https://<your-api>.onrender.com/health` every 5 minutes so redirects never wait for cold starts.

---

## Option B: Same Wi-Fi Phone Test (No Cloud Needed)

1. Start Docker Postgres + Redis, `api/` (`npm run dev`), and `web/` (`npm run dev`) on your laptop.
2. Find your laptop's Wi-Fi IPv4 address (`ipconfig`, e.g. `192.168.1.5`).
3. On your phone (same Wi-Fi), open **`http://192.168.1.5:3000`**.
   - The frontend automatically switches API calls from `localhost:4000` to `http://192.168.1.5:4000`.
   - In development mode, the API automatically allows private LAN CORS origins (`192.168.x.x`, `10.x.x.x`, `172.16–31.x.x`).
   - If you also want generated short URLs to open on your phone, set `PUBLIC_BASE_URL=http://192.168.1.5:4000` in `api/.env` and restart `api/`.
   - If Windows Firewall blocks ports `3000`/`4000`, allow Node.js on **Private networks** when prompted.
