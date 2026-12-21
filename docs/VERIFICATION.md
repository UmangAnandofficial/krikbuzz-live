# React + FastAPI verification

All checks ran on one Linux Cloud computer with a two-core CPU quota, Python 3.12, Node.js 24 and Chromium. The endpoints were exercised over localhost. Public network latency still needs a run on the submission URL.

## What was checked

| Check | Result |
| --- | --- |
| Python domain and API contracts | 11 passed, including the 80/2 to 89/3 example, a wide locking an over, simultaneous duplicate picks, exact and adjacent scoring, authentication, role enforcement, rate limits, moderation, REST history, reconnect and database restart. |
| Local model | 1 additional test passed with Qwen2.5-0.5B. Covered constrained commentary, grounded Q&A, moderation and the three-line summary. |
| React and browser | 5 checks covering signup, chat, predictions, ranks, Ask, logout, responsive layout, offline reload, reconnect from the last saved cursor and re-creating the FastAPI scorecard in JavaScript. |
| Migration | Verified all 872 pre-migration deliveries against Python before and after copying SQLite. Compared the entire final snapshot and row counts for accounts, sessions, picks, messages and innings. Tested a fixed legacy password fixture. |
| Tooling | Vite production build, Ruff lint and formatting checks passed. The frontend npm audit reported no known vulnerabilities at verification time. |

## WebSocket delivery

Each run connected 50 clients to the same match for six consecutive balls. Latency starts at the timestamp assigned before persistence and ends on receipt by the load driver. Each stream was checked for missing or duplicate sequence numbers. A separate connection replayed four saved deliveries followed by the next live one.

| Local setup | Ball messages | p95 | Maximum | Reconnect |
| --- | ---: | ---: | ---: | --- |
| FastAPI with local Qwen enabled | 300 / 300 | 12 ms | 13 ms | Passed |
| Two FastAPI instances, Redis 7.2.7, 25 clients each, AI off | 300 / 300 | 11 ms | 15 ms | Passed |

The long replay test starts at sequence 47 and crosses several pages of history. The browser test goes offline for 5.8 seconds, reconnects with the saved cursor and checks that all retained deliveries are contiguous.

## Limits

- The two Redis processes share one local SQLite file. These measurements do not establish multi-host capacity.
- The model uses constrained output with deterministic fallbacks. Its moderation can miss contextual abuse.
- Voice recognition and browser alerts depend on browser features and permissions. Physical microphone input and device notifications were not verified.
- All cricket events and labelled demo chat entries are simulated.

See [setup and tests](../README.md) and [the two-instance instructions](ARCHITECTURE.md).
