# Verification record

The checks below ran on one Linux Cloud computer with two CPU cores of quota, Node 24.22.3, a local SQLite database and Chromium. The app was built from a clean npm install. WebSocket results measure host-local connections. Public network latency and hosting cold starts still need a test on the submission URL.

## Automated checks

| Check | Result |
| --- | --- |
| Scoring and API contracts | 10 passed. Includes legal deliveries, 80/2 to 89/3, wide lock, double prediction, score settlement, leaderboard, admin restriction, chat, refusal, replay and persistence across database connections. |
| Qwen CPU smoke test | 1 passed. Generated permitted commentary and scorecard answer, checked moderation and a three-line innings summary. |
| Playwright | 4 passed. Covered mobile sign-up, picks, ranks, chat, Ask, logout, offline reload, live reconnect and layouts from 320 to 1366 pixels. |
| Dependency audit | npm audit reported zero known vulnerabilities at verification time. |

## Realtime delivery

Each run connected 50 WebSocket clients to the same match for six consecutive balls. Latency starts at the server timestamp assigned before persistence and ends at receipt by the load driver. Each stream was checked for missing and duplicate sequence numbers. A separate reconnect checked four saved deliveries and the next live one.

| Local configuration | Ball messages | p95 | Maximum | Replay followed by live |
| --- | ---: | ---: | ---: | --- |
| Single process, Qwen worker enabled, final preview | 300 / 300 | 13 ms | 13 ms | Passed |
| Two Node processes, Redis 7.2.7, 25 clients each, AI off | 300 / 300 | 13 ms | 14 ms | Passed |

A separate long replay test starts from seq 47, crosses multiple 128-row batches, reconnects and checks REST against socket order. The browser test independently goes offline for 5.8 seconds and checks that the new URL uses the last saved cursor and all retained deliveries are contiguous.

## Scope

- No external public URL was tested. The two Redis processes share one local database on the same machine. This test does not establish capacity for 100,000 users.
- The model is small. Its phrasing is deliberately constrained and there are deterministic fallbacks. With two CPU models running at once, the original cold first prompt timed out. Priming the model before declaring it ready and allowing longer asynchronous ball generation resolved the observed failure on a clean rerun.
- Voice recognition and device notification permissions depend on the browser. They were not verified with a physical microphone or mobile notification service. Wicket alerts operate during an active connection.
- Simulator outcomes, player statistics and the labelled demo chat are synthetic. The match is not a real sporting event.

See the [run and test instructions](../README.md) to reproduce each check.
