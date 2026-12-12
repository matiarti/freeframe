# funnypapers

**A canvas for exploring product UI.** Lay out HTML screens on an infinite board, steer them with a shared design foundation, and iterate in chat—without leaving the spatial context designers think in.

funnypapers is built for early product design: comparing variants side by side, remixing real pages, and trying “what if we made this denser / darker / mobile-first?” on live markup instead of static mocks.

## Why funnypapers

- **Spatial exploration** — Screens live on a [tldraw](https://tldraw.dev) canvas. Pan, zoom, and place desktops, tablets, and components next to each other like a whiteboard.
- **Foundation, not one-offs** — Colors, type, radius, and logo live in a **Foundation** panel. Every generated frame picks up those tokens so explorations stay on-brand until you choose to drift.
- **Chat that edits the canvas** — Describe what you want; the assistant creates and patches HTML frames with small, targeted edits (not full regenerations every time). Select a frame to focus the conversation.
- **Real pages as reference** — Open a **live browser** on the canvas (your Chrome, isolated profile), log in, navigate anywhere, then capture what you see. Import HTML or paste markup directly.
- **Budget-aware** — Pick Sonnet or Haiku and a per-session token budget; usage is estimated in the chat panel.

## Features

| Area | What you can do |
|------|-----------------|
| **HTML frames** | Render UI in place at desktop, tablet, mobile, or card sizes. Generated frames are editable; captured/imported frames are read-only references for remixing. |
| **Foundation** | Edit design tokens and logo; harvested automatically from imported or captured pages when possible. |
| **Chat** | *Stay on foundation* (validated against your tokens) or *Drift* (tokens as a starting point only). |
| **Browser shapes** | Remote-control Chrome via the local API; capture viewport, full page, or screenshot into a new frame. |
| **Import** | Paste HTML from anywhere or add a new browser from the top toolbar. |

## Requirements

- **Node.js** 22.13+ (ES modules, `node:sqlite`)
- **Google Chrome** (for live browser capture; path configurable)
- **Anthropic API key** for chat locally (optional: `MOCK=1` for UI development). On Vercel, each user adds their own key in the app.

## Quick start

```bash
git clone https://github.com/matiarti/freeframe.git
cd freeframe
npm install
cp .env.example .env
# Optional locally: ANTHROPIC_API_KEY in .env for shared dev chat
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`). The dev script runs the Vite app and the local API together.

### Run without an API key

Useful for working on the canvas or server without spending tokens:

```bash
npm run dev:mock
```

### Other scripts

| Command | Purpose |
|---------|---------|
| `npm run build` | Typecheck and production build |
| `npm test` | Unit tests (validate, chat, server) |
| `npm run test:e2e` | Browser E2E tests (Playwright; starts mock API + Vite) |
| `npm run test:e2e:ui` | Playwright UI mode (debug E2E locally) |
| `npm run test:capture` | Integration test for browser capture (needs Chrome) |

## Configuration

Copy `.env.example` to `.env`:

| Variable | Description |
|----------|-------------|
| `ANTHROPIC_API_KEY` | Optional **local** shared key for chat (ignored on Vercel). Not needed with `MOCK=1`. |
| `REQUIRE_USER_KEY` | Set to `1` locally to mimic production (every user must add their own key). |
| `CHROME_PATH` | Optional path to Chrome binary |
| `HEADED=1` | Show the real Chrome window (helpful for manual login flows) |
| `PORT` | API port (default `8787`) |

Browser sessions use a dedicated profile under `.browser-profile` (gitignored) so logins do not touch your daily browser profile.

## How it works (short)

```
┌─────────────────────────────────────────────────────────────┐
│  Browser (React + tldraw)                                    │
│  · HTML frames, browser shapes, Foundation, Chat             │
└──────────────────────────┬──────────────────────────────────┘
                           │ /api (proxied in dev)
┌──────────────────────────▼──────────────────────────────────┐
│  Local Node server (loopback only)                           │
│  · Streaming chat + tool loop (frames, patches, capture)     │
│  · WebSocket per browser shape → Playwright / Chrome         │
└─────────────────────────────────────────────────────────────┘
```

The chat backend loads frame content through tools (`list_frames`, `read_frame`, `create_frame`, `patch_frame`, `capture_browser`) so each turn stays small. Captured pages are simplified to a stylesheet-free digest for the model; generated UI is full HTML with your foundation CSS injected at render time.

## Deploy on Vercel (static app + serverless API)

The Vite build is static; **auth, projects, chat, and settings need the Node API**. This repo ships a serverless handler at `api/index.mjs` and `vercel.json` rewrites so `/api/*` hits it on Vercel.

1. Import the repo in Vercel (framework: Vite, or use the included `vercel.json`).
2. Set environment variables (Project → Settings → Environment Variables), at minimum:
   - `TLDRAW_LICENSE_KEY` = your [tldraw license key](https://tldraw.dev/get-a-license/hobby) (**required** for production — free hobby or 100-day trial). Server env is enough; no frontend rebuild needed. Alternatively `VITE_TLDRAW_LICENSE_KEY` at build time.
   - `PUBLIC_URL` = `https://your-deployment.vercel.app` (must match the site you open; used for OAuth callbacks).
   - **Do not set `ANTHROPIC_API_KEY` on Vercel** — production always requires each user to add their own key (Account menu → API key).
   - `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` and/or `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`, with provider callback URLs like `https://your-deployment.vercel.app/api/auth/callback/google`.
   - `SECRETS_KEY` = a long random string (**required** — signs login cookies and encrypts user API keys; must stay stable across deploys).
   - **Strongly recommended on Vercel:** `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` (LibSQL). Without them, SQLite lives in `/tmp` per instance and projects or Foundation may appear to vanish between requests. `/api/health` reports `persistentDb: true` when Turso is active.
   - Font Awesome: use the free CDN (default), or set `FA_SECRET` to your Font Awesome **Kit** id at build time. Do not set `FA_PRO=1` on Vercel unless `public/fontawesome` is in the repo or you use a kit.
3. Redeploy after changing env vars (env vars used by Vite, including `VITE_TLDRAW_LICENSE_KEY`, are baked in at **build** time — trigger a new deployment after adding them).

**Limitations on Vercel:** without Turso, the SQLite database lives under `/tmp` (not durable across instances or cold starts)—projects and Foundation can vanish on refresh. Live **browser** capture needs Chrome and WebSockets on a long-running machine—use `npm run dev` locally or a VM for that workflow.

### Projects disappear after refresh on production

This is almost always **missing Turso**, not browser session storage. Fix:

1. [Create a Turso database](https://docs.turso.tech/quickstart) (`turso db create …`, then `turso db tokens create …`).
2. In Vercel → **Settings → Environment Variables**, set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` for **Production** (and Preview if you use it).
3. **Redeploy** (env changes do not apply to old deployments).
4. Confirm: open `https://your-app.vercel.app/api/health` — you want `"persistentDb": true`. The app shows a red banner at the top when storage is still ephemeral.

Data that only ever lived on a disposable `/tmp` instance cannot be recovered after you add Turso; export `.fp` / workspace backups from a session that still has your work before switching.

## Security

Locally, the API **only binds to localhost** and rejects cross-origin browser requests. When deployed with `PUBLIC_URL` / `VERCEL_URL`, it accepts that host only. It can drive Chrome that may be logged into your accounts and consume API budget—run it only on machines you trust, and do not expose the port to your network.

## Contributing

Issues and pull requests are welcome on [GitHub](https://github.com/matiarti/freeframe).

Ideas that fit the project: better capture fidelity, export flows, collaboration, and design-system import—not replacing your production design tool, but making **exploration** faster and more playful.

## Acknowledgments

Built with [tldraw](https://tldraw.dev), [Vite](https://vitejs.dev), [Playwright](https://playwright.dev), and the [Anthropic API](https://docs.anthropic.com). UI chrome uses [Flux](https://fluxui.dev).