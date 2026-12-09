# cipher

Cipher is the commerce bot: orders, payments, claims, settlement and referrals.

| Path | What it is | Package |
|---|---|---|
| `gateway/` | The Discord gateway | `@ei-point/bot-commerce` |

## Files that belong to this root

- `render.yaml` — Render Blueprint for the Cipher web service.
- `.env.example` — every variable this root reads.
- `gateway/Dockerfile`.

## Working on it

```bash
pnpm --filter @ei-point/bot-commerce build
```

The package name is still `@ei-point/bot-commerce`; only the directory moved.
Cipher writes its service status as `cipher`; the registry resolves that
identity consistently with the dashboard.

## Deploy

`render.yaml` builds `gateway/Dockerfile` and serves `/health/live`.

Payment values (`UPI_PAYEE_VPA`, `USDT_TRC20_ADDRESS`,
`RAZORPAY_PAYMENT_PAGE`) are public addresses shown to buyers, not
credentials. They are safe to set in the service; the API and the bot must
never be given the owner's account credentials.
