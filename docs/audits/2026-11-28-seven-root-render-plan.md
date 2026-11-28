# Seven-root Render plan — website + six bot identities (v2, review-corrected)

**Date:** 2026-11-28. **Status:** proposed; no code or deployment changed by this document.
**Base revision:** `1fc9fe5` on `main`. The working tree also has untracked `project assets/cred/` moves and a reference MP3; §5.2 explains how they are handled.
**Goal:** split Ei Point into seven independent deploy roots — website, cipher, cyrene, himiko, kafka, robin, silver wolf — with no VPS, no local AI inference, and Render free accounts at 0.1 CPU / 512 MB.
**Revision note:** this version incorporates the 2026-11-28 adversarial review (Render limits, code-impact completeness, Lavalink/DAVE). The review corrected the account arithmetic, the Neon CU-hour math, the API/worker memory claim, the Vercel plan, and the Lavalink version gate.

## 1. Owner decisions and the constraints they carry

| # | Decision | Constraint that must be accepted |
|---|---|---|
| 1 | **Monorepo, seven deploy roots** | One git repo and pnpm workspace; each root deploys from its own directory. No package publishing. |
| 2 | **Website on Vercel; API + worker on Render** | Vercel **Hobby is non-commercial**; this site has paid checkout (membership, UPI/Razorpay/USDT). Budget **Vercel Pro (~$20/user/month)** or move the commercial site to another host. |
| 3 | **Robin: Lavalink + thin Robin on Render free** | Lavalink **4.2.0+ supports DAVE**, but stable **4.2.2** bundles Koe 3.0.0-pre6 (advisory GHSA-pw4q-x846-j45m) and has an open DAVE send-stall bug (#1222). The fix is only in the **dev build** (PR #1235, merged 2026-11-24) or a future 4.2.3. The Lavalink host is **paid**. |
| 4 | **Neon free PostgreSQL** | 100 CU-hours/project/month. Seven roots polling the database can exceed it unless their idle wakes are **aligned** and the cadence is measured. |

**Account arithmetic correction.** Render allows **five Hobby workspaces per user**. Seven free workspaces therefore require **seven distinct Render users** (separate signup and 2FA), not seven workspaces under one login. The current five-service layout already sits at the cap. Alternatives: five Hobby workspaces plus a paid workspace, or fewer roots on free. This is an operator prerequisite, not a code change.

**Free-plan reality.** Render documents free instances as **not for production**, with **5 GB bandwidth and 500 build minutes per workspace per month**, and it may suspend a free service for uncommonly high service-initiated traffic (its examples include external database access and external API calls, which every root does). The plan proceeds as a free-tier best effort, but §9 records the availability risk.

## 2. What the repository actually has today

The VPS, Compose, nginx and systemd layers are already gone (`infra/` contains only `phone/`, `postgres/` and `render/`).

- **Five Render blueprints exist:** API + worker (`infra/render/api.yaml`), Kafka, Himiko, SilverWolf, Cipher. Each is one Docker web service on `plan: free`, `region: singapore`, repo-root context, `/health/live` (API `/healthz`), `NODE_OPTIONS=--max-old-space-size=384`.
- **No blueprint exists** for the website, Cyrene (`apps/bots/ai`) or Robin (`apps/bots/music-py`).
- **Website:** Vercel, Root Directory `apps/dashboard`, install/build commands that `cd ../..`. The `/api/:path* -> API_INTERNAL_URL` rewrite is **baked at build time** (`routes-manifest.json` contains the compiled destination).
- **Cyrene:** chat and `/search` already use a hosted OpenAI-compatible provider. **TTS defaults to the phone's local Piper/sherpa bridge** (`TTS_PROVIDER` unset → `http://127.0.0.1:6006/tts`); Google and OpenAI-compatible TTS adapters exist. The persona file (22,309 bytes) is excluded by `.dockerignore`, so a clean image cannot become ready.
- **Robin:** Python/discord.py, yt-dlp + FFmpeg. The 2026-11-09 benchmark measured **0.546–0.556 CPU core for two sessions**, 224.6 MB peak RSS, and recommends ≥1.2 CPU. It is on the phone; **no Lavalink/Wavelink code exists in the repo**.
- **Database:** one shared Neon PostgreSQL database, 10 schemas / 52 tables. Baseline pools: API 10, worker 2, each TypeScript bot 5, Robin 1 — up to **38 connections**. Idle polls are 900 s.
- **Secrets:** the API/worker service holds **all six bot tokens** for channel-permission checks and dashboard embed delivery.
- **Media:** `apps/dashboard/public/media` is **118.37 MiB** (94.7 MB 1080p film, 25.8 MB 540p film, 3.0 MB soundtrack). `.dockerignore` does **not** exclude it; it remains in the git clone even if Docker ignores it.
- **Tests/docs are partly stale:** `tests/runtime/lightweight.test.mjs` hard-codes five blueprints, 900 s polls and the phone env files; `scripts/verify-project.mjs` still makes the deleted Pocket TTS service a mandatory gate; README/phase-gates still mention the retired VPS.

## 3. Target topology

```mermaid
flowchart TD
  subgraph Edge["Public edge"]
    Web["Vercel Pro · Next.js website root"]
  end

  subgraph Render["Render free accounts · 0.1 CPU / 512 MB each"]
    API["Web account · Fastify API + worker"]
    Kafka["Kafka"]
    Himiko["Himiko"]
    Cipher["Cipher"]
    Silver["SilverWolf"]
    Cyrene["Cyrene"]
    Robin["Robin · thin client"]
  end

  subgraph Paid["Paid / external"]
    LL["Lavalink 4.2.x dev+ · paid 1c-2g"]
    Neon[("Neon PostgreSQL")]
    Chat["Hosted chat API"]
    TTS["Hosted TTS API"]
  end

  Web -->|"/api rewrite"| API
  API --> Neon
  Kafka --> Neon
  Himiko --> Neon
  Cipher --> Neon
  Silver --> Neon
  Cyrene --> Neon
  Robin --> Neon
  Cyrene --> Chat
  Cyrene --> TTS
  Robin -->|"gateway + commands"| Discord["Discord"]
  Robin -->|"voice state + play"| LL
  LL -->|"Opus / DAVE"| Discord
  Kafka --> Discord
  Himiko --> Discord
  Cipher --> Discord
  Silver --> Discord
  Cyrene --> Discord
```

**Seven Render accounts:** six bot accounts + one web/API account. Each account is one Hobby workspace with one always-on free service. The website itself is Vercel; the website root's Render account runs the API + worker. **Seven distinct Render users are required** because one user may own at most five Hobby workspaces.

## 4. Root map

| Root | Source | Host / account | Service | Dockerfile | Health | Notes |
|---|---|---|---|---|---|---|
| **Website** | `apps/dashboard` | Vercel Pro + Render account 7 | Next.js + Fastify API + worker | `apps/dashboard/Dockerfile` (local only) / `apps/api/Dockerfile` | Vercel / `/healthz` | The website holds no DB or bot secrets. `API_INTERNAL_URL` must be the real API URL at build. |
| **Cipher** | `apps/bots/commerce` | Render account 1 | `ei-point-commerce` | `apps/bots/commerce/Dockerfile` | `/health/live` | Existing blueprint; remove unused vars. |
| **Cyrene** | `apps/bots/ai` | Render account 2 | `ei-point-cyrene` | `apps/bots/ai/Dockerfile` | `/health/live` | New blueprint; hosted TTS; persona; audio-only `/speak`; live `/tts` off on free tier. |
| **Himiko** | `apps/bots/himiko` | Render account 3 | `ei-point-himiko` | `apps/bots/himiko/Dockerfile` | `/health/live` | Existing blueprint. |
| **Kafka** | `apps/bots/kafka` | Render account 4 | `ei-point-kafka` | `apps/bots/kafka/Dockerfile` | `/health/live` | Existing blueprint; only Kafka gateway for this identity. |
| **Robin** | `apps/bots/music-py` | Render account 5 | `ei-point-robin` | `apps/bots/music-py/Dockerfile` | `/health/live` | Thin client; Lavalink is a **paid** service in the same workspace or a separate host. |
| **SilverWolf** | `apps/bots/community` | Render account 6 | `ei-point-community` | `apps/bots/community/Dockerfile` | `/health/live` | Existing blueprint. |

`apps/workers` stays co-located with the API on the web account; it has no root of its own. `apps/bots/security` and `apps/bots/moderation` are not roots and must not be deployed; keep them as build-time libraries for Kafka until the feature map is remapped (§5.3).

## 5. Cross-cutting changes

### 5.1 Per-root build and image size

Every Dockerfile copies the whole repo (including 118 MB of media), installs every workspace, then builds manually enumerated dependency lists. Seven accounts repeat that.

1. Add `apps/dashboard/public/media` to `.dockerignore`. This removes 118 MB from the **Docker build context**, but **not from the git clone** Render performs before building. Moving the film/soundtrack out of git is the only way to remove the clone cost (§5.7).
2. Replace manual dependency lists with the verified closure:
   `pnpm --filter "@ei-point/<app>..." build` (the `...` is required; a bare filter does not build dependencies first).
3. Use a filtered install where practical: `pnpm install --filter "@ei-point/<app>..." --frozen-lockfile`, then the filtered build, then `pnpm --filter "@ei-point/<app>" deploy --prod /release`.
4. Add one root script per app (`build:cipher`, `build:cyrene`, …) so CI and Docker share commands.
5. Keep `NODE_OPTIONS=--max-old-space-size=384` on single-process Node services. Split the API/worker budget explicitly (§5.4).
6. Extend the CI image matrix to the six roots plus API; add a clean-clone `next build` check for the website.
7. Turn off auto-deploy per service or add path filters. Each workspace has **500 build minutes/month**; seven full monorepo builds on every push will exhaust it.

### 5.2 Removing local AI

Chat and `/search` are already hosted. The only local inference left is TTS.

1. **Hosted TTS, fail closed.** In the Cyrene root set `TTS_PROVIDER=google` (`GOOGLE_TTS_API_KEY`, `GOOGLE_TTS_VOICE`) or `TTS_PROVIDER=openai` (`TTS_PROVIDER_URL`, `TTS_PROVIDER_KEY`, `TTS_PROVIDER_MODEL`). Change the code default from `local` to **`TTS_UNCONFIGURED`** so a missing provider cannot silently target loopback. Keep the local adapter for development behind an explicit value.
2. **Retire the phone from production.** Remove `infra/phone/*` and the phone runbook from current deployment guidance; archive them as historical. Delete `TTS_URL=http://127.0.0.1:6006/tts` from `.env.example` and Render config. The phone may be used only as a short-lived test host, not as a fallback dependency (§5.6).
3. **Deliver the persona.** `CYRENE_PERSONA_MEMORY_PATH` must point at a readable 1 B–32 KiB file with sections 1-7, 9, 10. Two supported routes:
   - **Preferred: Render secret file** at `/etc/secrets/cyrene-persona.md`, set `CYRENE_PERSONA_MEMORY_PATH` to it. No persona text in git; one operator step per account.
   - **Alternative: commit the owner prompt** under `project assets/cred/fine tuning/` after a secret scan, then add `.dockerignore` exceptions (`!project assets/cred`, `!project assets/cred/fine tuning`, `!project assets/cred/fine tuning/Cyrene_Chat_Roleplay_Memory.md`) and copy it in the Cyrene Dockerfile to `/app/assets/cyrene-persona.md`.
   - **Reference audio:** the MP3 is currently **tracked** at `project assets/cred/[Cyrene …].mp3`. Remove it from the index (`git rm --cached`), add an ignore rule, and keep only the persona markdown in any commit. This does not rewrite history.
4. **Provider readiness.** Log the selected TTS provider/voice at startup and add a startup presence check. `/health/live` stays process-only; never synthesize on a probe.
5. **No silent fallback.** Keep fail-closed behavior; remove stale local-model comments from `.env.example`, `scripts/lib/operations.mjs`, and the phone docs.

### 5.3 Function removals (the actual user-visible changes)

These are removals, not rewrites. Each needs a short owner sign-off because it changes what users see.

| Remove | Where | Replacement / behavior |
|---|---|---|
| **Phone-hosted Piper TTS** | `infra/phone/`, phone docs, local TTS default | Hosted Google/OpenAI-compatible TTS. `/speak` keeps working. |
| **720p MP4 rendering for `/speak`** | `apps/bots/ai/src/voice-video.ts`, `sendAudio` | Send synthesized audio as an MP3/OGG attachment. Keep the renderer behind `CYRENE_SPEAK_VIDEO=1`; it stays off on the free tier. |
| **Live voice-channel `/tts` on the free tier** | `apps/bots/ai/src/index.ts` session reader | Disable with an honest "live voice requires the paid tier" answer. Keep the code behind `CYRENE_LIVE_VOICE=1`; 0.1 CPU cannot decode/encode in real time. |
| **Legacy security/moderation gateway processes** | `apps/bots/security`, `apps/bots/moderation` | Do **not** delete the packages yet: 61 legacy-behavior-map references point at them and `check-feature-coverage` fails on missing paths. Remove them from the deployment roster and docs; keep them as Kafka build-time libraries. A later change can move the code into Kafka/packages and remap all 61 rows. |
| **Robin full playback stack** | `apps/bots/music-py` yt-dlp/FFmpeg/discord.py voice path | Thin Robin + Lavalink (§5.6). Keep the queue/panel/commands/DB gate/health. |
| **Robin dead `/search` handler** | `apps/bots/music-py/src/main.py` `cmd_search` | Delete the handler and definition; `/play` stays link-only. |
| **Pocket TTS gate and stale VPS scripts** | `scripts/verify-project.mjs`, `tests/operations/verify-project.test.mjs`, `scripts/lib/operations.mjs` | Remove the `python-pocket` mandatory gate and the `tts` release service; update the pinned gate list. |
| **Dead Cyrene paths** | `playTtsAudio`, `ttsStatus` | Delete if unused after the TTS changes. |

**Not removed:** chat, persona memory/threads, `/search` (AI answer, not web search), `/ask`, `/persona`, `/reset`, `/usage`, `/model`, commerce, cards/economy, moderation, XP, announcements, website auth/checkout. The product-spec mismatch on `/translate` and the legacy Cyrene commands is a separate reconciliation.

**Cyrene image decision:** keep `ffmpeg`, `@discordjs/voice` and `opusscript` in the image for now. The free-tier flags keep them from running, and removing the imports is a larger refactor. The "slim image" goal is deferred; a paid variant can re-enable the flags.

### 5.4 Render blueprints and process supervision

Add or update:

- `infra/render/bot-cyrene.yaml` — `apps/bots/ai/Dockerfile`, `plan: free`, `region: singapore`, `/health/live`, all chat/TTS/persona env, `CYRENE_SPEAK_VIDEO=0`, `CYRENE_LIVE_VOICE=0`.
- `infra/render/bot-robin.yaml` — `apps/bots/music-py/Dockerfile`, `plan: free`, `/health/live`, `LAVALINK_URL`/`LAVALINK_PASSWORD`/`LAVALINK_SECURE`, `CACHE_MAX_BYTES=524288000` (or no cache), DB/guild env.
- `infra/render/api.yaml` — keep API + worker in one service; remove `MIGRATION_DATABASE_URL` (CI-only) and `EI_POINT_OWNER_ID` (not read by the API); add `DASHBOARD_MASTER_IDS`; keep the six bot tokens only until token custody is revisited.
- Existing bot blueprints — add `DASHBOARD_MASTER_IDS`, remove variables the bot does not read (e.g. `INR_PER_USDT` on Cipher), set poll values to the Phase 4 values.
- **Lavalink paid service:** put it in the Robin workspace as a **paid** service (for example Render 1c-2g, $25/month), or on a separate paid host. A paid service does not consume the free 750-hour allowance; keep Robin as the only free service in that workspace.

**API + worker memory is an unresolved blocker.** `start-api.sh` runs two Node processes in one 512 MB container with one 384 MB heap cap, while the repo's planning envelope assigns API 0.50 GiB and worker 0.50 GiB. Do not claim it fits. Phase 0 must measure both. The default fix is per-process heaps (API ~192 MB, worker ~128 MB) and a measured total-RSS gate; if the measurement exceeds 512 MB, **merge the worker into the API process** or move it to a paid instance (1c-2g, $25). Add the measurement to the acceptance record.

**Worker liveness.** Render free spins a service down after 15 minutes without **inbound** traffic; a worker's timers and outbound DB calls do not count. Add an external scheduler/uptime monitor hitting `/healthz` (API) and `/health/live` (bots) every 10 minutes. A single GitHub Actions cron with a matrix is enough (about 1,440 runs/month, within the free Actions allowance), or use a free uptime service. This also removes the 30–60 s cold-start failure for dashboard requests. Keep the probes process-only so they do not wake Neon.

**Worker supervision.** `start-api.sh` backgrounds the worker and waits only on the API. Add a restart loop and log worker exits; otherwise embed delivery and commerce expiry stop silently while the service looks healthy.

### 5.5 Database: Neon free within budget

**Correct arithmetic.** Neon bills 0.25 CU while awake. 730 h × 0.25 = **182.5 CU-hours for 24/7 use**. A 33% duty cycle is ~243 awake hours → **~61 CU-hours**, not 240. Seven clients each waking the database for 5 minutes per hour, staggered, is ~58% duty → **~106 CU-hours**, over budget. If all idle wakes are **aligned** into the same 5-minute windows, the database is awake only those windows.

Required changes before the seventh root goes live:

1. **Align idle wakes.** Keep the 5 s burst window after Discord activity. Set the idle floor to **900 s for Kafka** (moderation expiry is time-sensitive) and **3600 s for the other bots, the API maintenance timer and the worker**, scheduled to the same quarter-hour boundary (`:00/:15/:30/:45`). Kafka's 15-minute wakes keep Neon awake ~20 min/hour → ~60 CU-hours; the hourly roots add no new wake. Target **≤80 CU-hours**, measure weekly.
2. **Kafka due-case-aware cadence.** The current loop schedules only from Discord activity and claims at most 10 expiries per tick. After a full batch, schedule 300 s; after an empty batch, schedule 900 s. Add a backlog test (>10 due cases) and record the latency change.
3. **Reduce pools to 18.** API 5, each of the five TypeScript bots 2, worker 2, Robin 1 = **18** connections (not 20). Measure waits; keep the 3 s connect / 5 s statement timeouts.
4. **Fix session-scoped advisory locks.** Sites: `packages/modules/moderation/src/index.ts` (SQL), `apps/bots/kafka/src/index.ts` (pool.query), `apps/bots/moderation/src/commands.ts` (pool.query), `apps/bots/security/src/lockdown.ts` and `snapshot.ts` (checked-out client, no transaction). Convert to `pg_advisory_xact_lock` inside explicit transactions, or use row leases. The migration lock can stay session-scoped because migrations use the direct URL. Update the lock tests.
5. **Retention.** Put it in `apps/workers` (or a scheduled job), not a one-shot migration. Suggested: `ai.messages` older than 90 days or capped rows; `ai.usage_ledger` older than 180 days; `ops.jobs` done/dead older than 30 days; `ops.outbox` **published** rows older than 30 days (never delete unconsumed rows; dead-letter after alerting); `security.incidents` and `access.control_audit` per an audit-retention policy; expired `access.sessions` and expired `ai.budget_reservations`. Add a test.
6. **Index.** Add an index on `ai.usage_ledger` for the daily guild/user/provider scans.
7. **Backups.** Keep the nightly `pg_dump` → restic → Drive workflow; record database size, row counts, monthly CU-hours and egress. If the free budget cannot hold, the fallback is Neon Launch (paid) or another managed Postgres, **not** Render free Postgres (expires after 30 days).
8. **Least privilege (follow-up).** `infra/postgres/roles.sql` defines app/worker/readonly roles, but the worker uses the app URL and the live database is `neondb`, not the hard-coded `ei_point`. Fix `bootstrap-role.mjs`/`roles.sql` before wiring per-root credentials.

### 5.6 Music: Lavalink + thin Robin

This is a **new architecture**, not a configuration change. The repo has no Lavalink/Wavelink dependency, config or test, and the 0.278 core/stream audio work moves to the Lavalink host.

- **Robin (Render free)** keeps: Discord gateway, slash commands, queue/panel state, permission/DB gate, `ai.voice_leases`, health, and the command UX. It becomes a Wavelink client (pin **`wavelink==3.5.2`**, which requires `discord.py>=2.7.0`; use `discord.py==2.7.1` **without** the `[voice]` extra).
- **Lavalink** does: track resolution, FFmpeg, Opus encode, volume/seek, voice UDP/DAVE. Pin **Lavalink >= 4.2.0**, but do **not** use stable **4.2.2** for production DAVE: it bundles Koe 3.0.0-pre6 (GHSA-pw4q-x846-j45m) and has open issue #1222 (100–400 ms send stalls). Use the **dev image built 2026-11-24** (`ghcr.io/lavalink-devs/lavalink:dev`, index digest `sha256:217a96cc0036abd9f6ad0f686ca3ebd312b3bc882ac391a7310ea468ffedc37d`) or wait for 4.2.3, and record the digest.
- **Client requirement:** Lavalink 4.2.0 added a required `channelId` field to the voice-state payload. Wavelink 3.5.1+ forwards it. Add a test asserting the player PATCH payload contains `sessionId`, `token`, `endpoint` and `channelId`.
- **Sources:** Lavalink does not resolve YouTube/Spotify out of the box. Add **youtube-source 1.18.2** (`sources.youtube: false` plus the plugin) and **LavaSrc 4.8.3** with Spotify client ID/secret if Spotify links must play; otherwise keep the current public-embed metadata resolution on Robin and send a YouTube search to Lavalink. Add a real YouTube and Spotify link to the load test.
- **Host:** no official minimum. Start at **Render 0.5c-512MB ($7)** or **1c-2g ($25)**; 1 vCPU / 1 GB is a reasonable floor for two Opus streams. The DAVE stall is not CPU-bound (it reproduces on a 12 vCPU host), so measure the dev build before scaling. The free 0.1 CPU account cannot host it.
- **Fallback:** if the dev build still stalls, the proven fallback is the **phone with full Robin** (DAVE-verified 2026-11-09) or **full Robin on Render 2c-4g ($85/month)**, which is the first tier meeting the benchmark's 1.2 CPU recommendation. A 1c-2g full Robin is below the hard recommendation and needs a fresh benchmark. The Render full-Robin UDP/DAVE path is untested.
- **Phone policy:** retire it from production; use it only as a short-lived test host. Do not list it as a runtime dependency or a fallback that the plan assumes exists.
- **Cache:** remove the 10 GiB default from the Render path. Either delete `media_cache.py` and the `CACHE_*` env with the thin client, or cap it at 512 MB. Stream-first playback needs no cache.

### 5.7 Website and media

The website stays on Vercel and keeps the same-origin `/api` rewrite. No static-export migration.

- **Plan:** budget **Vercel Pro** unless the owner confirms the site is non-commercial. Hobby is not compliant with paid checkout.
- **Build command:** use `pnpm --filter "@ei-point/dashboard..." build` (or build `@ei-point/contracts` first). The current `pnpm --filter @ei-point/dashboard build` does not build the type-only contracts `dist`, which Vercel needs.
- **API URL:** set `API_INTERNAL_URL=https://<api-service>.onrender.com` at **build** time. The Dockerfile's `http://api:3001` is a Compose hostname that does not exist on Render.
- **OAuth and secrets:** `OAUTH_REDIRECT_URL=https://<website>/api/auth/callback` belongs to the **API** environment; remove `SESSION_SECRET`, `CSRF_SECRET`, `VAULT_SECRET`, `DISCORD_CLIENT_SECRET` and `DASHBOARD_ORIGIN` from the Vercel env. The website needs only `API_INTERNAL_URL`, `NEXT_PUBLIC_SITE_ORIGIN`, `NEXT_PUBLIC_MEDIA_BASE_URL`, and optionally the server-side `INTERNAL_SERVICE_TOKEN` for `/verify`.
- **Proxy IPs:** the Vercel→Render rewrite changes the client IP. Set `TRUSTED_PROXY_CIDRS` to Vercel's egress ranges (or a documented forwarded-header configuration) and test checkout rate limiting through the rewrite.
- **Cold start:** Render wake is ~1 minute; `lib/api.ts` times out at 20 s and `/verify` at 5 s. Add a retry/loading path or the 10-minute keepalive (§5.4); raise the server-side verify timeout.
- **Post-login route:** change `apps/api/src/app.ts:488` from the nonexistent `/dashboard` to `/account/servers`; add a test.
- **Media:** 118 MiB is served by Vercel today. Before launch, move the film/soundtrack to object storage (Cloudflare R2 or Google Cloud Storage) and set `NEXT_PUBLIC_MEDIA_BASE_URL` at build time. Fix the doubled `/media` manifest example and the hardcoded `/media` paths in `world.css`, `layout.tsx`, `brand-mark.tsx` and `public-nav.tsx`. `.dockerignore` alone does not remove the git clone cost; remove the binary media from git after the URLs are validated.
- **Token custody (follow-up):** the API holds all six bot tokens. Move embed delivery/channel checks into the bot roots or a narrow token broker before claiming per-root isolation.

### 5.8 Secrets per root

| Root | Required | Must never be present |
|---|---|---|
| Website (Vercel) | `API_INTERNAL_URL` (build), `NEXT_PUBLIC_SITE_ORIGIN`, `NEXT_PUBLIC_MEDIA_BASE_URL`, optional server-side `INTERNAL_SERVICE_TOKEN` | `DATABASE_URL`, `SESSION_SECRET`, `CSRF_SECRET`, `VAULT_SECRET`, Discord client secret, bot tokens, AI/TTS keys |
| API + worker | `DATABASE_URL`, `SESSION_SECRET`, `CSRF_SECRET`, `VAULT_SECRET`, `INTERNAL_SERVICE_TOKEN`, Discord OAuth ID/secret, `OAUTH_REDIRECT_URL`, `DASHBOARD_ORIGIN`, `DASHBOARD_ADMIN_IDS`, `DASHBOARD_MASTER_IDS`, `TRUSTED_PROXY_CIDRS`, commerce/payment env, six bot tokens (interim) | `MIGRATION_DATABASE_URL` (GitHub Actions only) |
| Cipher | `BOT_TOKEN`, `DATABASE_URL`, `GUILD_ALLOWLIST`, `EI_POINT_OWNER_ID`, `DASHBOARD_MASTER_IDS`, payment presentation env, staff channel | AI/TTS/OAuth keys |
| Cyrene | `BOT_TOKEN`, `DATABASE_URL`, `GUILD_ALLOWLIST`, `EI_POINT_OWNER_ID`, `DASHBOARD_MASTER_IDS`, `AI_PROVIDER_PRIMARY*`, `AI_PROVIDER_FALLBACK*`, `TTS_PROVIDER`, `GOOGLE_TTS_API_KEY`/`TTS_PROVIDER_KEY`, `CYRENE_PERSONA_MEMORY_PATH` | OAuth client secret, payment env |
| Himiko | `BOT_TOKEN`, `DATABASE_URL`, `GUILD_ALLOWLIST`, `EI_POINT_OWNER_ID`, `DASHBOARD_MASTER_IDS` | AI/TTS/OAuth keys |
| Kafka | `BOT_TOKEN`, `DATABASE_URL`, `GUILD_ALLOWLIST` (exactly two IDs), `EI_POINT_OWNER_ID`, `DASHBOARD_MASTER_IDS` | AI/TTS/OAuth keys |
| Robin | `BOT_TOKEN`, `DATABASE_URL`, `GUILD_ALLOWLIST`, `EI_POINT_OWNER_ID`, `LAVALINK_URL`/`PASSWORD`/`SECURE`, cache bounds | AI/TTS/OAuth keys |
| SilverWolf | `BOT_TOKEN`, `DATABASE_URL`, `GUILD_ALLOWLIST` (exactly two IDs), `EI_POINT_OWNER_ID`, `DASHBOARD_MASTER_IDS` | AI/TTS/OAuth keys |

Add missing keys to `.env.example` (`GUILD_ALLOWLIST`, `COMMUNITY_GUILD_ALLOWLIST`, `BOT_KEY`/`BOT_TOKEN`, `DASHBOARD_MASTER_IDS`, `TTS_PROVIDER_MODEL`, `NEXT_PUBLIC_SITE_ORIGIN`, `TRUSTED_PROXY_CIDRS`). Remove variables no source reads (`CLOUDFLARE_TUNNEL_TOKEN`, `TAILSCALE_FUNNEL_HOSTNAME`, `EMBED_WORKER_*`).

## 6. Phased implementation (each phase carries its tests and docs)

| Phase | Work | Files | Exit gate |
|---|---|---|---|
| **0 — Baseline and measurement** | Record revisions, Render services/health, Neon CU-hours/size/rows, **API and worker RSS + CPU on the real 512 MB instance**, per-bot RSS, media clone cost, build minutes. No code. | audit note | Measured baseline; the API/worker memory decision is evidence-based, not assumed. |
| **1 — Build hygiene** | Slim Docker context; filtered install/build; root scripts; CI image matrix; path-filtered deploys; delete the dead Pocket gate. | `.dockerignore`, `apps/*/Dockerfile`, `package.json`, `scripts/verify-project.mjs`, `tests/operations/verify-project.test.mjs`, `.github/workflows/verify.yml` | Every root builds from a clean clone; Docker context no longer carries media; suite green after gate updates. |
| **2 — Local AI removal + Cyrene** | Hosted TTS fail-closed; phone templates removed; persona delivery (secret file or committed prompt + `.dockerignore` exception); `git rm --cached` the reference MP3; audio-only `/speak`; live `/tts` off; dead paths removed. Update Cyrene tests and `lightweight.test.mjs` phone assertions **in this phase**. | `apps/bots/ai/src/tts.ts`, `index.ts`, `voice-video.ts`, `Dockerfile`, `.env.example`, `infra/phone/*`, `scripts/lib/operations.mjs`, `tests/runtime/lightweight.test.mjs`, `apps/bots/ai/src/*.test.ts`, `.gitignore` | Cyrene starts on Render with the persona, synthesizes through the hosted provider, `/speak` returns audio, no loopback request, suite green. |
| **3 — Seven Render roots** | Add Cyrene/Robin blueprints; update API/bot blueprints; **split API/worker heap caps and add worker supervision**; add keepalive; Vercel Pro/env; OAuth redirect; `TRUSTED_PROXY_CIDRS`; post-login route. Remove security/moderation from the deployment roster (not from the repo). Update docs and runtime tests in this phase. | `infra/render/*.yaml`, `start-api.sh`, `apps/api/src/app.ts`, `docs/operations/render-vercel.md`, `docs/operations.md`, `docs/bot-identities.md`, `tests/runtime/lightweight.test.mjs` | Seven accounts have one healthy service each; API/worker measured total ≤512 MB or the paid/merged fallback is recorded; website reaches API; no phone dependency. |
| **4 — Neon hardening** | Aligned idle wakes; Kafka due-case cadence; pools 18; xact locks; retention; usage index; blueprint poll values; docs/neon.md. Tests in this phase. | bot entrypoints, `apps/bots/kafka/src/index.ts`, `packages/modules/moderation/src/index.ts`, `apps/bots/security/src/lockdown.ts`/`snapshot.ts`, `apps/api/src/app.ts`, `apps/workers/src/index.ts`, `infra/postgres/migrations/*`, `infra/render/*.yaml`, `docs/operations/neon.md`, lock tests | A representative week is ≤80–100 CU-hours (or a paid fallback is approved); no lock/pool errors; moderation backlog drains. |
| **5 — Lavalink spike + thin Robin** | Pin Lavalink dev digest; add youtube-source/LavaSrc; rewrite Robin as a Wavelink client; remove yt-dlp/FFmpeg voice/media cache; update **all Python tests**; add a Lavalink contract test; two-session DAVE/audio soak. | `apps/bots/music-py/*`, `requirements.txt`, `Dockerfile`, `tests/*`, `infra/render/bot-robin.yaml`, Lavalink `application.yml` | Audible two-session playback through Lavalink with no dropouts on the pinned build; fallback (phone test only or 2c-4g full Robin) recorded if it fails. |
| **6 — Website/media hardening** | Vercel Pro; contracts build; object storage for film/soundtrack; fix hardcoded `/media`; remove media from git; cold-start retry; bandwidth check. | `apps/dashboard/*`, `apps/dashboard/Dockerfile`, `.env.example`, `docs/operations/render-vercel.md` | Website loads from Vercel, media from object storage, no `/media` 404s, no commercial-plan violation. |
| **7 — Final verification and cutover** | Full suite, feature coverage, per-root Docker builds, deploy order, health/soak, audit record. | tests/docs/audit | All gates pass; audit records revision, service names, health, image digests. |

Deploy order: API/worker → Cyrene → Cipher/Himiko/Kafka/SilverWolf → Robin/Lavalink. Do not deploy a root until its phase's tests and docs are green.

## 7. Tests and docs to update (by phase)

- **Phase 1:** `scripts/verify-project.mjs`, `tests/operations/verify-project.test.mjs` — remove the `python-pocket` gate and update the pinned mandatory list.
- **Phase 2:** `tests/runtime/lightweight.test.mjs` — remove the phone/local-TTS assertions; `apps/bots/ai/src/tts.test.ts` and provider tests — fail-closed default and audio-only `/speak`; `apps/bots/ai/src/tts.test.ts` live-`/tts` join test — now disabled.
- **Phase 3:** `tests/runtime/lightweight.test.mjs` — seven blueprints, heap split, keepalive; `tests/operations/verify-project.test.mjs` — CI Docker build lines.
- **Phase 4:** `apps/bots/moderation/src/commands.test.ts` — lock/unlock SQL; `tests/runtime/lightweight.test.mjs` — poll defaults; a backlog test for Kafka.
- **Phase 5:** `apps/bots/music-py/tests/*` — delete/rewrite `test_runtime_boundary.py`, `test_ffmpeg_playback.py`, `test_playback_latency.py`, `test_playback_warmup.py`, `test_spotify_links.py`, `test_play_links.py` and the media-cache parts; keep `test_queue_state.py`, `test_music_panel.py`, `test_response_embeds.py`; rewrite `test_session_scope.py` and `test_music_service.py` against the Lavalink client; add a player PATCH contract test (sessionId/token/endpoint/channelId).
- **Phase 6:** dashboard build checks; media URL test.
- **Docs in the phase that changes them:** `README.md`, `docs/phase-gates.md`, `docs/operations.md`, `docs/operations/render-vercel.md`, `docs/operations/neon.md`, `docs/operations/phone-hosting.md` (archive), `docs/bot-identities.md`, `docs/bot-command-catalog.md`, `docs/security.md`, `docs/legacy-functions-rollout.md`, `docs/feature-matrix.md`.
- **Every phase:** `pnpm test`, `pnpm typecheck`, `node scripts/check-feature-coverage.mjs` (structural, 179 rows), and a clean Docker build for the touched roots.

## 8. Acceptance checklist

- [ ] Seven distinct Render users each run exactly one Hobby workspace with one always-on free service; the website is on Vercel Pro and reaches the API through the build-time rewrite.
- [ ] Every root returns 200 on its health path; no restart loop or OOM.
- [ ] **API + worker measured total RSS stays within 512 MB** with the chosen heap split, or the merged/paid fallback is recorded.
- [ ] A keepalive/uptime monitor hits every root at least every 10 minutes; a 15+ minute idle window followed by a dashboard request succeeds.
- [ ] No local model, Piper/sherpa bridge, phone env, or `127.0.0.1:6006` reference is required in production.
- [ ] Cyrene chat, `/search` and `/speak` work through hosted APIs; the persona loads; live `/tts` is disabled with an honest response.
- [ ] Robin plays audible audio through the pinned Lavalink dev build, including DAVE, two sessions, no dropouts; the host and digest are recorded.
- [ ] Neon stays ≤80–100 CU-hours for a representative week after alignment; or the paid fallback is approved and recorded.
- [ ] `TRUSTED_PROXY_CIDRS` is set and checkout rate limiting works through the Vercel rewrite.
- [ ] The website's film/soundtrack are externalized; media is removed from git; no `/media` 404s.
- [ ] All tests, typechecks, feature coverage (179 rows), and per-root Docker builds pass.
- [ ] The audit records the deployed revision, Render service names, health, image digests, and the Lavalink digest.

## 9. Risks and open gates

1. **Lavalink stable DAVE bug.** Stable 4.2.2 has Koe 3.0.0-pre6 (advisory) and open send-stall issue #1222. The dev build fixes it, but it is not a tagged release; pin the digest and re-test. If it still stalls, the fallback is the phone (verified) or full Robin on Render 2c-4g ($85/month); the Render full-Robin UDP/DAVE path is untested.
2. **Lavalink host and plugins.** A free 0.1 CPU account cannot host it. Budget 1c-2g ($25) or 0.5c-512MB ($7); YouTube needs youtube-source, Spotify needs LavaSrc credentials. No official minimum exists; measure.
3. **Render Hobby workspace cap.** Five workspaces per user; seven free roots need seven distinct users or a paid workspace. This is an operator prerequisite.
4. **Render free production limits.** 5 GB bandwidth/workspace, 500 build minutes/workspace, "not for production", and service-initiated-traffic suspension. Monitor and accept or budget paid.
5. **Vercel Hobby is non-commercial.** Paid checkout requires Vercel Pro (~$20/month) or another host.
6. **API/worker 512 MB.** Two Node processes in one container; measure and split heaps, merge the worker, or pay for 1c-2g.
7. **Neon free budget.** Seven roots can exceed 100 CU-hours unless wakes are aligned; the 900 s Kafka floor and 3600 s others must be measured.
8. **API holds all six bot tokens.** Splitting accounts does not isolate secrets; moving embed delivery/token custody is a follow-up.
9. **Persona ownership.** Committing the owner prompt requires approval and a secret scan; the secret-file route avoids git but adds an operator step.
10. **Media bandwidth and git size.** Vercel's free/Pro bandwidth and Render clones still carry 118 MB until media moves out of git.
11. **Cold starts.** Render wake ~1 minute vs the dashboard's 20 s timeout; the keepalive/retry is required.
12. **Stale docs/tests.** Each phase must update its tests/docs or the suite will encode the old five-bot/phone design.

## 10. Cost sketch

| Item | Expected |
|---|---|
| Six bot Render free services | $0 (one always-on service per Hobby workspace; 750 h/month each) |
| API + worker Render free service | $0 |
| Vercel | **Pro ~$20/user/month** for commercial checkout; Hobby only if non-commercial |
| Neon free PostgreSQL | $0 (100 CU-hours/month; watch the cap) |
| Lavalink host | **Render 1c-2g ~$25/month** (safe) or 0.5c-512MB ~$7 (test); paid |
| Full Robin fallback | **Render 2c-4g ~$85/month** if Lavalink fails and the phone is retired |
| Hosted chat API | Usage-based (current Groq tier) |
| Hosted TTS API | Usage-based; enforce the existing character budgets |
| GitHub Actions | Free for this volume (migrations, nightly dump, 10-minute keepalive) |
| Object storage | R2/GCS storage + egress; R2 has no egress fee |

No exact monthly total is claimed; verify Render/Vercel/TTS prices at provisioning.

## Appendix A — Per-root env (new/changed)

- **Cyrene:** `TTS_PROVIDER=google|openai`, `GOOGLE_TTS_API_KEY`/`GOOGLE_TTS_VOICE` or `TTS_PROVIDER_URL`/`KEY`/`MODEL`, `CYRENE_PERSONA_MEMORY_PATH=/etc/secrets/cyrene-persona.md` (or the baked path), `CYRENE_SPEAK_VIDEO=0`, `CYRENE_LIVE_VOICE=0`, plus the existing `AI_PROVIDER_*`, `DATABASE_URL`, guild/owner vars.
- **Robin:** `LAVALINK_URL`, `LAVALINK_PASSWORD`, `LAVALINK_SECURE`, `CACHE_MAX_BYTES=524288000` (or remove with the thin client), `PLAYLIST_MAX_TRACKS`, `DATABASE_URL`, guild/owner vars. Remove `YTDLP_FAST_PATH` and the FFmpeg/yt-dlp env.
- **API/worker:** `NODE_OPTIONS` split per process (API ~192 MB, worker ~128 MB) until measured otherwise; `DASHBOARD_MASTER_IDS`; `TRUSTED_PROXY_CIDRS`; keep `PORT`, `DATABASE_URL`, sessions, OAuth, commerce and the interim bot tokens.
- **All bots:** `DASHBOARD_MASTER_IDS` added; idle floor 3600 s (Kafka 900 s); `BOT_ACTIVE_POLL_SECONDS=5`.
- **Vercel:** `API_INTERNAL_URL=https://<api-service>.onrender.com`, `NEXT_PUBLIC_SITE_ORIGIN`, `NEXT_PUBLIC_MEDIA_BASE_URL` (if externalized), optional `INTERNAL_SERVICE_TOKEN` for `/verify`.
- **Lavalink:** `application.yml` with `sources.youtube: false`, youtube-source 1.18.2, LavaSrc 4.8.3 (Spotify client ID/secret if used), JVM heap and Opus settings.

## Appendix B — Evidence index

- Render limits, plans, current blueprints: `docs/operations.md`, `docs/operations/render-vercel.md`, `infra/render/*.yaml`, and Render's free/plans/team docs (fetched 2026-11-28).
- Vercel terms/monorepo: Vercel Terms §4 and monorepo FAQ (fetched 2026-11-28).
- Cyrene TTS/persona: `apps/bots/ai/src/tts.ts`, `index.ts`, `voice-video.ts`, `Dockerfile`, `.dockerignore`.
- Robin benchmark: `docs/audits/2026-11-09-robin-pool-capacity-benchmark.md`, `bench/robin_capacity/results/summary.json`.
- Lavalink: releases 4.2.0/4.2.2, issue #1222, PR #1235, Koe advisory GHSA-pw4q-x846-j45m, Wavelink 3.5.2, youtube-source 1.18.2, LavaSrc 4.8.3 (fetched 2026-11-28).
- Database: `docs/operations/neon.md`, `infra/postgres/migrations/*`, `apps/api/src/app.ts`, `apps/workers/src/index.ts`, `packages/modules/moderation/src/index.ts`.
- Website/API coupling: `apps/dashboard/next.config.mjs`, `apps/dashboard/Dockerfile`, `apps/dashboard/lib/api.ts`, `apps/dashboard/app/verify/page.tsx`, `apps/api/src/app.ts`.
- Media: `apps/dashboard/components/media.ts`, `apps/dashboard/public/media`, `.dockerignore`.
- Tests/coverage: `tests/runtime/lightweight.test.mjs`, `scripts/verify-project.mjs`, `tests/operations/verify-project.test.mjs`, `docs/audits/legacy-behavior-map.json`.
- Prior proposal: `project assets/cred/redesign infrastructure.md` (untracked working copy).

## Appendix C — Decisions still needed before phases 2/3/5

1. **Render accounts:** seven distinct Render users (required for seven Hobby workspaces) or five Hobby workspaces + a paid workspace.
2. **Vercel:** approve Vercel Pro (~$20/month) or choose another commercial host.
3. **Function removals:** approve live `/tts` off and MP4 `/speak` off on the free tier.
4. **Persona:** Render secret file, or commit the owner prompt after a secret scan.
5. **Lavalink:** approve the paid host (1c-2g ~$25/month) and the pinned dev build, or accept the phone/2c-4g fallback.
6. **TTS provider:** Google Cloud TTS or an OpenAI-compatible endpoint, and the default voice.
7. **Media:** move film/soundtrack to object storage now or defer with a bandwidth risk note.
