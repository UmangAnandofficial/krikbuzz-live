# Deploy one Linux host

Use Docker Engine with BuildKit and the Compose v2 plugin. Start with a 4 vCPU, 8 GB RAM host if running both CPU model workers. This is a planning estimate. Confirm actual timing on the rented machine before submission. Allow several GB for Docker images, compilation, logs, a 491 MB model and the delivery log. A fresh build compiles llama.cpp and takes several minutes. The first startup downloads the pinned GGUF model and verifies its checksum.

## Rehearse locally

```sh
docker compose config --quiet
docker compose build model
docker compose up -d --no-build
docker compose ps -a
docker compose logs --tail 40 model primary secondary proxy
```

The one-shot model job must exit with status 0. Redis, primary, secondary and proxy should remain running. The primary initializes the database first. Both APIs share the same image. Docker Compose binds only to loopback by default. Open http://localhost:3080, wait for the score to move and check the model field at /api/matches/demo/state. Give the primary time to generate some AI commentary before running the test below.

If the production frontend was already built on the host, run `UI_SOURCE=prebuilt docker compose build model` instead. Run `npm --prefix frontend ci` and `npm --prefix frontend run build` first. This option skips the Node container stage. Keep the complete frontend/dist directory including docs assets.

## Publish only after choosing a host and hostname

1. Use a stable public hostname with a DNS A record pointing at the server. Only configure IPv6 if the host actually serves IPv6. Leave ports 80 and 443 open for Caddy and allow administrative SSH only from trusted addresses. Keep Redis and the two API containers private.
2. Copy the root .env.example to .env. Set SITE_ADDRESS to the hostname without a scheme, HTTP_BIND to 0.0.0.0:80 and HTTPS_BIND to 0.0.0.0:443. Set a private admin email and a unique password before first launch if admin access is needed. Keep this file and all credentials outside Git. Changing those variables later does not rotate an existing password.
3. Start the stack as above. Caddy handles public TLS issuance and renewal. Wait for the site to load from a different network in a private browser window. Confirm that /ws negotiates WSS and the match updates with no sign-in.
4. From another machine with Node 24, synchronized time and the frontend dependencies installed, substitute the actual HTTPS origin below. Save the output and the time of the run.
5. Keep the server and DNS active through **31 January**. Confirm that renewal and any hosting credits last through that date. The submitted links lock on submission. Make a restorable off-host backup regularly.

```sh
npm --prefix frontend run check:live -- https://your-host.example
```

The check requires the local model to be ready, exercises two refusals and top scorer, checks the documentation routes and anonymous admin denial, then runs 50 WebSockets and ordered replay. It sends only test questions and an unauthenticated simulation request, which the running app rejects. The test checks each sequence, the maximum observed simulator interval and maximum end-to-end delivery delay. A local run cannot establish public latency. Test offline reload, reconnect, signup, picks and chat interactively too.

## Operations

- Inspect `docker compose stats --no-stream` and `docker compose logs --tail 100 primary secondary`. Check for a stalled seq, model fallback, free disk and certificate renewal. The default Docker log driver should have rotation configured.
- For updates, build the image while the existing stack runs, then use `docker compose up -d --no-build`. The C++ build can compete for CPU on a small VPS. Prefer building off-host on compatible hardware or outside evaluation windows. Recheck the sequence and AI status after restart.
- Use SQLite's backup API or stop both writers before taking a consistent copy. The scores volume includes account and session data. Never commit backups. Compose down retains the named volumes by default. Avoid the volume deletion flag.
- A single-machine rehearsal cannot protect against a host outage. For multiple hosts see [architecture](../ARCHITECTURE.md).

## Background wicket alerts

1. Use the production frontend build on a public HTTPS hostname. Compose uses the public SITE_ADDRESS hostname as the VAPID contact. For another setup set PUSH_CONTACT to a valid operator mailto address or HTTPS origin in the backend environment. With neither configured, only in-tab alerts are available. No paid push API is required.
2. Check that GET /api/matches/demo/push returns enabled true and a stable publicKey across requests. Both processes use one VAPID identity in the private SQLite volume. Protect backups as secrets. Deleting the identity invalidates subscriptions.
3. Sign in, tap the bell, choose **Enable background alerts** and allow notifications. Close the match tab. Keep the browser and OS able to receive push. On iOS use an installed Home Screen web app. A wicket should show the batter, bowler, team and score. Tap it to open or focus the match. Test opt-out from the bell after signing out.
4. A subscription lasts 30 minutes on that device. The simulator runs continuously. Fans can opt in again. The API accepts Google FCM, Mozilla and Apple web push endpoints. Other providers can use in-tab alerts. Provider delivery is best effort and may be delayed by OS settings. The provider TTL is 30 seconds.
