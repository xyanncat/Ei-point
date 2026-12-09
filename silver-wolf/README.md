# silver-wolf

SilverWolf is the cards and economy bot: card drops, trades, the marketplace
and the community economy.

| Path | What it is | Package |
|---|---|---|
| `gateway/` | The Discord gateway | `@ei-point/bot-community` |

## Files that belong to this root

- `render.yaml` — Render Blueprint for the SilverWolf web service.
- `.env.example` — every variable this root reads.
- `gateway/Dockerfile`.

## Working on it

```bash
pnpm --filter @ei-point/bot-community build
```

The package name is still `@ei-point/bot-community`; only the directory moved.
SilverWolf reads `DASHBOARD_MASTER_IDS`, the same value the dashboard uses.

## Deploy

`render.yaml` builds `gateway/Dockerfile` and serves `/health/live`.
