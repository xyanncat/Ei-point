# Seven-root Render plan — all-free website + six bot identities (v3)

**Date:** 2026-11-28. **Status:** proposed; no code or deployment changed by this document.
**Base revision:** `1fc9fe5` on `main`.
**Goal:** split Ei Point into seven roots — website, cipher, cyrene, himiko, kafka, robin, silver wolf — using **only free services**. No VPS, no paid Render/Vercel/Lavalink, no local AI inference.

## 1. Owner decisions and the constraints they carry

| # | Decision | Consequence |
|---|---|---|
| 1 | **Monorepo, seven deploy roots** | One git repo and pnpm workspace; each root deploys from its own directory. No package publishing. |
| 2 | **Website on Render free** | Recommended shape: a **Render static site** (CDN, no 0.1 CPU/512 MB instance) plus one Render free **web service** for the API + worker in the same account. This keeps seven accounts and avoids the 512 MB/5 GB web-service ceiling for the site. It requires converting the authenticated dashboard to static export + cross-origin API calls (§5.7). |
| 3 | **Robin must stay free** | There is **no free host for Lavalink** and no free Render instance that can do real-time voice. The free choices are: keep the proven **phone as full Robin** (the one documented exception), or **drop music**. A free public Lavalink node is not recommended (reliability, DAVE/security, third-party voice path). |
| 4 | **Neon free PostgreSQL** | 100 CU-hours/project/month. Idle wakes must be aligned and measured (§5.5). |

**Render account arithmetic.** Render caps Hobby workspaces at **five per user**. Seven roots therefore require **seven distinct Render users** (separate sign-up and 2FA owners), or five Hobby workspaces plus a paid workspace. The website account holds a static site (no instance) and one free web service (API + worker); the static site does not consume the 750 instance-hours allowance.

**Free-plan reality.** A free Render **web service** is 0.1 CPU / 512 MB, 5 GB bandwidth/month, 500 build minutes/month, sleeps after 15 minutes without inbound traffic, and is documented as **not for production**. A free **static site** is CDN-hosted and does not run that instance, but its bandwidth allowance must be verified at provisioning. This plan is a $0 best effort; §9 records the availability risk.

## 2. What the repository actually has today

- **Five Render blueprints exist:** API + worker (`website/render.yaml`), Kafka, Himiko, SilverWolf, Cipher. Each is one Docker web service on `plan: free`, `region: singapore`, repo-root context, `/health/live` (API `/healthz`), `NODE_OPTIONS=--max-old-space-size=384`.
- **No blueprint exists** for the website, Cyrene (`cyrene/gateway`) or Robin (`robin/gateway`).
- **Website:** currently documented for Vercel. The Next app has an `/api/:path*` rewrite to `API_INTERNAL_URL`, baked at build time. It is not a static export today: `/verify` is a request-time server component, `/account/orders/[orderId]` is dynamic without `generateStaticParams`, and `/system` uses redirects.
- **Cyrene:** chat and `/search` already use a hosted OpenAI-compatible provider. **TTS defaults to the phone's local Piper/sherpa bridge**; Google and OpenAI-compatible adapters exist. The persona file (22,309 bytes) is excluded by `.dockerignore`.
- **Robin:** Python/discord.py, yt-dlp + FFmpeg; measured **0.546–0.556 CPU core for two sessions**, 224.6 MB peak RSS, ≥1.2 CPU recommended. Currently on the phone. No Lavalink/Wavelink code exists.
- **Database:** one shared Neon PostgreSQL database, 10 schemas / 52 tables. Baseline pools: API 10, worker 2, each TypeScript bot 5, Robin 1 — up to 38 connections. Idle polls are 900 s.
- **Secrets:** the API/worker service holds all six bot tokens for channel-permission checks and dashboard embed delivery.
- **Media:** `website/dashboard/public/media` is 118.37 MiB (94.7 MB 1080p film, 25.8 MB 540p, 3.0 MB soundtrack); it stays in the git clone even if `.dockerignore` excludes it.
- **Tests/docs are partly stale:** `tests/runtime/lightweight.test.mjs` hard-codes five blueprints, 900 s polls and the phone env files; `scripts/verify-project.mjs` still makes the deleted Pocket TTS service a mandatory gate.

## 3. Target topology (all free)

```mermaid
flowchart TD
  subgraph RenderWeb["Render account 1 · website root"]
    Static["Render static site · Next.js export"]
    API["Render free web service · Fastify API + worker"]
  end

  subgraph RenderBots["Render free accounts 2-6"]
    Kafka["Kafka"]
    Himiko["Himiko"]
    Cipher["Cipher"]
    Silver["SilverWolf"]
    Cyrene["Cyrene"]
  end

  Phone["Phone (free exception) · full Robin"]
  R2["Cloudflare R2 free · film/audio"]
  Neon[("Neon free PostgreSQL")]
  Chat["Hosted chat API"]
  TTS["Free TTS API · Edge TTS"]

  Static -->|"absolute API calls + CORS"| API
  Static -->|"media URLs"| R2
  API --> Neon
  Kafka --> Neon
  Himiko --> Neon
  Cipher --> Neon
  Silver --> Neon
  Cyrene --> Neon
  Phone --> Neon
  Cyrene --> Chat
  Cyrene --> TTS
  Kafka --> Discord["Discord"]
  Himiko --> Discord
  Cipher --> Discord
  Silver --> Discord
  Cyrene --> Discord
  Phone -->|"music/voice"| Discord
```

**Seven accounts:** website (static site + API/worker service) + five Render bot accounts (cipher, cyrene, himiko, kafka, silverwolf) + the Robin root. If Robin stays on the phone, the Robin Render account is not needed and the fleet is six Render accounts plus the phone; if music is dropped, Robin is not deployed. The user must choose which "seven" means (§9).

## 4. Root map

| Root | Source | Host | Service | Dockerfile / publish | Health | Notes |
|---|---|---|---|---|---|---|
| **Website** | `website/dashboard` + `website/api` + `website/workers` | Render account 1 | Static site + free web service | static publish `website/dashboard/out`; API `website/api/Dockerfile` | static built-in / `/healthz` | Static site has no 0.1 CPU/512 MB instance. API + worker share one 512 MB service; measure. |
| **Cipher** | `cipher/gateway` | Render account 2 | `ei-point-commerce` | `cipher/gateway/Dockerfile` | `/health/live` | Existing blueprint. |
| **Cyrene** | `cyrene/gateway` | Render account 3 | `ei-point-cyrene` | `cyrene/gateway/Dockerfile` | `/health/live` | New blueprint; Edge/free TTS; persona; audio-only `/speak`; live `/tts` off. |
| **Himiko** | `himiko/gateway` | Render account 4 | `ei-point-himiko` | `himiko/gateway/Dockerfile` | `/health/live` | Existing blueprint. |
| **Kafka** | `kafka/gateway` | Render account 5 | `ei-point-kafka` | `kafka/gateway/Dockerfile` | `/health/live` | Existing blueprint; only Kafka gateway. |
| **Robin** | `robin/gateway` | **Phone (free)** or not deployed | full Robin | current phone/proot setup | local `/health/live` | Free Render cannot run it. The phone is the only proven free host; drop music is the alternative. |
| **SilverWolf** | `silver-wolf/gateway` | Render account 6 | `ei-point-community` | `silver-wolf/gateway/Dockerfile` | `/health/live` | Existing blueprint. |

`kafka/security` and `kafka/moderation` are not roots and must not be deployed. Keep them as build-time libraries for Kafka until the 61 legacy-behavior-map references are remapped (§5.3).

## 5. Cross-cutting changes

### 5.1 Per-root build and image size

1. Add `website/dashboard/public/media` to `.dockerignore` (the static site build does not use Docker). This removes 118 MB from Docker contexts but **not** from the git clone each Render build performs; moving media to R2 (§5.7) removes the clone cost.
2. Replace manual dependency build lists with `pnpm --filter "@ei-point/<app>..." build` (the `...` is required).
3. Use filtered installs where practical, then `pnpm --filter "@ei-point/<app>" deploy --prod /release`.
4. Add root scripts (`build:cipher`, `build:cyrene`, …) so CI and Docker share commands.
5. Keep `NODE_OPTIONS=--max-old-space-size=384` on single-process Node services; split the API/worker budget explicitly (§5.4).
6. Extend the CI image matrix to the six roots plus API; add a clean-clone static-export build for the website.
7. Turn off auto-deploy per service or add path filters. Each workspace has 500 build minutes/month; seven full monorepo builds per push will exhaust it.

### 5.2 Removing local AI (free providers only)

1. **Chat/search:** already hosted via `AI_PROVIDER_PRIMARY`; keep the current free-tier provider (Groq or equivalent). No local model.
2. **TTS:** add a free **Edge TTS** adapter (Microsoft's online speech service, no API key, unofficial) as the default `TTS_PROVIDER=edge`. The existing Google and OpenAI-compatible adapters remain compile-time options but are not used in the free production config. Fail closed when no provider is configured; never fall back to local models or the phone.
3. **Phone TTS is removed** from the current deployment guidance. The phone remains only as Robin's music host if the owner keeps it; Cyrene does not depend on it.
4. **Persona delivery.** Preferred: a Render secret file at `/etc/secrets/cyrene-persona.md` with `CYRENE_PERSONA_MEMORY_PATH` pointing to it. Alternative: commit the owner prompt under `project assets/cred/fine tuning/` after a secret scan and add `.dockerignore` exceptions (`!project assets/cred`, `!project assets/cred/fine tuning`, `!project assets/cred/fine tuning/Cyrene_Chat_Roleplay_Memory.md`). The reference MP3 is currently tracked; remove it from the index (`git rm --cached`) and ignore it.
5. **Readiness:** log provider/voice at startup; keep `/health/live` process-only; do not synthesize on probes.

### 5.3 Function removals

| Remove | Where | Free-tier behavior |
|---|---|---|
| **Phone-hosted Piper TTS** | `cyrene/phone.env.example`, `robin/phone.env.example`, phone docs, local TTS default | Edge TTS (or another free API). |
| **720p MP4 `/speak`** | `cyrene/gateway/src/voice-video.ts` | Audio-file attachment (MP3/OGG). Keep the renderer behind `CYRENE_SPEAK_VIDEO=1` (off). |
| **Live voice-channel `/tts`** | `cyrene/gateway/src/index.ts` | Disabled with an honest message; `CYRENE_LIVE_VOICE=0`. 0.1 CPU cannot do real-time Opus. |
| **Legacy security/moderation gateways** | `kafka/security`, `kafka/moderation` | Do not deploy; keep the packages as Kafka build-time libraries. Deleting them now breaks 61 feature-coverage rows. |
| **Robin Lavalink rewrite** | — | **Not needed if Robin stays on the phone** (current full player is proven). Only if the owner later funds a Lavalink host. |
| **Robin dead `/search`** | `robin/gateway/src/main.py` | Delete the handler; `/play` stays link-only. Optional cleanup. |
| **Pocket TTS gate / VPS scripts** | `scripts/verify-project.mjs`, `scripts/lib/operations.mjs` | Remove the `python-pocket` mandatory gate and the `tts` release service. |
| **Dead Cyrene paths** | `playTtsAudio`, `ttsStatus` | Delete if unused. |

**Not removed:** chat, persona/threads, `/search` (AI answer), `/ask`, `/persona`, `/reset`, `/usage`, `/model`, commerce, cards/economy, moderation, XP, announcements, website auth/checkout. Robin's music stays as-is on the phone.

### 5.4 Render services and process supervision

- **Website static site:** Render static site from the repo root; build `corepack pnpm install --frozen-lockfile && pnpm --filter "@ei-point/dashboard..." build`; publish `website/dashboard/out`. Build-time env: `NEXT_PUBLIC_API_BASE=https://<api-service>.onrender.com`, `NEXT_PUBLIC_SITE_ORIGIN`, `NEXT_PUBLIC_MEDIA_BASE_URL` (if R2).
- **API + worker web service:** `website/api/Dockerfile`, `dockerCommand: sh /app/start-api.sh`, `plan: free`, `region: singapore`, `/healthz`. Remove `MIGRATION_DATABASE_URL` (CI-only) and `EI_POINT_OWNER_ID` (not read by the API); add `DASHBOARD_MASTER_IDS`, `TRUSTED_PROXY_CIDRS`, and the CORS origin.
- **API + worker memory:** two Node processes in one 512 MB container. Phase 0 measures both; default per-process heaps API ~192 MB / worker ~128 MB; if measured total exceeds 512 MB, merge the worker into the API process. Do not claim it fits without measurement.
- **Keepalive:** Render free sleeps after 15 minutes without **inbound** traffic. Add a free uptime monitor or a GitHub Actions cron hitting `/healthz` (API) and `/health/live` (bots) every 10 minutes; probes are process-only so they do not wake Neon. This also fixes the ~1 minute cold start versus the dashboard's 20 s/5 s timeouts.
- **Worker supervision:** `start-api.sh` backgrounds the worker and waits only on the API; add a restart loop and log worker exits.
- **Blueprints to add/update:** `bot-cyrene.yaml` (new), `api.yaml` (static/CORS env, heap split, keepalive note), existing bot blueprints (`DASHBOARD_MASTER_IDS`, remove unused vars, poll values). No Robin blueprint in the free plan; no Lavalink service.
- **Render users:** seven distinct users are required for seven Hobby workspaces. The website account has a static site + one free web service; static sites do not consume instance hours.

### 5.5 Database: Neon free within budget

**Correct arithmetic.** Neon bills 0.25 CU while awake. 730 h × 0.25 = **182.5 CU-hours for 24/7 use**. A 33% duty cycle is ~243 awake hours → **~61 CU-hours**, not 240. Seven clients each waking the database for 5 minutes per hour, staggered, is ~58% duty → **~106 CU-hours**, over budget. Align the wakes.

1. **Align idle wakes:** 900 s for Kafka (moderation expiry is time-sensitive) and 3600 s for the other bots, API and worker, scheduled to the same quarter-hour boundary. Kafka's 15-minute wakes keep Neon awake ~20 min/hour → ~60 CU-hours; hourly roots add no new wake. Target ≤80 CU-hours, measure weekly.
2. **Kafka due-case cadence:** after a full expiry batch (10), schedule 300 s; after an empty batch, 900 s. Add a backlog test.
3. **Pools to 18:** API 5, five TypeScript bots ×2, worker 2, Robin 1 = 18 (not 20). Measure waits.
4. **Session advisory locks:** convert `shared/modules/moderation/src/index.ts` SQL, `kafka/gateway/src/index.ts` pool.query, `kafka/moderation/src/commands.ts` pool.query, and `kafka/security/src/lockdown.ts`/`snapshot.ts` to `pg_advisory_xact_lock` inside transactions or row leases. Update the lock tests. The migration lock can stay session-scoped because migrations use the direct URL.
5. **Retention:** in `website/workers` or a scheduled job. `ai.messages` 90 days/cap; `ai.usage_ledger` 180 days; `ops.jobs` done/dead 30 days; `ops.outbox` **published** rows 30 days (never delete unconsumed rows; dead-letter after alert); `security.incidents`/`access.control_audit` per audit policy; expired `access.sessions` and `ai.budget_reservations`.
6. **Index:** add `ai.usage_ledger` (guild/user/provider/day) index.
7. **Backups:** keep nightly `pg_dump` → restic → Drive; record size/CU-hours/egress. If free cannot hold, the fallback is a paid Neon plan or another managed Postgres (not Render free Postgres; it expires after 30 days) — this would violate the $0 rule, so measure before crossing it.
8. **Least privilege (follow-up):** fix `bootstrap-role.mjs`/`roles.sql` for the live `neondb` name before per-root credentials.

Robin on the phone still queries Neon every 15 s while a voice session is active; that keeps the database awake during playback. Account for it in the CU-hour measurement.

### 5.6 Music: phone or drop (no free Lavalink)

- **No free Lavalink host exists.** A Render free 0.1 CPU instance cannot run Lavalink or the full Robin; the measured two-session requirement is 0.546–0.556 core and 224.6 MB. The stable Lavalink 4.2.2 also has an open DAVE send-stall bug (#1222) and a Koe advisory; the fix is only in a dev build. Do not plan a Lavalink deployment on free infrastructure.
- **Free option A (recommended): keep the phone as full Robin.** It is free, already proven end-to-end (DAVE tone on 2026-11-09), and requires no code rewrite. Document it as the one exception to "everything on Render"; the phone is not a Render root and is not a backup target. Risks: single point of failure, thermals, Wi-Fi, battery, Android updates.
- **Free option B: drop music.** Do not deploy Robin; the fleet is six roots (website + five bots). This is the only way to make "everything on Render free" literally true.
- **Not recommended: a free public Lavalink node.** It routes voice through a third party, has no SLA, and DAVE/plugin support is unverified.
- If the owner later accepts one paid host, the prior Lavalink plan (pinned dev build, Wavelink 3.5.2, youtube-source/LavaSrc) remains in the v2 history and can be revived; it is not part of this $0 plan.

### 5.7 Website: Render static site + cross-origin API

This is the largest code change in the plan. The website today is a Node Next app with a same-origin `/api` rewrite. A static site has no server, so:

1. **Static export:** `next.config.mjs` → `output: 'export'`; remove the `/api` rewrite and `/system` redirects; set `images.unoptimized` (no `next/image` is used). Publish `website/dashboard/out`.
2. **Blockers to fix:** `/verify` (request-time `headers()`/server fetch) becomes a client page using the public `/api/payments/status/:id` and `/api/orders/verify` endpoints; no `INTERNAL_SERVICE_TOKEN` on the website. `/account/orders/[orderId]` becomes `/account/orders?orderId=…`. Host-level redirects replace `/system` and the `/account`/`/help` redirects (verify Render static-site redirect support).
3. **Absolute API:** `lib/api.ts` uses `NEXT_PUBLIC_API_BASE` with `credentials: 'include'`; login links become absolute `…/api/auth/login`; the OAuth callback redirects to the static site origin.
4. **CORS and cookies:** add `@fastify/cors` to the API with `origin: DASHBOARD_ORIGIN`, `credentials: true`, allowed headers including `x-csrf-token`; set the session cookie `SameSite=None; Secure` in production. Test login, CSRF, checkout and `/verify` cross-origin.
5. **Proxy IPs:** the API sees the browser directly (no Next proxy); set `TRUSTED_PROXY_CIDRS` for Render's edge and test checkout rate limiting.
6. **No Vercel:** remove Vercel from the deploy docs and env. The website is the Render static site; the API is the Render web service in the same account.
7. **Media:** 94.7 MB film on a free static site or web service can exhaust bandwidth quickly. Move film/soundtrack/posters to **Cloudflare R2 free** (10 GB storage, no egress fee) and set `NEXT_PUBLIC_MEDIA_BASE_URL` at build. Fix the doubled `/media` example and the hardcoded `/media` paths in `world.css`, `layout.tsx`, `brand-mark.tsx`, `public-nav.tsx`. Remove the binary media from git after the URLs are validated.
8. **Fallback if static export is rejected:** one Render free **web service** running Next.js + API + worker in 512 MB. That is a measured-memory risk (the repo's own envelope is 0.75 GiB Next + 0.50 GiB API + 0.50 GiB worker); do not assume it fits, and do not add an eighth account without the owner's approval.

### 5.8 Secrets per root

| Root | Required | Must never be present |
|---|---|---|
| Website (static) | `NEXT_PUBLIC_API_BASE`, `NEXT_PUBLIC_SITE_ORIGIN`, `NEXT_PUBLIC_MEDIA_BASE_URL` | `DATABASE_URL`, session/vault secrets, bot tokens, AI/TTS keys |
| API + worker | `DATABASE_URL`, `SESSION_SECRET`, `CSRF_SECRET`, `VAULT_SECRET`, `INTERNAL_SERVICE_TOKEN`, Discord OAuth ID/secret, `OAUTH_REDIRECT_URL`, `DASHBOARD_ORIGIN`, `DASHBOARD_ADMIN_IDS`, `DASHBOARD_MASTER_IDS`, `TRUSTED_PROXY_CIDRS`, commerce/payment env, six bot tokens (interim) | `MIGRATION_DATABASE_URL` (CI only) |
| Cipher | `BOT_TOKEN`, `DATABASE_URL`, `GUILD_ALLOWLIST`, `EI_POINT_OWNER_ID`, `DASHBOARD_MASTER_IDS`, payment env, staff channel | AI/TTS/OAuth keys |
| Cyrene | `BOT_TOKEN`, `DATABASE_URL`, `GUILD_ALLOWLIST`, `EI_POINT_OWNER_ID`, `DASHBOARD_MASTER_IDS`, `AI_PROVIDER_PRIMARY*`, `TTS_PROVIDER=edge`, `CYRENE_PERSONA_MEMORY_PATH` | OAuth client secret, payment env |
| Himiko | `BOT_TOKEN`, `DATABASE_URL`, `GUILD_ALLOWLIST`, `EI_POINT_OWNER_ID`, `DASHBOARD_MASTER_IDS` | AI/TTS/OAuth keys |
| Kafka | `BOT_TOKEN`, `DATABASE_URL`, `GUILD_ALLOWLIST` (two IDs), `EI_POINT_OWNER_ID`, `DASHBOARD_MASTER_IDS` | AI/TTS/OAuth keys |
| Robin (phone) | current phone env (`BOT_TOKEN`, `DATABASE_URL`, guild IDs, cache bounds) | AI/TTS/OAuth keys |
| SilverWolf | `BOT_TOKEN`, `DATABASE_URL`, `GUILD_ALLOWLIST` (two IDs), `EI_POINT_OWNER_ID`, `DASHBOARD_MASTER_IDS` | AI/TTS/OAuth keys |

Add missing keys to `.env.example` (`GUILD_ALLOWLIST`, `COMMUNITY_GUILD_ALLOWLIST`, `BOT_KEY`/`BOT_TOKEN`, `DASHBOARD_MASTER_IDS`, `NEXT_PUBLIC_API_BASE`, `NEXT_PUBLIC_SITE_ORIGIN`, `TRUSTED_PROXY_CIDRS`). Remove variables no source reads (`CLOUDFLARE_TUNNEL_TOKEN`, `TAILSCALE_FUNNEL_HOSTNAME`, `EMBED_WORKER_*`).

## 6. Phased implementation (each phase carries its tests and docs)

| Phase | Work | Files | Exit gate |
|---|---|---|---|
| **0 — Baseline and measurement** | Record revisions, services/health, Neon CU-hours/size/rows, API+worker RSS/CPU on the real free instance, per-bot RSS, media clone cost, build minutes. No code. | audit note | Measured baseline; the API/worker memory decision is evidence-based. |
| **1 — Build hygiene** | Slim Docker context; filtered install/build; root scripts; CI image matrix; path-filtered deploys; remove the dead Pocket gate. | `.dockerignore`, `<root>/*/Dockerfile`, `package.json`, `scripts/verify-project.mjs`, `tests/operations/verify-project.test.mjs`, `.github/workflows/verify.yml` | Every root builds from a clean clone; suite green after gate updates. |
| **2 — Local AI removal + Cyrene** | Edge TTS adapter; fail-closed default; phone TTS removed; persona delivery; `git rm --cached` the reference MP3; audio-only `/speak`; live `/tts` off; dead paths. Update Cyrene tests and `lightweight.test.mjs` phone assertions. | `cyrene/gateway/src/tts.ts`, `index.ts`, `voice-video.ts`, `Dockerfile`, `.env.example`, `cyrene/phone.env.example`, `scripts/lib/operations.mjs`, `tests/runtime/lightweight.test.mjs`, `cyrene/gateway/src/*.test.ts`, `.gitignore` | Cyrene starts with the persona, synthesizes via Edge TTS, `/speak` returns audio, no loopback request. |
| **3 — Website static export + API CORS** | `output: 'export'`; fix `/verify`, order route, redirects; absolute API base; CORS/cookie/OAuth changes; remove Vercel; R2 media URLs. Tests in this phase. | `website/dashboard/next.config.mjs`, `app/verify/page.tsx`, `app/account/orders/*`, `lib/api.ts`, `components/login-screen.tsx`, `components/checkout.tsx`, `website/api/src/app.ts`, `package.json`, tests | Static `out/` builds; login, checkout, verify and account calls work cross-origin from the static site; no Vercel. |
| **4 — Render roots** | Website static site + API/worker service; Cyrene blueprint; update existing bot blueprints; heap split/supervision; keepalive; env cleanup; render-user setup. Docs/tests in this phase. | `<root>/render.yaml`, `start-api.sh`, `docs/operations/render-vercel.md` (rename/rewrite), `docs/operations.md`, `docs/bot-identities.md`, `tests/runtime/lightweight.test.mjs` | Seven accounts have their intended services; API/worker measured total ≤512 MB or the merged fallback is recorded; website reaches API; no paid service. |
| **5 — Neon hardening** | Aligned wakes; Kafka due-case cadence; pools 18; xact locks; retention; usage index; blueprint poll values; docs/neon.md. Tests in this phase. | bot entrypoints, `kafka/gateway/src/index.ts`, `shared/modules/moderation/src/index.ts`, `kafka/security/src/lockdown.ts`/`snapshot.ts`, `website/api/src/app.ts`, `website/workers/src/index.ts`, `infra/postgres/migrations/*`, `infra/render/*.yaml`, `docs/operations/neon.md`, lock tests | A representative week is ≤80–100 CU-hours (or the paid fallback is explicitly approved); no lock/pool errors; moderation backlog drains. |
| **6 — Media externalization** | R2 bucket; upload film/soundtrack/posters; `NEXT_PUBLIC_MEDIA_BASE_URL`; fix hardcoded `/media`; remove media from git; bandwidth check. | `website/dashboard/components/media.ts`, `world.css`, `layout.tsx`, `brand-mark.tsx`, `public-nav.tsx`, `.env.example`, `.dockerignore` | Website loads media from R2; no `/media` 404s; no large binaries in the repo. |
| **7 — Final verification and cutover** | Full suite, feature coverage, per-root builds, deploy order, health/soak, audit record. | tests/docs/audit | All gates pass; audit records revision, service names, health, digests. |

Deploy order: API/worker → static site → Cyrene → Cipher/Himiko/Kafka/SilverWolf → Robin (phone, unchanged). Do not deploy a root until its phase's tests and docs are green.

## 7. Tests and docs to update (by phase)

- **Phase 1:** `scripts/verify-project.mjs`, `tests/operations/verify-project.test.mjs` — remove the `python-pocket` gate, update the pinned mandatory list.
- **Phase 2:** `tests/runtime/lightweight.test.mjs` — remove phone/local-TTS assertions; `cyrene/gateway/src/tts.test.ts` and provider tests — Edge TTS and fail-closed default; live-`/tts` test — disabled.
- **Phase 3:** dashboard build/static-export tests; API CORS/cookie tests; login/checkout/verify cross-origin; `website/api/src/app.ts` OAuth default route (`/account/servers`).
- **Phase 4:** `tests/runtime/lightweight.test.mjs` — seven-service layout, heap split, keepalive; `tests/operations/verify-project.test.mjs` — CI build lines.
- **Phase 5:** `kafka/moderation/src/commands.test.ts` — lock SQL; `tests/runtime/lightweight.test.mjs` — poll defaults; Kafka backlog test.
- **Docs in the phase that changes them:** `README.md`, `docs/phase-gates.md`, `docs/operations.md`, `docs/operations/render-vercel.md` (rewrite for Render static site; remove Vercel), `docs/operations/neon.md`, `docs/operations/phone-hosting.md` (keep as Robin's host/archive Cyrene TTS), `docs/bot-identities.md`, `docs/bot-command-catalog.md`, `docs/security.md`, `docs/legacy-functions-rollout.md`, `docs/feature-matrix.md`.
- **Every phase:** `pnpm test`, `pnpm typecheck`, `node scripts/check-feature-coverage.mjs` (179 rows), per-root Docker builds, and a clean `next build` static export.

## 8. Acceptance checklist

- [ ] Seven distinct Render users (or the approved alternative) hold the intended services; no paid service is used.
- [ ] The website is a Render static site; the API + worker are one Render free web service in the same account; the site calls the API with CORS and cookies working.
- [ ] No Vercel dependency, no paid Lavalink, no local model, no Piper/sherpa bridge, no `127.0.0.1:6006` in production.
- [ ] Cyrene chat, `/search` and `/speak` work via hosted APIs; Edge TTS (or the chosen free provider) is configured; persona loads; live `/tts` is disabled with an honest response.
- [ ] Robin is either the documented phone exception (music works) or not deployed (music dropped); the choice is recorded.
- [ ] API + worker measured total RSS stays within 512 MB with the chosen heap split, or the merged fallback is recorded.
- [ ] A keepalive hits every Render service at least every 10 minutes; a 15+ minute idle followed by a dashboard request succeeds.
- [ ] Neon stays ≤80–100 CU-hours for a representative week after alignment; or the paid fallback is explicitly approved.
- [ ] Media is served from R2; no large binaries remain in git; no `/media` 404s.
- [ ] All tests, typechecks, feature coverage (179 rows), per-root Docker builds, and the static export pass.
- [ ] The audit records the deployed revision, service names, health, and any image digests.

## 9. Risks and open gates

1. **Website shape.** A Render static site requires the static-export/CORS/auth refactor; a Render free **web service** for Next means 0.1 CPU/512 MB and 5 GB bandwidth, and cannot host the API as a second free service in the same account. The owner must choose static (recommended) or a combined 512 MB web service.
2. **Seven accounts.** Render allows five Hobby workspaces per user; seven free roots require seven distinct users or a paid workspace. This is an operator prerequisite.
3. **Music.** There is no free Lavalink host. Keep the phone (proven, one exception) or drop music. A public Lavalink node is not recommended. This determines whether the Robin root exists.
4. **TTS.** Edge TTS is free but unofficial and can change; Google/OpenAI TTS are paid or require billing. The owner must accept Edge TTS or name another free API.
5. **API/worker 512 MB.** Two Node processes in one free service; measure and split heaps, merge the worker, or accept the risk. The repo's own envelope is larger than 512 MB.
6. **Neon free budget.** Seven roots can exceed 100 CU-hours unless wakes are aligned; Kafka's 900 s floor and the hourly others must be measured.
7. **Render free limits.** 5 GB bandwidth/workspace, 500 build minutes/workspace, sleep, "not for production", service-initiated-traffic suspension. This is a $0 best effort, not a production SLA.
8. **Static site bandwidth.** Verify Render's static-site bandwidth allowance; the 94.7 MB film can exhaust it. R2 is the safe path.
9. **API holds all six bot tokens.** Splitting accounts does not isolate secrets; token custody is a follow-up.
10. **Persona ownership.** Committing the owner prompt requires approval and a secret scan; the secret-file route avoids git but adds an operator step.
11. **Cold starts and keepalive.** Render wake is ~1 minute; the dashboard's 20 s/5 s timeouts need a retry or the keepalive.
12. **Stale docs/tests.** Each phase must update its tests/docs or the suite will encode the old Vercel/phone design.

## 10. Cost sketch (all free)

| Item | Expected |
|---|---|
| Website Render static site | $0 |
| API + worker Render free web service | $0 |
| Five bot Render free services | $0 (one always-on service per Hobby workspace) |
| Robin | $0 on the phone (documented exception) or not deployed |
| Neon free PostgreSQL | $0 (100 CU-hours/month; watch the cap) |
| Edge TTS | $0 (unofficial; verify availability) |
| Hosted chat API | Free tier (Groq or equivalent); watch rate limits |
| Cloudflare R2 | $0 within 10 GB storage and free egress |
| GitHub Actions (migrations, backup, keepalive) | $0 within the free allowance |
| Lavalink / Vercel Pro / paid instances | **Not used** |

No paid service is part of this plan. Free-tier limits are accepted risks, not guarantees.

## Appendix A — Per-root env (new/changed)

- **Static site:** `NEXT_PUBLIC_API_BASE=https://<api-service>.onrender.com`, `NEXT_PUBLIC_SITE_ORIGIN`, `NEXT_PUBLIC_MEDIA_BASE_URL` (R2).
- **API/worker:** `NODE_OPTIONS` split per process (API ~192 MB, worker ~128 MB) until measured; `DASHBOARD_MASTER_IDS`, `TRUSTED_PROXY_CIDRS`, `DASHBOARD_ORIGIN` (static site origin); keep `PORT`, `DATABASE_URL`, sessions, OAuth, commerce and the interim bot tokens.
- **Cyrene:** `TTS_PROVIDER=edge`, `CYRENE_PERSONA_MEMORY_PATH=/etc/secrets/cyrene-persona.md`, `CYRENE_SPEAK_VIDEO=0`, `CYRENE_LIVE_VOICE=0`, `AI_PROVIDER_*`, `DATABASE_URL`, guild/owner vars.
- **Cyrene (if committing the persona):** `.dockerignore` exceptions for `project assets/cred` and the persona file; copy to `/app/assets/cyrene-persona.md`.
- **All bots:** `DASHBOARD_MASTER_IDS`; idle floor 3600 s (Kafka 900 s); `BOT_ACTIVE_POLL_SECONDS=5`.
- **Robin (phone):** current phone env; no Lavalink variables.

## Appendix B — Evidence index

- Render limits, plans, current blueprints: `docs/operations.md`, `docs/operations/render-vercel.md`, `infra/render/*.yaml`, Render free/plans/team docs (fetched 2026-11-28).
- Cyrene TTS/persona: `cyrene/gateway/src/tts.ts`, `index.ts`, `voice-video.ts`, `Dockerfile`, `.dockerignore`.
- Robin benchmark/phone: `docs/audits/2026-11-09-robin-pool-capacity-benchmark.md`, `docs/operations/phone-hosting.md`, `robin/bench/results/summary.json`.
- Database: `docs/operations/neon.md`, `infra/postgres/migrations/*`, `website/api/src/app.ts`, `website/workers/src/index.ts`, `shared/modules/moderation/src/index.ts`.
- Website/API coupling: `website/dashboard/next.config.mjs`, `website/dashboard/Dockerfile`, `website/dashboard/lib/api.ts`, `website/dashboard/app/verify/page.tsx`, `website/api/src/app.ts`.
- Media: `website/dashboard/components/media.ts`, `website/dashboard/public/media`, `.dockerignore`.
- Tests/coverage: `tests/runtime/lightweight.test.mjs`, `scripts/verify-project.mjs`, `tests/operations/verify-project.test.mjs`, `docs/audits/legacy-behavior-map.json`.
- Prior proposals: `project assets/cred/redesign infrastructure.md`; the v2 Lavalink plan in this file's git history.

## Appendix C — Decisions still needed before phases 3/4

1. **Website shape:** Render static site + API/worker (recommended) or one Render free web service running Next+API+worker (512 MB risk).
2. **Music:** keep the phone as full Robin (recommended, one exception) or drop music.
3. **TTS:** Edge TTS (free, unofficial) or another free API the owner names.
4. **Persona:** Render secret file or commit the owner prompt after a secret scan.
5. **Cyrene voice:** confirm live `/tts` off and audio-file `/speak` only.
6. **Render accounts:** confirm seven distinct Render users (or the five-workspace + paid alternative, which violates the $0 rule).
