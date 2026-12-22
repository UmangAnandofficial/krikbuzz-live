# Krikbuzz Live API

Interactive FastAPI docs are available at [localhost:3000/docs](http://localhost:3000/docs).
Build the frontend first with `npm --prefix frontend run build` to serve Swagger and ReDoc assets locally. [Read the reference](http://localhost:3000/redoc) or [download OpenAPI](http://localhost:3000/openapi.json).

**Test reconnect** — Open the [playground](http://localhost:3000/ws-demo), leave Since blank and connect. Disconnect after a ball, wait eight seconds and reconnect. The cursor stays at your last delivery. Expand a row to inspect the JSON. The newest events appear first. Replay labels use the server sequence sampled just before connecting.

**Postman** — Import [the collection](Krikbuzz.postman_collection.json), set `baseUrl` and sign up with unique credentials. Login and signup save the bearer token in the collection. Clear it before sharing an export. Read the current nextPrediction before submitting a pick. Regenerate with `python -m backend.scripts.postman`.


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
| GET /api/matches/:id/push | Background availability, VAPID public key, and opt-in duration in milliseconds. |
| POST /api/matches/:id/push/subscribe | Fan token plus the browser's PushSubscription JSON. Returns the expiration timestamp in milliseconds. Disabled servers return 503. |
| POST /api/matches/:id/push/unsubscribe | The same subscription JSON revokes alerts on this device, including after logout. Returns `{"ok":true}` without disclosing membership. |
| POST /api/matches/:id/simulate | Admin-only extra delivery. Anonymous callers get 401 and fans get 403. |

Connect with `ws://localhost:3000/ws?matchId=demo&since=42` after the stream has reached 42. Use `wss` on HTTPS. Omit since or use zero for all history. Advance the cursor **only** on type `ball`. Other events are `chat`, `leaderboard`, `commentary` and `summary`. Each ball includes its match ID, seq, server timestamp in milliseconds, innings, over, ball, batter, bowler, runs, extra, legal flag, wicket flag, score, commentary and end flags.
