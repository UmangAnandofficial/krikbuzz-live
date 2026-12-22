# Verification evidence

The 22 December checks used a Linux cloud computer with a two-core quota, Python 3.12, Node.js 24 and Chromium. GitHub Actions independently tested a fresh checkout. Both measured traffic on a single host. Repeat the [live check](DEPLOYMENT.md) against the deployed HTTPS origin before submitting it.

## Automated checks

| Check | Observed result |
| --- | --- |
| `RUN_MODEL_TEST=yes python -m pytest backend/tests -q` | 129 passed, including 116 cases in test_questions.py. The suite also covers authentication and roles, HTTP contracts, long replay, scoring, concurrent picks, moderation, persistence, OpenAPI and the native Qwen smoke test. |
| `npm --prefix frontend test` | 8 passed in the Playwright suite. Covers isolated browser journeys, offline reload, replay and recap, keyboard focus, responsive widths 320–1366, score parity, an innings boundary and a 700-event recap. The browser suite uses deterministic fallback mode. |
| `python -m backend.scripts.verify_history backend/data/live.db` | 18,666 consecutive deliveries and the complete stored scorecard reproduced. |
| Build and lint | Vite production build, Ruff checks and formatting passed. Compose config and the Caddyfile validated. |
| Manual browser recovery | Mobile Chromium reloaded offline at sequence 18,656. On reconnect it received 18,657–18,661. A six, a dot, a wide, a four and a single added 12 runs across four legal deliveries. [Screenshot](screenshots/reconnect.png). |

## GitHub Actions

[Run 50993784281](https://github.com/UmangAnandofficial/krikbuzz-live/actions/runs/50993784281) tested commit `b1e7377` on 22 December. The runner passed 128 backend tests and 8 Chromium tests. It skipped the optional native model smoke test. It then split 50 WebSockets between two FastAPI processes using Redis, with inference disabled. The clients received 300 of 300 deliveries in order. The p95 delay was 10 ms, the maximum was 15 ms, and the longest interval between deliveries was 2,617 ms. A reconnect received four historical deliveries followed by the next live one.

## Docker rehearsal with the model active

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

## Observed limitations

- Compiling the native library while simultaneously running the model test caused an inference timeout on the two-core host. With compilation finished, the full test suite passed with unchanged timeouts. Keep builds out of the evaluation window.
- The first proxy test returned HTTP 403 during WebSocket upgrade because the environment proxy intercepted internal requests. The Compose proxy now sends internal service traffic directly. Both reported runs used this configuration.
- Unknown players, unsupported scopes and ambiguous names are refused. Supported wording is intentionally bounded. The rule filter remains active when moderation inference times out. It can miss subtle abuse.
- Both API processes use one local disk. The primary alone advances the match. Production latency and multi-host failover require separate testing.
- Offline tests used Chromium mobile emulation. Microphone input and device notifications need physical-device verification. Chromium accepted a test PushEvent with the match tab closed. External provider delivery to a physical device still needs testing.
