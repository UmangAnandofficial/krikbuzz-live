# Verification evidence

The 22 December checks used a Linux cloud computer with a two-core quota, Python 3.12, Node.js 24 and Chromium. GitHub Actions independently tested a fresh checkout. Both measured traffic on a single host. Repeat the [live check](DEPLOYMENT.md) against the deployed HTTPS origin before submitting it.

## Automated checks

| Check | Observed result |
| --- | --- |
| `RUN_MODEL_TEST=yes python -m pytest backend/tests -q` | 139 passed, including 116 cases in test_questions.py. The suite also covers authentication and roles, HTTP contracts, long replay, scoring, concurrent picks, moderation, persistence, OpenAPI and the native Qwen smoke test. |
| `npm --prefix frontend test` | 14 passed in the Playwright suite. Covers isolated browser journeys, offline reload, replay and recap, keyboard focus, responsive widths 320–1366, score parity, an innings boundary and a 700-event recap. The browser suite uses deterministic fallback mode. |
| `python -m backend.scripts.verify_history backend/data/live.db` | 24,723 consecutive deliveries and the complete stored scorecard reproduced. |
| Build and lint | Vite production build, Ruff checks and formatting passed. Compose config and the Caddyfile validated. |
| Manual browser recovery | Mobile Chromium reloaded offline at sequence 18,656. On reconnect it received 18,657–18,661. A six, a dot, a wide, a four and a single added 12 runs across four legal deliveries. [Screenshot](screenshots/reconnect.png). |

## Latest two-process check

Code through `ac7f2b4` ran natively on one machine with two FastAPI processes, Qwen in both, a shared SQLite volume and Redis pub/sub. The primary served localhost port 3000, the secondary served port 3102 with its simulator disabled. The tests split connections evenly, verified four replayed deliveries followed by live play and checked the slowest delivery. Both runs passed. These short samples exclude public network latency.

| Clients | Received in order | Longest interval | p95 delay | Maximum delay |
| --- | ---: | ---: | ---: | ---: |
| 50 | 300/300 | 2,646 ms | 14 ms | 14 ms |
| 100 | 1,200/1,200 | 2,648 ms | 13 ms | 19 ms |

The live check at delivery 24,735 saw 89 model-generated lines among the most recent 90, a grounded answer for the top scorer and two refusals. The initial factual line appears before asynchronous inference.

```sh
SECOND_URL=http://localhost:3102 npm --prefix frontend run check:live -- http://localhost:3000
SECOND_URL=http://localhost:3102 CLIENTS=100 BALLS=12 npm --prefix frontend run load -- http://localhost:3000
```

## GitHub Actions with background push coverage

[Run 51040589046](https://github.com/UmangAnandofficial/krikbuzz-live/actions/runs/51040589046) tested `d0a5a01` using full Chromium. It passed 138 Python tests, skipped the native model smoke test, passed all 14 Playwright tests and received 300/300 messages with a maximum local delay of 186 ms.

The first run of the closed-tab check intermittently read an empty notification list. Waiting for activation alone also failed once in six local repetitions. The updated test waits for zero window clients and native notification acceptance before reading the saved title, body and delivery ID. It then passed eight consecutive local repetitions. Provider delivery and physical display on a phone remain unverified.

## Earlier GitHub Actions baseline

[Run 50993784281](https://github.com/UmangAnandofficial/krikbuzz-live/actions/runs/50993784281) tested commit `b1e7377` on 22 December. The runner passed 128 backend tests and 8 Chromium tests. It skipped the optional native model smoke test. It then split 50 WebSockets between two FastAPI processes using Redis, with inference disabled. The clients received 300 of 300 deliveries in order. The p95 delay was 10 ms, the maximum was 15 ms, and the longest interval between deliveries was 2,617 ms. A reconnect received four historical deliveries followed by the next live one.

## Earlier Docker rehearsal with the model active

The test used the built React assets, Caddy on localhost port 3080, Redis, two FastAPI containers with shared SQLite storage and Qwen2.5-0.5B in both containers. The two FastAPI logs confirmed an even socket split. The staging machine used the prebuilt UI Docker target and the model job verified previously downloaded weights. Public DNS, TLS and an uncached model download inside Docker remain unverified.

| Sockets | Ball messages | Longest delivery interval | p95 delay | Maximum delay | Reconnect |
| --- | ---: | ---: | ---: | ---: | --- |
| 50, six deliveries each | 300/300 | 2,656 ms | 46 ms | 57 ms | Passed |
| 100, twelve deliveries each | 1,200/1,200 | 2,645 ms | 27 ms | 28 ms | Passed |

Each client checks consecutive sequence IDs, timestamps and nonempty initial commentary. Delay runs from the server timestamp before persistence to arrival at the client. An extra socket receives four historical deliveries then the next live one. The two short runs took place at different stages of model warm-up. They are samples, not a capacity guarantee.

During the 100-socket run, the two API process trees, Redis and Caddy used about 1.58 CPU cores on average. Peak sampled summed resident memory was about 1,601 MiB. Summing resident memory can double-count shared pages. The sample excludes OS and Docker overhead, and the scenario did not include 100 fans asking questions at once. Allow CPU headroom during deployment.

```sh
npm --prefix frontend run check:live -- http://localhost:3080
CLIENTS=100 BALLS=12 npm --prefix frontend run load -- http://localhost:3080
```

## Live AI check

At sequence 67 the proxy returned a Qwen answer for the top scorer and refusals for an unknown player and a future result. A separate WebSocket observation ran from delivery 96 through 127. By the time the AI summary arrived, 31 of those 32 deliveries had received an AI replacement event. A follow-up history query confirmed all 32 stored lines had source `ai`. The summary contained exactly three highlights and was retained in the snapshot. India finished 181/3, Kohli made 80 off 42, and the innings had 20 boundaries and six extras. These are simulated test results.

## Background notifications, voice and highlights

The push tests used a generated subscription, real Web Push encryption and a local provider double. The test recipient read the expected score and dismissal. Holding the provider open did not block a subsequent delivery. Both API instances exposed the same public application key. Chromium registered the expected notification after the match tab closed when its test interface supplied a PushEvent. Voice tests substituted only the speech recognizer and sent the resulting question through FastAPI.

In simulated innings 206, the saved AI summary reported Australia 134/6 in 20 overs, Tim David 30 off 31, and an India win by 22 runs. All three lines matched the server's allowed facts. Under concurrent inference a separate 120-ball test summary exceeded the nine-second deadline. A timed diagnostic took 9.24 seconds on the original prompt. Removing repeated facts reduced that sample to 6.77 seconds, and the full native suite then passed with the original deadline. Timings vary. The latest pending summary is retried when capacity becomes available.

## Observed limitations

- Compiling the native library while simultaneously running the model test caused an inference timeout on the two-core host. With compilation finished, the full test suite passed with unchanged timeouts. Keep builds out of the evaluation window.
- The first proxy test returned HTTP 403 during WebSocket upgrade because the environment proxy intercepted internal requests. The Compose proxy now sends internal service traffic directly. Both reported runs used this configuration.
- Unknown players, unsupported scopes and ambiguous names are refused. Supported wording is intentionally bounded. The rule filter remains active when moderation inference times out. It can miss subtle abuse.
- Both API processes use one local disk. The primary alone advances the match. Production latency and multi-host failover require separate testing.
- Offline tests used Chromium mobile emulation. Microphone input and device notifications need physical-device verification. Chromium accepted a test PushEvent with the match tab closed. External provider delivery to a physical device still needs testing.
