# Ei Point — redesign infrastructure

Prepared: 6 November 2026. Repository: https://github.com/xyanncat/Ei-point

Reviewed snapshot: `72080773a4d65fd7a334c3a8934fad877836eed2` on `main`.

## 1. Decision

Keep the six Discord identities, existing domain modules, PostgreSQL transactions, website film, and soundtrack. Remove local AI inference from the normal production runtime. Serve the film and audio directly from Google Cloud Storage. Use Google Cloud SQL for PostgreSQL for live business records if minimizing load on the application host is the priority; retain local PostgreSQL as the lower-bill alternative.

Start with the existing Next.js and Fastify applications. A framework rewrite is unnecessary to get the largest savings. Keep persistent Discord gateway and voice processes on one Linux host, alongside the API and workers. Build images in CI. Move toward a static public website only after a route compatibility audit.

**Confirmation boundary:** repository structure, file sizes, configuration, and the code observations below were inspected. This is a source-grounded proposed architecture, not a measured production certification. No deployed host, billing account, database size, real traffic, API voice quality, or restore operation was inspected. No infrastructure or repository source was changed for this report. RAM budgets and performance thresholds below are acceptance targets, not benchmark results.

## 2. What the repository actually contains

| Finding | Evidence in reviewed snapshot | Implication |
|---|---|---|
| Next.js 15.5.27, React 18.3.1, motion, QR generation and three font packages | `apps/dashboard/package.json` | Optimize loading boundaries before considering replacement. Package presence alone does not prove initial bundle weight. |
| 1080p film: 94,728,970 bytes; 540p film: 25,787,006 bytes; MP3: 2,987,514 bytes | Git tree entries under `apps/dashboard/public/media/` | These three files total 123,503,490 bytes: 123.50 MB / 117.78 MiB. This is stored payload, not a measured first-page transfer; browsers normally select one video. |
| A shared film and soundtrack wrap public and account routes; route scenes seek within the same film | `components/world.tsx`, `components/site-frame.tsx` | Preserve duration, scene timestamps and synchronization during compression. Keep a single player mounted across navigation. |
| Both video sources and audio remain rendered with `preload="auto"` when reduced-motion/data-saving logic suppresses playback | `components/world.tsx` | Playback suppression does not guarantee zero media downloads. Gate source attachment before loading. |
| Hidden-tab pause and reduced-motion detection already exist | `components/world.tsx` | Retain these improvements and verify actual network/decoder behavior. |
| Chat already uses an injected HTTP provider with primary/fallback, bounded prompt history, concurrency 2 and queue 20 | `packages/modules/ai/src/index.ts`, `apps/bots/ai/src/index.ts` | Reuse this abstraction. Actual deployed endpoints are unknown and may still point to a local service. |
| Chat deadlines start when provider execution starts; waiting in the queue is outside that timer | `packages/modules/ai/src/index.ts` | Add an end-to-end deadline including queue time and cancellation. |
| TTS expects a local-style `{text, voice, format}` request, raw WAV response and no provider authorization header | `apps/bots/ai/src/tts.ts` | Changing only `TTS_URL` is insufficient for most cloud APIs. Implement an adapter. |
| Translation is wired to a local Hy-MT2 HTTP endpoint and model-specific parameters/language validation | `apps/bots/ai/src/translate.ts` | Replace adapter and language mapping; retain limits and queue controls. |
| Compose includes local Pocket TTS and Hy-MT2, each with a 4 GiB limit; PostgreSQL has a 6 GiB limit | `infra/docker/compose.yml` | Removing these releases configured allowances, not proven resident RAM savings. |
| The resource checker models a 10-vCPU host, a 9-CPU application pool and no aggregate memory ceiling | `scripts/check-resource-budget.mjs` | The current resource policy is not a small-host guarantee. Update it with the deployment redesign. |
| Backups already use pgBackRest, logical dumps, integrity manifests and encrypted restic off-host copies | `infra/backup/README.md` | Extend existing recovery controls rather than creating an unrelated backup system. |
| Next rewrites `/api/*` and defines redirects; dynamic routes exist | `next.config.mjs`, account order routes | Static export is a migration, not a one-line switch. |

The approved runtime entries in the resource checker total **28.5 GiB of memory limits**. Removing the two model services reduces that sum to 20.5 GiB; moving PostgreSQL off-host reduces it to 14.5 GiB. These are arithmetic configuration totals, not actual consumption or a promise that cloud migration saves 14 GiB of resident RAM.

## 3. Approaches considered

| Approach | Advantages | Costs and constraints | Decision |
|---|---|---|---|
| Existing host + local PostgreSQL + remote AI + Google media/backups | Smallest migration; low added fixed cloud cost; existing SQL and physical backup tooling retained | Database still consumes host RAM/disk and needs maintenance | Budget fallback; also a useful first migration stage |
| Application host + Cloud SQL PostgreSQL + Google media/backups + remote AI | Removes inference and database operation from host; preserves relational model | Managed DB bill; network dependency and latency; backup tooling adaptation | Recommended target for lowest application-host load |
| Rewrite database to Firestore and move everything into functions | Managed infrastructure | Extensive SQL/transaction rewrite; long-lived Discord/voice workload remains; migration risk | Do not pursue for this lightweight redesign |

Google Drive or Sheets should not become the live transaction store. Orders, payments, inventory, trades, jobs and AI usage already depend on PostgreSQL behavior. A bucket or synchronized file does not replace those transactions. Drive can hold an additional encrypted backup export.

## 4. Proposed topology

```mermaid
flowchart TD
  Browser["Website visitor"] --> Web["Next.js website"]
  Browser --> Media["Google Cloud Storage media"]
  Web --> API["Fastify API"]
  Discord["Discord"] --> Bots["Six bot processes"]
  API --> DB["Cloud SQL PostgreSQL"]
  Bots --> DB
  Workers["Background workers"] --> DB
  Bots --> AI["External AI APIs"]
  API --> AI
  DB --> Backup["Managed recovery and separate backups"]
```

Web, API, bots and workers initially share one host. AI adapters are shared code, not a new microservice by default. Website media bytes travel directly to the browser; do not relay large files through Fastify or the Next.js server.

Keep six independent bot processes initially: shared packages already reduce code duplication, while process separation limits failure impact. Do not combine every bot simply to reduce the process count. Reconsider only after profiling gateway caches and memory.

## 5. Preserve video and audio while reducing website weight

### Delivery

1. Upload originals to a private source-media location and publish optimized derivatives under immutable versioned names. Keep the current film and soundtrack; do not shorten or replace their content without a separate product decision.
2. Create a public-media bucket containing only deliberately public film, soundtrack, posters and artwork. Keep private uploads, voice references, credentials and backups in separate private buckets.
3. Use HTTPS Cloud Storage object URLs initially, with correct MIME types and object cache metadata. Add Cloud CDN and its required serving infrastructure when traffic/custom-domain requirements justify the extra cost and setup.
4. Use `Cache-Control: public, max-age=31536000, immutable` for content-hashed media. Test byte-range responses and seeking. Do not gzip MP4/MP3 objects. Set CORS only as needed for the actual browser integration.
5. Add a media manifest/base URL to replace hardcoded local paths in `world.tsx`. Validate the new URLs before removing binaries from the web image. Exclude originals from the Docker context. Removing working-tree media does not erase Git history; history rewriting is not necessary for this migration.

### Playback and encoding

- Keep H.264 MP4 as the compatibility baseline, with fast-start metadata. Encode once in CI or an offline media job, never per request or on the production host. Evaluate newer codecs only when target devices decode them efficiently.
- Start with 540p on small/limited devices, 720p as a desktop default candidate, and 1080p as an explicit quality option. Decide using visual comparison, not resolution labels alone.
- Trial bitrate targets for the approximately 149.3-second timeline noted in source: 540p at 0.6–1.0 Mbps gives approximately 11.2–18.7 MB; 720p at 1.0–1.8 Mbps gives 18.7–33.6 MB; 1080p at 2–3 Mbps gives 37.3–56.0 MB, before container overhead. These are engineering targets, not encoded results. Preserve frame rate where reducing it damages the source.
- Keep the existing soundtrack until a listening test supports recompression; its 2.99 MB is much smaller than the film. Preserve duration and loop timing. Avoid repeated lossy re-encoding from already compressed sources when an original is available.
- Render a poster first. Leave `src`/`source` unset until motion/data preferences are known. In still mode, make zero film or soundtrack requests. Using `preload="none"` alone is not enough once autoplay starts.
- Attach one chosen rendition instead of downloading multiple renditions during quality selection. Defer audio source loading until the visitor enables sound. Provide compact persistent sound and motion controls; remember choices.
- Keep hidden-tab pause, scene seek points, muted inline playback, soundtrack synchronization and fallback posters. Test navigation before metadata is loaded, loop boundaries, audio denial, missing media, resize and returning from a hidden tab.
- Profile parallax, large blur layers, font weights and motion effects. Lazy-load account/staff/checkout/QR functionality and scope fonts. Keep essential content usable before animation loads.

Cloud hosting reduces server bandwidth/serving work; it does not remove browser video decoding, GPU use or network transfer. Encoding and playback policy address those costs.

## 6. API-based AI plan

| Capability | Proposed implementation | Compatibility gate |
|---|---|---|
| Chat/persona | Reuse the existing OpenAI-compatible HTTP adapter with a hosted provider selected through current environment settings | Verify request parameters, model ID, usage fields, response shape and persona quality; no deployed provider is assumed |
| TTS | Google Cloud Text-to-Speech adapter as the standard-voice baseline | Decode API audio output; normalize to the WAV contract first; evaluate supported voices and language quality |
| Exact Cyrene-style voice | Separate hosted custom-voice provider evaluation if required | Existing local voice-state files are not automatically portable; require permitted voice use and a listening acceptance test |
| Translation | Google Cloud Translation adapter | Map language names to supported provider codes; preserve the 500-character input cap and test expected languages |
| Speech recognition or vision, if added | Hosted API adapter, enabled on demand | Explicit capture/upload action, duration/size limits and retention rules |
| Search | A dedicated hosted search capability only if real web search is required | Current `/search` describes an AI answer without web search; do not label it verified retrieval |

Implement adapters in the existing module boundaries, e.g. `chat()`, `synthesize()`, `translate()`. Provider credentials stay on the server. Browser requests authenticate through Fastify, with user/guild authorization and quotas. Do not expose permanent provider keys in frontend environment variables.

Reuse bounded queues but add total request deadlines including waiting, HTTP cancellation, `429` handling with bounded backoff, circuit breakers and maximum response sizes. Allow one controlled provider fallback inside the original deadline. Do not silently start local models when cloud calls fail; provide text-only or unavailable responses.

Reserve usage atomically before a paid request and settle actual usage afterward. Enforce per-user, per-guild and global caps, with cost units appropriate to each provider: tokens for chat, characters/audio duration for speech and translation. An in-process queue is not a global limit if requests arrive through both website and bots; coordinate shared quotas in PostgreSQL. Avoid adding Redis solely for this purpose initially.

For voice playback, remote inference still leaves Discord connection management, buffering and potentially decoding/transcoding on the host. Retain the 8 MiB audio bound, bound session concurrency, and prefer a supported compressed provider format only after validating the Discord playback path. Ogg Opus files are not automatically interchangeable with raw Discord Opus packets.

Use a small private TTL cache keyed by tenant, text hash, voice, model version and settings when useful. Do not globally share private generated speech. Do not persist every generated file indefinitely. Keep persona prompts/memory compatible with the selected provider and disclose external processing in the privacy policy.

Update local-model error messages, slash-command descriptions, health/readiness checks, release manifests, Compose dependencies, backup inventories and tests together. Model containers and mounts leave the normal roster only after remote adapters pass staging.

## 7. Google storage design

| Data | Authoritative location | Access and lifecycle |
|---|---|---|
| Orders, payments, inventories, guild settings, jobs, sessions, AI memory/usage | Cloud SQL PostgreSQL | Server-only connection; existing transactions, constraints and idempotency retained |
| Public website film/audio/posters | Public-media Cloud Storage bucket | Immutable versioned objects; browser delivery and caching |
| Private uploads and retained generated assets | Private Cloud Storage bucket | Authorized API grants short-lived access; tenant-scoped keys and retention |
| Managed database recovery | Cloud SQL backups and PITR | Explicitly configure retention, deletion protection and restore permissions |
| Independent logical exports and durable files | Separate private backup bucket/project | Encrypted exports, manifests, restricted access and tested recovery |
| Optional extra copy | Google Drive | Encrypted completed archives only, asynchronous and off the request path |

### Cloud SQL migration

Keep the current PostgreSQL major version where supported and validate extensions, migrations and role privileges. Managed PostgreSQL does not grant unrestricted host-level/superuser control. Do not copy the custom local PostgreSQL image or assume its physical pgBackRest setup can run inside Cloud SQL.

Place the DB near the application host, not simply near the owner. Measure network round-trip time and representative multi-query operations. Connect through the Cloud SQL Auth Proxy/connector with appropriate IAM and DB credentials, or a securely configured private network. Never expose a public unauthenticated database. A local proxy does not remove DB authentication requirements.

Start with small bounded pools: proposed API max 5, each of six bots max 2, workers max 3, leaving explicit capacity for migrations, backup and administration. That is 20 application connections before other processes. Inventory actual pools and measure waits before enforcing these numbers. Use query/statement timeouts and bound retries. Database failure must not create duplicate payment settlements or inventory changes.

For cutover: restore a logical export into staging, apply compatible roles/migrations, verify row counts and representative balances, then run transactional and bot/API tests. Schedule a short write freeze for final export/import if the dataset allows. Stop old writers, restore final data, switch connection configuration and verify. If downtime is unacceptable, design logical replication separately. Never allow uncontrolled dual writers.

Rollback before new writes can restore the old connection configuration. After new writes, reconcile or reverse-migrate data before switching back; an old snapshot is not a safe automatic rollback target.

### Existing durable file migration

Phase 4 also includes the existing `artwork` volume and every persistent file consumer. Inventory readers/writers, implement a shared object-storage adapter, backfill objects with byte counts and checksums, and migrate stored references. Reconcile changes made during backfill, then switch writes under a controlled cutover. Verify database-to-object consistency, missing-object handling, permissions and restore ordering. Keep the old volume until rollback and retention gates pass. A database backup alone cannot recover these files.

### Drive clarification

Google One/Drive storage is not Cloud SQL or Cloud Storage capacity. A Drive backup requires its own authorized upload path. Service accounts cannot own files in My Drive; use an appropriate user OAuth flow or a supported Shared Drive arrangement. Account storage and API quotas apply. Retry backup uploads asynchronously and alert on age, without blocking orders or bot commands.

## 8. Backup and restore plan

For the local-PostgreSQL stage, keep existing pgBackRest and logical bundles. Configure encrypted restic off-host storage using its Google Cloud Storage backend, e.g. `gs:BACKUP_BUCKET:/ei-point`, with bucket-scoped credentials. This is a configuration example, not a created bucket. Preserve separate recovery access to the restic password.

For Cloud SQL, replace local physical/WAL backup steps with managed backup/PITR verification. Keep independent logical exports and file backups. Update `local-backup.sh`, release backup-age checks and durable-assets inventory so they no longer require a local PostgreSQL container, its volume, or retired model references. Preserve persona/private assets still needed. Retain old recovery material until migration and retention gates pass.

Proposed recovery objectives:

- Database RPO (acceptable data loss): at most 15 minutes through configured PITR, to be proven by a timed recovery drill.
- Database/service RTO (restore time): at most 2 hours, including restoring configuration, reconnecting services and functional checks.
- Independent logical export: daily, plus before schema/cutover changes. This provides up to 24-hour recovery granularity if managed PITR is unavailable; it does not itself meet the 15-minute goal.
- Backup retention proposal: 7 daily, 4 weekly and 3 monthly logical exports; a measured managed PITR window selected for cost and incident needs. Keep separate non-production restore capacity in the cost estimate.
- Restore drill monthly and before migration: fetch an off-host copy, verify hashes, restore into an isolated target, validate schema/rows/balances, restore necessary files, test login and representative bot/API operations, and record elapsed time and achieved recovery point.

Do not apply arbitrary object expiry rules to restic repository packs: snapshots may share data. Use restic-aware retention/pruning and test any bucket retention/immutability policy for compatibility. Put independently retained exports in a separate prefix/bucket. Separate backup permissions from ordinary application permissions to reduce shared deletion risk.

## 9. Resource and cost targets

Qualification starting point: **4 vCPU / 8 GiB application host**, with remote database and no local inference. This is a conservative staging starting point, not a purchasing guarantee. Test a smaller 2-vCPU/4-GiB host only after profiling the full fleet and active voice sessions.

| Component | Proposed initial memory envelope |
|---|---:|
| Six bot processes combined | 3.0 GiB |
| Next.js web | 0.75 GiB |
| Fastify API | 0.50 GiB |
| Workers | 0.50 GiB |
| Ingress and DB proxy | 0.25 GiB |
| OS, filesystem cache, maintenance and burst headroom | 3.0 GiB |
| Total planning envelope | 8.0 GiB |

Allocate individual bot limits after measuring their distributions; Robin/voice workloads may need more than text bots. Do not blindly shrink existing limits to these targets. Target peak total memory below 75% during representative normal load, with maintenance tested separately and no sustained swapping/OOM. Run production images, not development servers, for qualification.

The 9-CPU pool in `check-resource-budget.mjs` must change for the selected host. Restore an aggregate memory budget including simultaneous backup/deploy jobs. Build outside the host and use pruned per-service runtime images; exclude development tools, model packages and public video originals from normal images. Bound music cache, temporary audio, logs and backup staging disk usage independently.

Monthly cost model:

`application host + Cloud SQL compute/storage/backups + object storage/operations/egress + optional CDN + chat tokens + TTS units + translation units + recovery-test capacity`

No exact monthly quote is justified without region, database size, traffic and provider models. Cloud SQL can cost more than leaving PostgreSQL on an already-paid host. Lower local load does not necessarily mean a lower total bill.

Illustrative traffic calculation: 10,000 complete uncached plays of the current 540p film plus soundtrack transfer about **287.75 GB**; 1080p plus soundtrack about **977.16 GB**. Real billing depends on partial playback, caching and delivery path. At an assumed 15 MB optimized film plus the current soundtrack, the same scenario is about **179.88 GB**. These are decimal-byte calculations, not forecasts or cloud prices.

Track per-provider spend and add application-enforced daily/monthly ceilings. Cloud budget alerts are monitoring, not a sufficient application spending cutoff. Select actual AI models and voice tiers only after small quality/latency/cost trials.

## 10. Ordered implementation plan

| Phase | Work and concrete files | Exit gate |
|---|---|---|
| 0 — Baseline | Record deployed revision, image IDs, `docker stats`, host memory/CPU/disk, gateway counts, music/TTS sessions, DB pools, browser network and bundle report | Reproducible baseline and workload definition; no inferred RAM numbers |
| 1 — Media | Optimize/host derivatives; change `apps/dashboard/components/world.tsx`; adjust build context and media manifest | Film/audio preserved; zero media requests in still mode; range seeking and synchronization pass |
| 2 — Remote AI | Adapt `apps/bots/ai/src/tts.ts`, `translate.ts`, `packages/modules/ai`, TTS module and configuration | Chat/TTS/translation live provider tests pass, including quota exhaustion, cancellation, timeout and text fallback |
| 3 — Runtime | Change `infra/docker/compose.yml`, `compose.prod.yml`, release roster/manifests, health checks, resource checker and relevant runbooks/tests | No local model process/download in normal production; all six identities and voice playback retained |
| 4 — Google durable data | Provision approved SQL/storage configuration; validate migrations and roles; adapt backups; rehearse then cut over | No missing records, double settlements or inventory divergence; off-host restore and PITR drill pass |
| 5 — Frontend refinement | Audit server dependencies, dynamic routes, API proxy, redirects, font/motion/checkout splits | Prefer optimized standalone Next.js; static public export only if measured benefit warrants route work |
| 6 — Qualification | Run agreed load, outage, backup and rollback drills; record 72-hour soak | Resource, recovery and functional gates below pass before reducing host size |

Static-export follow-up: move `/api` routing and redirects to the serving edge, inventory cookies/headers/server actions and server fetches, and decide how unknown `/account/orders/[orderId]` URLs resolve. Public service slugs use `generateStaticParams`, but that alone does not prove the whole application exportable. Keep authenticated/private responses uncached. If necessary, export only public pages and retain the account application on Next.js.

Preserve repository release rules during future implementation: commit/push reviewed changes, synchronize required branches, and record the deployed revision and health. Source synchronization must not restart active music/voice or model sessions unnecessarily. This document makes no claim that a VPS checkout or release has been updated.

## 11. Acceptance checklist: when “lightweight confirmed” is justified

- [ ] Baseline and candidate measured using the same host, data and agreed workload; record hardware, images, commit and measurement intervals.
- [ ] Test all six bots connected, two active guilds at minimum, concurrent moderation/commerce, two chat requests, one TTS job and two music sessions; increase to expected launch peak plus margin once actual demand is known.
- [ ] All-in host peak memory below the agreed budget, no OOM/sustained swap, normal-load CPU p95 below 70%, no voice underruns; maintenance does not break these features.
- [ ] No model weights downloaded/loaded and no local inference services in the normal runtime.
- [ ] Still/data-saving mode makes zero video/audio requests; normal mode fetches only one film rendition. Hidden-tab playback stops; sound choice survives navigation.
- [ ] The full original timeline, scene starts and soundtrack survive visually/listening-tested compression; bad media URLs degrade to posters.
- [ ] Public initial compressed JS target at most 250 KB, excluding deferred feature chunks and media; mobile LCP at most 2.5 seconds, INP at most 200 ms and CLS at most 0.1 under a declared test profile. These are proposed targets, not current scores.
- [ ] Provider credentials absent from browser bundles; authenticated endpoints enforce authorization, quotas and bounded buffers. API failures degrade gracefully without spawning local models.
- [ ] Real provider latency and quality recorded, including TTS pronunciation/voice acceptance and the user's important translation languages.
- [ ] Database outage and request retries cannot duplicate orders/payments/trades; pool limits and transaction behavior pass load tests.
- [ ] Separate off-host restore, managed PITR, media recovery and rollback rehearsals produce evidence for the declared RPO/RTO.
- [ ] 72-hour soak completes and remaining limitations are recorded. Only then call the selected sizing confirmed for that tested workload.

## 12. Decisions needed before provisioning, not before using this plan

The following are unresolved inputs, with suggested defaults: monthly budget (choose a ceiling before purchasing); exact Cyrene voice fidelity (standard cloud voice unless a custom-voice trial is required); launch traffic and concurrent voice sessions (use the provisional test workload above); live DB location (Cloud SQL for minimal host load, local PostgreSQL for lower fixed bill); hosting region (near the application host after latency checks); and acceptable migration downtime (short write-freeze cutover unless data size demands replication).

## Sources and evidence

Repository links are pinned to the inspected commit, rather than assuming `main` stays unchanged:

- [Website media implementation](https://github.com/xyanncat/Ei-point/blob/72080773a4d65fd7a334c3a8934fad877836eed2/apps/dashboard/components/world.tsx)
- [AI provider module](https://github.com/xyanncat/Ei-point/blob/72080773a4d65fd7a334c3a8934fad877836eed2/packages/modules/ai/src/index.ts)
- [TTS integration](https://github.com/xyanncat/Ei-point/blob/72080773a4d65fd7a334c3a8934fad877836eed2/apps/bots/ai/src/tts.ts)
- [Translation integration](https://github.com/xyanncat/Ei-point/blob/72080773a4d65fd7a334c3a8934fad877836eed2/apps/bots/ai/src/translate.ts)
- [Compose infrastructure](https://github.com/xyanncat/Ei-point/blob/72080773a4d65fd7a334c3a8934fad877836eed2/infra/docker/compose.yml)
- [Resource policy](https://github.com/xyanncat/Ei-point/blob/72080773a4d65fd7a334c3a8934fad877836eed2/scripts/check-resource-budget.mjs)
- [Backup behavior and limitations](https://github.com/xyanncat/Ei-point/blob/72080773a4d65fd7a334c3a8934fad877836eed2/infra/backup/README.md)
- [Next configuration](https://github.com/xyanncat/Ei-point/blob/72080773a4d65fd7a334c3a8934fad877836eed2/apps/dashboard/next.config.mjs)

Official capability and pricing references checked during preparation:

- [Cloud Storage caching](https://docs.cloud.google.com/storage/docs/caching), [object metadata](https://docs.cloud.google.com/storage/docs/metadata), [range downloads](https://docs.cloud.google.com/storage/docs/xml-api/get-object-download).
- [Cloud SQL Auth Proxy](https://docs.cloud.google.com/sql/docs/postgres/connect-auth-proxy), [PITR configuration](https://docs.cloud.google.com/sql/docs/postgres/backup-recovery/configure-pitr), [backup overview](https://docs.cloud.google.com/sql/docs/postgres/backup-recovery/backups).
- [Google TTS audio encodings](https://docs.cloud.google.com/text-to-speech/docs/reference/rest/v1/AudioEncoding), [Cloud Translation](https://docs.cloud.google.com/translate/docs/translate-text).
- [Restic backend setup, including Google Cloud Storage](https://github.com/restic/restic/blob/master/doc/030_preparing_a_new_repo.rst).
- [Drive service-account storage limitation](https://developers.google.com/workspace/drive/api/guides/handle-errors), [Drive quotas](https://developers.google.com/workspace/drive/api/guides/limits).
- [Next static-export routing limitation](https://nextjs.org/docs/messages/export-no-custom-routes).
- [Cloud SQL pricing](https://cloud.google.com/sql/pricing), [Cloud Storage pricing](https://cloud.google.com/storage/pricing).
