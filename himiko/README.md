# himiko

Himiko is the community bot: welcome/leave messages, XP and leveling,
announcements.

| Path | What it is | Package |
|---|---|---|
| `gateway/` | The Discord gateway | `@ei-point/bot-himiko` |

## Files that belong to this root

- `render.yaml` — Render Blueprint for the Himiko web service.
- `.env.example` — every variable this root reads.
- `gateway/Dockerfile`.

## Working on it

```bash
pnpm --filter @ei-point/bot-himiko build
```

Himiko needs the Server Members Intent enabled on the Discord application for
join/leave event delivery.

## Deploy

`render.yaml` builds `gateway/Dockerfile` and serves `/health/live`.
