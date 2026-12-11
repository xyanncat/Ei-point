# Ei Point

Seven independent, self-contained project folders with no shared root workspace or shared code folder. Each folder carries its own source, dependencies, lockfile, assets, tests, and deployment configuration so you can work on any service individually.

## Folders

| Folder | Role | Stack |
|---|---|---|
| [`website/`](./website/README.md) | Next.js dashboard, Fastify API, background workers, and PostgreSQL migrations (`infra/postgres/`) | TypeScript / Next.js / Fastify / pnpm |
| [`kafka/`](./kafka/README.md) | Security, moderation, and logging Discord bot (`gateway/`, `security/`, `moderation/`) | TypeScript / discord.js / pnpm |
| [`himiko/`](./himiko/README.md) | Community Discord bot (announcements, welcome/leave, XP and leveling) | TypeScript / discord.js / pnpm |
| [`silverwolf/`](./silverwolf/README.md) | Cards, trades, and community economy Discord bot | TypeScript / discord.js / pnpm |
| [`cipher/`](./cipher/README.md) | Commerce Discord bot (orders, payments, claims, settlement, referrals) | TypeScript / discord.js / pnpm |
| [`cyrene/`](./cyrene/README.md) | AI chat, search, persona, and voice synthesis Discord bot + fine-tuning scripts | TypeScript / discord.js / Python |
| [`robin/`](./robin/README.md) | Music Discord bot and voice capacity benchmark | Python / discord.py |

> `website/` and `cipher/` run independently and share state through PostgreSQL (`DATABASE_URL`).

## Working on a folder individually

### TypeScript folders (`website`, `kafka`, `himiko`, `silverwolf`, `cipher`, `cyrene`)

```bash
cd <folder>
pnpm install
pnpm build
pnpm typecheck
pnpm test
```

Additional commands in `website/`:

```bash
cd website
pnpm lint
pnpm migrate
pnpm test:browser
```

### Python (`robin`, `cyrene/finetune`)

```bash
python -m unittest discover -s robin/gateway/tests -p "test_*.py"
python -m unittest discover -s cyrene/finetune -p "test_*.py"
```
