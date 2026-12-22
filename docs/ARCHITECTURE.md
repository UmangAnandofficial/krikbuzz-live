# Architecture and deployment

## One delivery

The FastAPI lifespan starts the SQLite worker, socket hub, optional model worker and simulator. The simulation runs with zero viewers. An admin can request one additional delivery. Every new innings receives a monotonically increasing ID, including after a game loops.

1. The scoring engine simulates an outcome and shot. A SQLite WAL transaction assigns the next sequence, writes that delivery and advances the match snapshot. If the over ends the same transaction scores predictions. Only committed events go to fans.
2. The hub puts each serialized event in a bounded queue per phone. One slow connection cannot block other senders. A socket that fills its queue closes with code 1013 and can resume using its last accepted cursor.
3. React applies ordered events to the saved scorecard. Delivery sequence includes wides and no-balls. The over count includes only legal balls. The Python engine and React reducer use the same team data. A browser-side test reconstructs a server snapshot from its log and checks both implementations agree.
4. A separate Python process uses llama-cpp-python to generate a one-line commentary within an allowed set of phrases for the recorded shot and outcome. The first message already contains a factual line. A later commentary event replaces the text for that sequence. Idle time retries unfinished lines.

## Reconnect and replay

The phone opens a WebSocket with its last accepted sequence. The hub registers the queue before reading the database high-water mark. It sends all missing rows through that mark in batches of 128, then drains messages received during replay. It skips any overlap and consults the log if it sees a gap. There is one writer per socket. REST history also fixes an upper sequence for each response and streams JSON in pages of 256. The UI caches the most recent 90 deliveries and the scorecard for offline viewing.

## Rules and guardrails

- India bat first. Each innings ends at 120 legal balls, ten wickets or a successful chase. The model supports one-run wides and no-balls. It simplifies free hits, byes, dismissals and runs scored off no-balls. Projected totals assume a constant run rate.
- Passwords use salted scrypt. Seven-day bearer sessions store only token digests on the server. The browser stores the token locally. Log out on shared devices. Add trusted proxy settings, stronger session isolation and edge abuse controls for production use.
- The first delivery, including an extra, locks an over. A unique key prevents repeated picks. Exact, adjacent and opposite buckets get 10, 3 and 0 points. The final partial over settles at its actual total and unplayed picks are void. The leaderboard shows up to 100 fans across the demo stream.
- Chat allows five messages per authenticated account in a rolling ten-second window. An abuse filter and classifier run before persistence. On inference timeout the filter remains active. These controls can miss subtle abuse.
- Ask uses a snapshot with a sequence number, supported stat queries and constrained model output. Only server-computed values can enter a returned answer. Unsupported questions get a refusal. At innings end, the model phrases three highlights from validated score, batter and finish facts.
- Voice input requires browser support and microphone permission. A browser can opt into in-tab notifications or, when configured, encrypted [background Web Push](DEPLOYMENT.md#background-wicket-alerts). Both require notification permission.

## Redis on two FastAPI instances

Run Redis locally and use two terminals with the virtual environment activated. Start the primary first. Both processes share one database file on the same machine. For a lightweight transport test, set AI_MODE=off on both.

```sh
REDIS_URL=redis://127.0.0.1:6379 PORT=3101 python -m backend.main
REDIS_URL=redis://127.0.0.1:6379 PORT=3102 SIMULATOR=off python -m backend.main
```

In a third POSIX terminal run the split load test.

```sh
SECOND_URL=http://localhost:3102 npm --prefix frontend run load -- http://localhost:3101
```

Redis delivers live updates between instances. The sequence log is authoritative. A 400 ms check repairs missed ball publications. Other events refresh on reconnect. SQLite WAL depends on local filesystem locking. For multiple hosts, migrate the durable log, accounts and predictions to a shared transactional store such as Postgres. Elect one simulator, use dedicated inference workers and roll up leaderboard totals.

## Submission deployment

Use an always-on Python 3.12 web service with persistent local disk, enough CPU and memory for the model, HTTPS and WebSocket upgrades. The build environment needs Node 24 for the React build and a C++ compiler for the CPU extension. Run the README install, model and build steps from the repository root. Include frontend/dist, shared/teams.json, backend and the verified weights in the running environment. Configure DB_PATH on the mounted disk. Set MODEL_PATH if the weights are outside backend/models.

Start with `python -m backend.main`. The process reads PORT and binds to all interfaces. Forward the root page, /api and /ws to the same service. Use one process for a standalone SQLite deployment. A sleeping service interrupts the demo.

Verify the health endpoint and AI status on the public origin. Test guest viewing, authenticated actions and reconnect with two browsers. Run the load driver against that origin before sharing the link. Local benchmark numbers do not establish public network latency or capacity for 100,000 fans.
