# Krikbuzz Live architecture

The demo runs India vs Australia continuously on one Linux host. Caddy serves one origin for the React PWA, HTTP API and WebSocket. A single API process also works without Docker or Redis.

```mermaid
flowchart TD
    P[React PWA] <-->|HTTPS and WSS| C[Caddy]
    C <--> A[FastAPI primary]
    C <--> B[FastAPI secondary]
    A --> S[Timed simulator]
    S --> D[(SQLite WAL on local volume)]
    D <--> A
    D <--> B
    A <-->|publish and subscribe| R[(Redis)]
    B <-->|publish and subscribe| R
    A <--> Q[Qwen worker A]
    B <--> W[Qwen worker B]
    A --> N[Wicket notifications]
    B --> N
    N --> H[Browser push provider]
    H --> P
```

## Data and transaction boundaries

| Table | Key and responsibility |
| --- | --- |
| users, sessions | Unique email, salted scrypt password hash and server-assigned role. Sessions contain token digests and expiration. |
| matches | Match ID, latest sequence, complete scoreboard and last delivery time. |
| balls | Primary key `(matchId, seq)`. Outcome and post-delivery score persist together. Commentary can be enriched later. |
| innings | Stores final batting and bowling figures and three highlights per innings. |
| predictions | Unique `(matchId, innings, overNum, userId)`. The leaderboard aggregates settled points. |
| push_identity, wicket_alerts | Shared signing identity and expiring opt-ins keyed by match and device endpoint. |
| chat, limits | Approved messages and rolling request windows shared by the two processes. |

The [schema](backend/db/schema.sql) and [transaction code](backend/db/store.py) are authoritative. Each process serializes SQLite work on a dedicated thread. In one immediate transaction the simulator appends the next delivery, updates the snapshot, settles a completed over and saves a completed innings. The primary publishes after commit. Picking an over takes the same write lock, so a request racing the opening wide cannot be accepted twice or after the over starts. Wides and no-balls increase sequence and runs without advancing the legal count.

## Reconnect without gaps

```mermaid
sequenceDiagram
    participant Fan
    participant Hub
    participant DB
    Fan->>Hub: /ws?matchId=demo&since=101
    Hub->>Hub: Register a bounded queue
    Hub->>DB: Read committed tip
    DB-->>Hub: 105
    Hub->>DB: Fetch 102 through 105 in order
    Note over Hub: Queue new broadcasts during replay
    Hub-->>Fan: 102, 103, 104, 105
    Hub-->>Fan: 106, then live
```

The [hub](backend/services/hub.py) drains one writer per socket. A gap triggers a database read. Duplicates at or below the cursor are dropped. A full 512-event queue closes the connection with 1013 so a stalled client can resume. A periodic tip check on Redis-enabled nodes repairs lost delivery notifications. Redis carries transient broadcasts. The database retains the history.

The [browser](frontend/src/hooks/useMatch.js) counts only contiguous ball events toward the replay cursor. On reconnect the recap counts events through the snapshot sequence, then freezes while new live play continues. It sums runs and wickets directly, so a new innings cannot produce a negative total. The detail list holds at most 90 deliveries. An online first visit starts from a fresh snapshot. An offline reload uses the cached UI and scorecard.

## AI boundaries

- Every ball has an immediate factual line. Qwen generates a constrained replacement on a separate process. The update reuses the same sequence. Missing commentary is retried when inference is idle.
- [Query resolution](backend/services/questions.py) validates the requested stat, lineup, player and team. Unknown or ambiguous names and unsupported scopes produce a refusal. The server computes one eligible [fact](backend/services/facts.py) and checks output against allowed variants. The answer includes the snapshot sequence.
- Chat has a rule filter and a constrained classifier. If the classifier times out, the rule filter is the remaining protection. Subtle abuse can get through.
- Three scorecard lines appear immediately at innings end. The model generates one line per category (total, leading batter, finish) under a grammar built from that innings. The server validates each complete line before storing and broadcasting it. A background task checks for a pending latest summary when the model is idle. The UI labels the fallback separately.

## Capacity and trade-offs

SQLite keeps the single-host demo inexpensive. The two API processes share one volume and one host failure domain. The secondary serves fans but does not run the timer. A primary outage pauses simulated play until the service restarts. Redis repairs missing ball notifications through the database. A disconnected fan may need to refresh chat or rankings.

At 100,000 fans a 500-byte event represents about 50 MB outbound per broadcast before framing, TLS and extra events. Measure socket memory, broadcast duration, slow consumers and reconnect backlog. For multiple machines move data to a transactional shared database, elect a simulator with fencing, publish from a transactional outbox, and separate inference from socket servers. Load-test again before making capacity claims.

[Deployment](docs/DEPLOYMENT.md) · [Scoring rules and operational notes](docs/ARCHITECTURE.md) · [API reference](docs/API.md)

## Wicket notifications

Only the process that commits a wicket starts a [Web Push job](backend/services/push.py). Redis subscribers and replay clients never enqueue another notification. Each registration stores the current sequence as its lower bound and expires in 30 minutes. Fans can register four devices. Device credentials enable opt-out after logout. The [service worker](frontend/src/sw.js) uses the delivery ID as its notification tag. Background mode suppresses the in-tab sender.

Both API instances share one VAPID identity. Web Push payloads are encrypted for the browser. Only known HTTPS provider endpoints are accepted and redirects are disabled. Sends run outside the score transaction with bounded concurrency, per-request timeouts and a 15-second batch deadline. HTTP 404 and 410 retire stale subscriptions. Jobs are best effort. A restart may lose an in-flight notification, while the committed delivery remains available for replay.
