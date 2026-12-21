# Krikbuzz Live

A mobile-first India vs Australia match centre. A simulated T20 runs continuously at `demo`. Watch without an account, ask a scorecard question or sign up to predict runs and join chat.

[Hinglish walkthrough and worked example](docs/START-HERE-HINGLISH.md) · [Verification notes](docs/VERIFICATION.md)
[Mobile screenshot](docs/mobile.png) · [Desktop screenshot](docs/desktop.png)


## Run it locally

Use Node.js 24 LTS, npm and a current browser. Run these from the project folder.

```sh
npm ci
npm run model
npm run build
npm start
```

Open [localhost:3000](http://localhost:3000). The server hosts the built React app, API and native WebSocket protocol on one port. Rebuild after client edits. Node runs the simulator even when no browser is connected.

`npm run model` downloads the [Qwen2.5-0.5B-Instruct GGUF Q4_K_M model](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) from the model publisher and verifies its SHA-256. Allow about 491 MB for weights. No API key is required. The app uses a prebuilt node-llama-cpp CPU binary. Verify that the `ai` field of `GET /api/matches/demo/state` changes from `loading` to `Qwen2.5-0.5B`. If the model is absent or the binary fails, the app serves factual template commentary, deterministic answers and a local abuse filter in `facts` mode. Verify AI before submitting.

The default first launch generates 44 warm-up deliveries. A few clearly labelled demo chat messages keep the empty room active. Neither demo chat nor the simulator adds leaderboard entries. Set `DEMO_SEED=off` before first launch to start at zero with no synthetic chat.

### Configuration

Use the environment or copy `.env.example` to `.env`. All settings are optional for the single-process demo.

| Variable | Purpose |
| --- | --- |
| PORT | Defaults to 3000. Listen on all interfaces. |
| DB_PATH | Writable local SQLite file. Defaults to data/live.db. |
| ADMIN_EMAIL, ADMIN_PASSWORD | Set both before first launch to create an admin. Choose a unique email and a long random password. An existing fan is never promoted. Restarting with a new password does not reset a stored account. |
| MODEL_PATH | Local GGUF path, default models/qwen.gguf. |
| AI_MODE | Set to off for fast deterministic tests. |
| REDIS_URL, REDIS_CHANNEL | Optional Redis pub/sub endpoint and room for both processes. |
| SIMULATOR | Set to off on a secondary server. |

The API never accepts a client-provided role. Passwords use salted scrypt and sessions use random bearer tokens with a seven-day expiry. Only token digests are stored server-side. The browser stores the bearer token locally. Sign out on shared devices. For a public production service, use stricter session storage, trusted proxy configuration and edge-level abuse prevention.

## What the server guarantees

- **Ordering.** A SQLite WAL transaction appends the delivery, advances the snapshot and settles over scores before broadcasting. Every wide and no-ball gets its own sequential integer. Each new innings gets a monotonically increasing ID so loops cannot collide. The displayed innings number alternates between 1 and 2.
- **Reconnect.** The browser loads a snapshot and opens a socket at its sequence. The hub replays the durable log in pages of 128. A replaying socket skips live fan-out until it catches up. A sequence gap causes recovery from the last accepted number. Slow sockets have a send-buffer limit.
- **Scoring.** India bat first. Innings end at 120 legal balls, ten wickets or a successful chase. The simulation includes singles, doubles, triples, fours, sixes, wickets, dots, one-run wides and one-run no-balls. It simplifies free hits, dismissals, byes and runs scored off no-balls. The projected total assumes the current rate for 120 legal balls.
- **Predictions.** The authoritative target is `nextPrediction` in the match response. Overs are one-based. The first delivery closes the pick even if illegal. A unique database key prevents duplicate entries across requests. Exact picks get 10, adjacent picks 3 and opposite picks 0. A shortened final over is settled on its actual total. Unplayed picks are void. The leaderboard covers all games on the demo stream and shows up to 100 users.
- **AI.** The first ball message always has a factual line. A separate inference process generates constrained wording from stored shot and result fields. The hub sends a commentary patch for the same seq. Idle capacity retries unfinished deliveries. Ask uses an allowlist of supported stats, model intent classification, server-side arithmetic and validated answer variants. The model cannot introduce an arbitrary numeric value. Unsupported requests get a refusal. The innings summary ranks three factual lines using the model.
- **Moderation.** A deterministic filter catches common abuse, including some Hinglish. The model also classifies messages as SAFE or BLOCK. If inference times out, the deterministic filter remains in effect. Moderation can miss nuanced abuse. The chat rate limit is per authenticated account in a rolling ten-second window.
- **Offline.** After a first successful visit on HTTPS or localhost, a service worker caches the UI assets. The browser keeps the scorecard and 90 most recent events for offline viewing. No authenticated API response goes into the service worker cache. Voice questions require browser speech recognition and microphone permission. Browser wicket alerts require a connected open page. They do not use background Web Push.

## HTTP and WebSocket contract

Send JSON with `Content-Type: application/json`. Authenticated routes use `Authorization: Bearer <token>`. Replace `:id` with `demo`.

| Route | Input / result |
| --- | --- |
| GET /api/health | `{"status":"ok"}` |
| POST /api/auth/signup | `{email,password,name}` → `{token,user}`, status 201. Password length 8–256. |
| POST /api/auth/login | `{email,password}` → `{token,user}` |
| POST /api/auth/logout | Revokes the current bearer token. |
| GET /api/matches | `{matches:[{id,seq,innings,over,state,nextPrediction,...}]}` |
| GET /api/matches/:id/balls?since=42 | `{balls:[...]}` with seq greater than 42 in ascending order. |
| GET /api/matches/:id/state | Snapshot, recent balls, last innings summary, messages, leaderboard and model status. |
| POST /api/matches/:id/predictions | Authenticated `{innings,over,bucket}`, bucket exactly `0-5`, `6-10` or `11+`. Status 201 or 409 if locked or repeated. |
| GET /api/matches/:id/predictions | Authenticated account’s latest picks. |
| GET /api/matches/:id/leaderboard | `{leaderboard:[{rank,userId,name,points,correct,played}]}` |
| POST /api/matches/:id/chat | Authenticated `{text}`, up to 280 characters. Status 201, 422 for abuse or 429 for exceeding five messages in ten seconds. |
| GET /api/matches/:id/chat | Latest 60 saved messages. |
| POST /api/matches/:id/ask | `{question}` → `{answer,seq,source}`. Try “Who is the top scorer?” or “What happened on the last ball?” |
| POST /api/matches/:id/simulate | Admin-only extra delivery. Anonymous callers get 401 and fans get 403. |

Connect with `ws://localhost:3000/ws?matchId=demo&since=42` after the stream has reached 42. Use `wss` on HTTPS. Omit since or use zero for all history. Advance the cursor **only** on type `ball`. Other events are `chat`, `leaderboard`, `commentary` and `summary`. Each ball includes its match ID, seq, server timestamp in milliseconds, innings, over, ball, batter, bowler, runs, extra, legal flag, wicket flag, score, commentary and end flags.

## Verify and deploy

```sh
npm test
RUN_MODEL_TEST=yes npm test
npx playwright install chromium
npm run e2e
npm run load -- http://localhost:3000
```

The default tests skip CPU inference. The opt-in command includes it. Browser tests start a separate in-memory server on 3121 after a build. Set `CHROMIUM` to an installed Chromium executable as an alternative to the browser install. The load script needs a running app. It opens 50 sockets by default, checks sequence order and latency and verifies REST replay followed by a reconnected live event. Use synchronized clocks between hosts.

For judging, use an always-on Node 24 web service with persistent local disk and WebSocket upgrades. Use a build command of `npm ci && npm run model && npm run build` and start with `npm start`. Ensure the deployment includes the downloaded model, production dependencies and dist. Mount the disk at a writable path and set DB_PATH to a file on that disk. Use HTTPS and route both /api and /ws to this service. Check the health endpoint, the AI field and the stream from outside the hosting network. Repeat the load command against the actual public origin before sharing it. A host that sleeps between requests will interrupt the demo.

### Two processes with Redis

Run Redis locally. In two terminals on the **same host** with the same project directory and local DB_PATH, start the primary first.

```sh
REDIS_URL=redis://127.0.0.1:6379 PORT=3101 npm start
REDIS_URL=redis://127.0.0.1:6379 PORT=3102 SIMULATOR=off npm start
```

From a third terminal run `SECOND_URL=http://localhost:3102 npm run load -- http://localhost:3101`. This splits the clients evenly. Both processes forward Redis events. The database remains authoritative and a periodic check repairs gaps in the ball stream. Other event types refresh on reconnect. SQLite WAL needs shared local filesystem locking. For separate machines, migrate the durable log, accounts and picks to a shared transactional store such as Postgres, elect a single simulator and move inference to dedicated workers. Large historical REST replays and leaderboard aggregation need streaming and rollups as the log grows.

The stadium illustration is AI-generated. Flag artwork comes from flag-icons. Font and flag license notices are in docs. Model weights are downloaded separately under the publisher’s license.
