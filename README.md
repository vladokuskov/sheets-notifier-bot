# Sheets Notifier Bot

Telegram bot (Ukrainian UI) that notifies a whitelisted set of users about changes in their Google Sheets. Hybrid detection: Google Drive push webhooks signal a change, the Worker pulls the watched range and diffs against the last snapshot. Runs entirely on free tiers.

## Stack

- **Cloudflare Workers** — bot webhook, Drive webhook, cron (every minute).
- **Cloudflare Pages** — Telegram WebApp (Google OAuth + Picker) and Pages Functions bridging to the Worker.
- **Neon Postgres** — serverless, scales to zero.
- **Upstash Redis** (REST) — debounce, locks, deferred (quiet-hours) queue.
- **grammY** — Telegram framework.

## Layout

```
bot/      Cloudflare Worker (TypeScript)
webapp/   Cloudflare Pages site + Pages Functions
```

## One-time setup

### 1. Neon
- Create a project at neon.tech. Copy the **pooled** connection string.

### 2. Upstash
- Create a Redis database. Copy `REST URL` and `REST Token`.

### 3. Google Cloud Console
- Create a project. Enable **Google Sheets API** and **Google Drive API**.
- OAuth consent screen → **External**, Publishing status **Testing**. Add each Telegram user's Google email as a *Test user* (matches the env whitelist).
- Create an **OAuth client ID** (Web).
  - Authorized JavaScript origins: `https://<your-pages>.pages.dev`
  - Authorized redirect URIs: `https://<your-pages>.pages.dev` (the WebApp uses the `postmessage` flow, but Google still requires the page origin here).
- Create an **API key** (used by the Picker; restrict to your Pages domain). Optional but recommended.
- Note your **Project Number** — that's the Picker `appId`.

### 4. Telegram
- Create a bot with @BotFather, copy the token.
- `/setdomain` your Pages URL on the bot.

### 5. Generate secrets locally

```bash
# 32-byte AES-256-GCM key
openssl rand -base64 32  # → WORKER_ENC_KEY

# Random shared secret between Pages and Worker
openssl rand -hex 32     # → WEBAPP_SHARED_SECRET

# Drive watch HMAC secret
openssl rand -hex 32     # → DRIVE_WATCH_TOKEN_SECRET
```

## Deploy

### Worker (`bot/`)

```bash
cd bot
pnpm install
# push DB schema
NEON_DATABASE_URL='postgres://...' pnpm db:push

# set secrets
wrangler secret put BOT_TOKEN
wrangler secret put GOOGLE_CLIENT_ID
wrangler secret put GOOGLE_CLIENT_SECRET
wrangler secret put NEON_DATABASE_URL
wrangler secret put UPSTASH_REDIS_REST_URL
wrangler secret put UPSTASH_REDIS_REST_TOKEN
wrangler secret put WORKER_ENC_KEY
wrangler secret put WEBAPP_SHARED_SECRET
wrangler secret put ALLOWED_TELEGRAM_IDS   # e.g. 12345,67890
wrangler secret put WEBAPP_URL             # https://<pages>.pages.dev
wrangler secret put PUBLIC_BASE_URL        # https://<worker>.workers.dev
wrangler secret put DRIVE_WATCH_TOKEN_SECRET

pnpm deploy
```

After deploy, register the Telegram webhook and command list:

```bash
curl -X POST -H "x-webapp-secret: $WEBAPP_SHARED_SECRET" \
  https://<worker>.workers.dev/admin/set-webhook
curl -X POST -H "x-webapp-secret: $WEBAPP_SHARED_SECRET" \
  https://<worker>.workers.dev/admin/register-commands
```

### Pages (`webapp/`)

```bash
cd webapp
pnpm install
pnpm deploy

# Set env vars in Cloudflare dashboard → Pages → Settings → Environment variables:
#   BOT_TOKEN
#   WORKER_BASE_URL          https://<worker>.workers.dev
#   WEBAPP_SHARED_SECRET     (same as Worker)
#   GOOGLE_CLIENT_ID
#   GOOGLE_API_KEY           (optional, for Picker)
#   GOOGLE_APP_ID            (Google Cloud project number)
```

In BotFather, set the bot's **Menu Button** to open the WebApp at `https://<pages>.pages.dev/`.

## Local dev

```bash
# Worker
cd bot
cp .dev.vars.example .dev.vars   # fill in secrets
pnpm dev

# WebApp
cd webapp
cp .dev.vars.example .dev.vars
pnpm dev
```

Use a tunnel (cloudflared, ngrok) to expose the local Worker for Telegram and Drive webhooks.

## Commands

| Cmd | Description |
|---|---|
| `/start` | Connect Google |
| `/add` | Add a spreadsheet/tab to watch |
| `/sheets` | List active watches |
| `/remove` | Remove a watch |
| `/settings` | Show quiet-hours setting |
| `/quiet 22-08` | Set quiet hours (Europe/Kyiv) |
| `/quiet off` | Disable quiet hours |
| `/help` | Help |
| `/cancel` | Cancel a pending range prompt |

## How change detection works

1. When you add a watch, the Worker registers a `files.watch` channel on the Drive API with a 7-day TTL.
2. When the file changes, Google POSTs `/drive/webhook`. The Worker verifies the `X-Goog-Channel-Token` HMAC, sets a 30-second debounce key in Redis, and pushes the watch id onto the pending list (only the first event in a burst pushes).
3. Each minute, cron processes pending watches whose debounce has expired: it fetches `headRevisionId` (cheap), pulls the watched range if changed, diffs against the stored snapshot, and sends a Ukrainian Markdown notification with a deep link. During quiet hours, the message is parked in a Redis sorted set and released after the window ends.
4. Cron also renews any Drive channel expiring within 24 hours, and polls watches whose channel is missing (catch-up safety net).

## Free-tier headroom

- Cloudflare Workers: 100k req/day. A 1-min cron uses ~1440/day; webhooks and Telegram sends are typically negligible.
- Upstash Redis: 500k commands/month. With handful of users + dozens of watches you stay well under.
- Neon: 0.5 GB storage, 100 CU-hours/month, scales to zero between requests.
- Google APIs: standard usage is free. Stay under 60 Sheets reads/min/user.

Do **not** enable billing on the Google Cloud project — keep the OAuth consent screen in Testing mode and rely on the env whitelist + per-minute API quotas.

## Security notes

- Refresh tokens are encrypted at rest with AES-256-GCM (`WORKER_ENC_KEY`).
- Drive webhook calls are authenticated via per-watch HMAC tokens.
- Pages → Worker calls require `x-webapp-secret`.
- Telegram WebApp `initData` is validated server-side on every Pages Function call.
- Whitelist is enforced both in the bot middleware and in `/webapp/*` endpoints.
