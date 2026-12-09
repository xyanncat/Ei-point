# website

The public-facing root: the dashboard, the API and the job worker.

| Path | What it is | Package |
|---|---|---|
| `api/` | Fastify API: auth, dashboard, commerce, control routes | `@ei-point/api` |
| `dashboard/` | Next.js dashboard (owner/admin UI) | `@ei-point/dashboard` |
| `workers/` | Background job worker (outbox, notifications) | `@ei-point/workers` |

## Files that belong to this root

- `render.yaml` — Render Blueprint for the API + worker web service.
- `start-api.sh` — the container entrypoint; starts the worker in the
  background and waits only on the API.
- `.env.example` — every variable this root reads.
- `api/Dockerfile`, `dashboard/Dockerfile`, `workers/Dockerfile` — images.

## Working on it

```bash
pnpm --filter @ei-point/api build
pnpm --filter @ei-point/dashboard build
pnpm --filter @ei-point/workers build
```

Local demo API (no credentials, fixture data):

```bash
node website/api/demo/demo-server.mjs
```

## Deploy

The API and the worker run in **one** free Render web service because one free
workspace allows exactly one always-on service. `website/render.yaml` builds
`api/Dockerfile` and runs `sh /app/start-api.sh`.

The dashboard is currently built as a standalone server image
(`dashboard/Dockerfile`). See `docs/audits/2026-11-28-seven-root-render-plan.md`
for the planned move to a Render static site.

## Notes

- `dashboard/` writes generated assets into `dashboard/public` and
  `dashboard/lib` at build time via `scripts/build-project-assets.mjs`.
- The API must never be given bot tokens it does not need; the six bot tokens
  in `.env.example` are an interim measure for embed publishing.
