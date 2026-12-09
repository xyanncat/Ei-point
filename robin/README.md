# robin

Robin is the music bot: playback, queue and playlists.

| Path | What it is |
|---|---|
| `gateway/` | The Discord voice bot (Python, discord.py) |
| `bench/` | Capacity benchmark harness for the voice pool |

Robin is **not** a pnpm workspace package — it is Python and lives outside the
JavaScript build. It is the one root that does not deploy to Render.

## Files that belong to this root

- `phone.env.example` — the env template for the phone deployment (copy to
  `/root/robin.env` inside the proot Debian rootfs).
- `.env.example` — the same variables in the shared root format.
- `gateway/Dockerfile` — the image.
- `gateway/requirements.txt` — pinned Python dependencies.

## Working on it

```bash
python -m unittest discover -s robin/gateway/tests -p "test_*.py"
```

Capacity benchmark:

```bash
python robin/bench/runner.py --self-test
```

## Deploy

Discord voice requires DAVE, whose `davey` wheel has no Android target, so
Robin runs inside proot Debian on the phone rather than bare Termux. See
`docs/operations/phone-hosting.md`.

Measured on the reference phone, two concurrent sessions need roughly
0.55 core and 225 MB. There is no free Lavalink host that meets this, so
Robin stays on the phone.
