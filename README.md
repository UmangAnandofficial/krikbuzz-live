# Krikbuzz Live

A simulated India vs Australia T20 built with **React and FastAPI**. Fans can follow every ball, predict runs, join the chat, compare scores and ask questions about the match.

[Hinglish walkthrough](docs/START-HERE-HINGLISH.md) · [API contract](docs/API.md) · [Test results](docs/VERIFICATION.md) · [Mobile](docs/screenshots/mobile.png) · [Desktop](docs/screenshots/desktop.png)
After building the frontend and starting FastAPI, open [Swagger UI](http://localhost:3000/docs), [ReDoc](http://localhost:3000/redoc) or the [WebSocket playground](http://localhost:3000/ws-demo). [Import the Postman collection](docs/Krikbuzz.postman_collection.json).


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

## Run from the project root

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

For a running server use `npm --prefix frontend run load -- http://localhost:3000`. The driver uses 50 sockets, checks ordering and latency, compares REST replay and reconnects across the live boundary. Use synchronized clocks. Verify existing match history without writing to it using `python -m backend.scripts.verify_history backend/data/live.db`.

[Architecture and deployment](docs/ARCHITECTURE.md) explains Redis, storage, AI guardrails, scale and hosting. The stadium artwork is AI-generated. Font and flag notices are under [docs/licenses](docs/licenses).
