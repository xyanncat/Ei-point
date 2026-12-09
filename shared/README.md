# shared

Libraries that more than one root consumes. Nothing here is deployed on its
own — each package is built into the image of the roots that depend on it.

| Path | What it is | Package |
|---|---|---|
| `contracts/` | Shared API/CLI contract types | `@ei-point/contracts` |
| `flow/` | Discord dispatch, lifecycle, pooling | `@ei-point/flow` |
| `modules/ai/` | AI provider adapters | `@ei-point/module-ai` |
| `modules/bot-ui/` | Embeds, media cards, reply artwork | `@ei-point/module-bot-ui` |
| `modules/commerce/` | Commerce rules | `@ei-point/module-commerce` |
| `modules/community/` | XP, leveling, announcements | `@ei-point/module-community` |
| `modules/games/` | Card drops, trades, economy | `@ei-point/module-games` |
| `modules/logging/` | Structured logging | `@ei-point/module-logging` |
| `modules/moderation/` | Cases, sanctions, expiry | `@ei-point/module-moderation` |
| `modules/security/` | Lockdown, snapshots, trust | `@ei-point/module-security` |
| `modules/tts/` | Speech synthesis | `@ei-point/module-tts` |

## Working on it

```bash
pnpm --filter @ei-point/flow build
pnpm --filter @ei-point/contracts build
```

A change under `shared/` can affect several roots at once. The CI image job
knows which roots each shared package feeds — see `scripts/changed-roots.mjs`
for the dependency map and `.github/workflows/verify.yml` for the filters.

## Why a separate tree

The seven deployable roots are the unit of work and of budget. `shared/` holds
only what genuinely has more than one consumer, so a root's own code stays
inside its own folder and a change to one bot does not drag the others along.
