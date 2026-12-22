# Krikbuzz Live

A mobile India vs Australia T20 match centre built with **React, FastAPI and WebSockets**. The simulator runs even when nobody is watching. Disconnect for a few deliveries and reconnect to see **While you were away**, a replay summary calculated from the missed delivery IDs.

[Architecture and data model](ARCHITECTURE.md) · [HTTP and WebSocket contract](docs/API.md) · [Deployment](docs/DEPLOYMENT.md) · [Verification](docs/VERIFICATION.md) · [Round 2 audit](docs/ROUND-2-AUDIT.md) · [Hinglish walkthrough](docs/START-HERE-HINGLISH.md)

## Quick start with Docker

Use Docker Engine with BuildKit and Compose v2. The first build compiles the CPU model library. The model job verifies the Qwen weights before starting the two FastAPI services. The default stack is local and uses no paid APIs.

```sh
docker compose build model
docker compose up -d --no-build
docker compose ps -a
```

Open [the local match](http://localhost:3080/), [Swagger](http://localhost:3080/docs), [ReDoc](http://localhost:3080/redoc) or the [WebSocket playground](http://localhost:3080/ws-demo). For HTTPS on a host, see [deployment instructions](docs/DEPLOYMENT.md) and the root [.env.example](.env.example). The non-Docker instructions below use port 3000.

**Test logins** — Viewing, replay and Ask are public. To test chat or predictions, select Sign in → New here? Create account. Use a fresh email and a unique password of at least eight characters. The server issues a fan account. There are no shared admin credentials. Tests provision temporary isolated accounts. Configure a private admin before first launch if required.

## Feature status

| Requirement | How to verify |
| --- | --- |
| M1 · Accounts | Register, log out, log back in and call the admin-only simulation endpoint with a fan token. Expect 403. |
| M2 · Scoring | Compare the scorecard with `/api/matches/demo/balls?since=42`. Each delivery has an ID, including illegal balls. |
| M3 · Replay | Disconnect in /ws-demo, wait for two balls and reconnect. Use the main page to see the recap and compare its delivery IDs. |
| M4 · Picks | Choose a bucket from nextPrediction. Opening extras lock the over. Exact, adjacent and opposite buckets earn 10, 3 and 0 points. |
| M5 · Chat | Test two signed-in sessions. Blocked abuse returns 422 and the sixth message within ten seconds returns 429. |
| M6 · AI | Ask “Who is the top scorer?” and compare with the scorecard at the cited sequence. Try “How many sixes has Messi hit?” for a refusal. The model runs asynchronously with constrained wording and factual fallbacks. |
| M7 · UX | Keyboard-accessible dialogs, labelled controls, loading and empty states. Chromium coverage from 320 to 1366 pixels. |
| G1 and G2 | Compose runs two API processes with Redis on one host. End-of-innings summaries contain three verified lines with AI-generated phrasing when available. |
| Bonus | Offline reload after the first successful online visit. Voice requires a supported microphone and browser. Fans can enable [30 minutes of background wicket alerts](docs/DEPLOYMENT.md#background-wicket-alerts) on a supported device. In-tab alerts are also available. |

[Reconnect screenshot](docs/screenshots/reconnect.png) · [Mobile](docs/screenshots/mobile.png) · [Desktop](docs/screenshots/desktop.png) · [Postman collection](docs/Krikbuzz.postman_collection.json)

## AI usage log

| Scope | Tool and use | Verification |
| --- | --- | --- |
| Design and implementation | OpenAI Codex assisted with system design, React UI, the Express-to-FastAPI migration, scoring, persistence, contracts, testing, documentation and deployment configuration. | See the commit history, automated tests and [test evidence](docs/VERIFICATION.md). |
| Visual assets | The stadium artwork was generated using AI. | Local responsive layout checks and browser screenshots. |
| Runtime features | Qwen2.5-0.5B Instruct runs on CPU via llama.cpp. It generates constrained commentary, phrases verified answers, classifies chat and generates three constrained highlights. | Model smoke test, question-scope tests, moderation cases and live checks. |

The simulator and roster supply the cricket data. Unsupported questions are refused. Generated commentary and statistics can be inspected using the source and seq fields. Qwen weights are downloaded separately. No external cricket feed or hosted AI key is required.

## Project layout

```text
frontend/                     React, Vite and the offline app
  src/
    main.jsx                  Browser entry point
    App.jsx                   Page composition, account and modal state
    components/               Scoreboard, feed, chat, predictions, Ask and dialogs
    hooks/useMatch.js         WebSocket, replay and offline snapshots
    services/api.js           HTTP client and browser storage
    utils/cricket.js          Apply deliveries and format scorecard values
    styles/                   Responsive styles
    sw.js                     Offline asset cache
  public/                     Icons, flags, stadium art and PWA manifest
  scripts/                    Asset versioning and 50-client load driver
  tests/                      Browser journeys and scorecard parity
backend/                      FastAPI application
  main.py                     Lifespan, routers and production React hosting
  api/                        Authentication, match routes and request schemas
  core/                       Settings and authoritative T20 scoring
  db/                         SQLite schema and transactional store
  services/                   Simulation, sockets, sessions, AI and fact validation
  scripts/                    Download the model and verify saved history
  tests/                      Domain, HTTP, WebSocket and model tests
  data/                       Runtime database, excluded from Git
  models/                     Downloaded model weights, excluded from Git
shared/teams.json             Shared India and Australia lineups
docs/                         Walkthrough, API, verification, screenshots and licenses
```

## Run without Docker from the project root

Tested with Python 3.12 and Node.js 24. Python serves the API, WebSocket and built frontend on one port. Node.js runs frontend tooling and the load driver.

Create and activate a virtual environment. On Windows PowerShell, use `.venv\Scripts\Activate.ps1` for the activation step.

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
npm --prefix frontend ci
npm --prefix frontend run build
```

### Enable the local language model

For the AI features, install the CPU inference library and download the model before starting the server. The native package can take several minutes to compile and may need a C++ toolchain. The tested Linux build used GCC, G++ and two compilation jobs.

```sh
python -m pip install -r backend/requirements-ai.txt
python -m backend.scripts.model
```

The downloader verifies the published 491 MB [Qwen2.5-0.5B-Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) file against a pinned SHA-256. Weights are distributed separately under the publisher’s license. No API key is needed.

```sh
python -m backend.main
```

Open [the match](http://localhost:3000/) or [interactive API docs](http://localhost:3000/docs). The default match ID is `demo`. The server seeds 44 simulated deliveries on an empty database, then generates a delivery approximately every 2.6 seconds while running. Demo chat messages are labelled and never enter the leaderboard. Create a fan account in the UI to predict or send chat.

Check [match state](http://localhost:3000/api/matches/demo/state). After warm-up, `ai` should show `Qwen2.5-0.5B`. If the model is absent or unavailable, the app starts in `facts` mode with deterministic commentary, supported stat answers and keyword filtering. Enable the model for the competition demo.

### Development

Keep FastAPI running. For hot updates run `npm --prefix frontend run dev` in a second terminal and open the URL Vite prints. Vite forwards `/api` and `/ws` to FastAPI on port 3000. For offline testing use the production build on localhost or HTTPS. Rebuild after frontend changes.

Set optional overrides in [backend/.env.example](backend/.env.example) by copying it to `backend/.env` and editing the copy. Relative paths resolve from the project root. Keep secrets outside Git. Set ADMIN_EMAIL and ADMIN_PASSWORD before first launch to create a separate admin account. Existing fans cannot be promoted through this setting or signup.

## Verify

With the virtual environment activated, run the following from the root.

```sh
python -m pip install -r backend/requirements-dev.txt
python -m pytest backend/tests -q
python -m ruff check backend
cd frontend
npx playwright install chromium
npm test
cd ..
```

The default Python suite skips the native model smoke test. Include it with `RUN_MODEL_TEST=yes python -m pytest backend/tests -q` on a POSIX shell. In PowerShell set `$env:RUN_MODEL_TEST = "yes"` before the test command. Playwright starts an isolated FastAPI server on port 3121. Set CHROMIUM to an installed browser executable to use that browser.

For the deployment check use `npm --prefix frontend run check:live -- http://localhost:3080` after warming the model. For a standalone load test use `npm --prefix frontend run load -- http://localhost:3000`. The driver uses 50 sockets, checks ordering and latency, compares REST replay and reconnects across the live boundary. Use synchronized clocks. Verify existing match history without writing to it using `python -m backend.scripts.verify_history backend/data/live.db`.

[Architecture and deployment](docs/ARCHITECTURE.md) explains Redis, storage, AI guardrails, scale and hosting. The stadium artwork is AI-generated. Font and flag notices are under [docs/licenses](docs/licenses).
