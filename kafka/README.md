# kafka

Kafka is the security and moderation bot: raid lockdown, bans, timeouts, cases
and trust snapshots.

| Path | What it is | Package |
|---|---|---|
| `gateway/` | The Discord gateway that ships with Kafka | `@ei-point/bot-kafka` |
| `security/` | Lockdown, snapshots, trust — a build-time library | `@ei-point/bot-security` |
| `moderation/` | Cases, sanctions, expiry — a build-time library | `@ei-point/bot-moderation` |

`security/` and `moderation/` are **not** deployed on their own. Kafka imports
their dispatchers and runs them inside one process. Deleting them breaks 61
feature-coverage rows, so they stay as libraries.

## Files that belong to this root

- `render.yaml` — Render Blueprint for the Kafka web service.
- `.env.example` — every variable this root reads.
- `gateway/Dockerfile`, `security/Dockerfile`, `moderation/Dockerfile`.

## Working on it

```bash
pnpm --filter @ei-point/bot-kafka build
pnpm --filter @ei-point/bot-security build
pnpm --filter @ei-point/bot-moderation build
```

Kafka polls the database for due moderation expiry. Keep
`BOT_IDLE_POLL_SECONDS` at 900 or slower: Neon free scales to zero and a fast
poll exhausts the CU-hour allowance.

## Deploy

`render.yaml` builds `gateway/Dockerfile` and serves `/health/live`.
