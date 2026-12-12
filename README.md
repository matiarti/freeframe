# FreeFrame

**An open-source canvas for exploring product UI.** Lay out HTML screens on an infinite board, steer them with a shared design foundation, and iterate in chat—without leaving the spatial context designers think in.

FreeFrame is built for early product design: comparing variants side by side, remixing real pages, and trying “what if we made this denser / darker / mobile-first?” on live markup instead of static mocks.

## Why FreeFrame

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

- **Node.js** 20+ (ES modules)
- **Google Chrome** (for live browser capture; path configurable)
- **Anthropic API key** for chat (optional: run with a mock model for UI development)

## Quick start

```bash
git clone https://github.com/matiarti/freeframe.git
cd freeframe
npm install
cp .env.example .env
# Add your ANTHROPIC_API_KEY to .env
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
| `npm run test:capture` | Integration test for browser capture (needs Chrome) |

## Configuration

Copy `.env.example` to `.env`:

| Variable | Description |
|----------|-------------|
| `ANTHROPIC_API_KEY` | Required for real chat (not needed with `MOCK=1`) |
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
   - `PUBLIC_URL` = `https://your-deployment.vercel.app` (must match the site you open; used for OAuth callbacks).
   - `ANTHROPIC_API_KEY` and/or expect users to add their own keys in the app.
   - `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` and/or `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`, with provider callback URLs like `https://your-deployment.vercel.app/api/auth/callback/google`.
   - `SECRETS_KEY` = a long random string (encrypts stored API keys; must stay stable across deploys).
3. Redeploy after changing env vars.

**Limitations on Vercel:** the SQLite database lives under `/tmp` (not durable across all instances). Live **browser** capture needs Chrome and WebSockets on a long-running machine—use `npm run dev` locally or a VM for that workflow.

## Security

Locally, the API **only binds to localhost** and rejects cross-origin browser requests. When deployed with `PUBLIC_URL` / `VERCEL_URL`, it accepts that host only. It can drive Chrome that may be logged into your accounts and consume your Anthropic budget—run it only on machines you trust, and do not expose the port to your network.

## Contributing

Issues and pull requests are welcome on [GitHub](https://github.com/matiarti/freeframe).

Ideas that fit the project: better capture fidelity, export flows, collaboration, and design-system import—not replacing your production design tool, but making **exploration** faster and more playful.

## Acknowledgments

Built with [tldraw](https://tldraw.dev), [Vite](https://vitejs.dev), [Playwright](https://playwright.dev), and the [Anthropic API](https://docs.anthropic.com). UI chrome uses [Flux](https://fluxui.dev).

---

FreeFrame is independent open-source software, not affiliated with any commercial “frame” products. Name and scope: **free** exploration of **frames** on a canvas.