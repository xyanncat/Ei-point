# cyrene

Cyrene is the AI bot: chat, persona, voice synthesis and spoken replies.

| Path | What it is | Package |
|---|---|---|
| `gateway/` | The Discord gateway | `@ei-point/bot-ai` |
| `finetune/` | Persona fine-tuning dataset tooling (Python) | — |

The package name is still `@ei-point/bot-ai`; only the directory moved.

## Files that belong to this root

- `render.yaml` — Render Blueprint for the Cyrene web service.
- `.env.example` — every variable this root reads.
- `phone.env.example` — the phone-hosting env template.
- `gateway/Dockerfile`.
- `finetune/prepare_dataset.py` — builds the fine-tuning dataset from the
  owner's persona sources.

## Working on it

```bash
pnpm --filter @ei-point/bot-ai build
python -m unittest discover -s cyrene/finetune -p "test_*.py"
```

Cyrene **fails closed**: it refuses to start without `AI_PROVIDER_PRIMARY`
and `AI_PROVIDER_PRIMARY_MODEL`. There is no simulated-reply fallback — a
provider failure surfaces as an error rather than as fake successful output.

## Persona and voice

- The persona memory file is **not** in Git. Point
  `CYRENE_PERSONA_MEMORY_PATH` at a mounted secret file
  (for example `/etc/secrets/cyrene-persona.md`).
- The reference audio is likewise excluded from the index. See
  `project assets/cred/fine tuning/`.
- `gateway/Dockerfile` bakes `project assets/bots/Cyrene/embed.png` into the
  image as the reply artwork.

## Deploy

`render.yaml` builds `gateway/Dockerfile` and serves `/health/live`.
