"""Use real subscription keys and a local provider double. No external device receives a test."""

import asyncio
import json
import secrets
import sqlite3
from base64 import urlsafe_b64encode
from contextlib import asynccontextmanager
from dataclasses import replace
from threading import Event
from types import SimpleNamespace

import aiohttp
import http_ece
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from fastapi.testclient import TestClient

from ..main import create_app
from ..services.push import PROVIDER, payload
from .test_contract import BASE, register, tick

URL = BASE + "/push"
ENDPOINT = "https://fcm.googleapis.com/fcm/send/krikbuzz-test-device"


def encoded(value):
    return urlsafe_b64encode(value).decode().rstrip("=")


@pytest.fixture
def device():
    private = ec.generate_private_key(ec.SECP256R1())
    public = private.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    secret = secrets.token_bytes(16)
    data = dict(endpoint=ENDPOINT, keys=dict(p256dh=encoded(public), auth=encoded(secret)))
    return data, private, secret


@pytest.fixture
def enabled(config):
    return replace(config, push_contact="", site_address="match.example.org")


def test_push_config_and_access(enabled, device):
    data = device[0]
    with TestClient(create_app(replace(enabled, site_address=""))) as client:
        assert client.get(URL).json()["publicKey"] == ""
        assert (
            client.post(URL + "/subscribe", json=data, headers=register(client)).status_code == 503
        )
    with TestClient(create_app(enabled)) as client:
        config = client.get(URL).json()
        assert config["enabled"] and len(config["publicKey"]) == 87
        assert client.post(URL + "/subscribe", json=data).status_code == 401
        assert client.get(URL.replace("demo", "other")).status_code == 404
        with TestClient(create_app(enabled)) as second:
            assert second.get(URL).json() == config
    with TestClient(create_app(enabled)) as after:
        assert after.get(URL).json() == config


def test_provider_allowlist_and_registration_bounds(enabled, device):
    data = device[0]
    with TestClient(create_app(enabled)) as c:
        headers = register(c)

        def save(**changes):
            return c.post(URL + "/subscribe", json={**data, **changes}, headers=headers).status_code

        for url in [
            "http://localhost/private",
            ENDPOINT.replace("com/", "com.example.org/"),
            ENDPOINT + "?url=x",
            ENDPOINT.replace("com/", "com@localhost/"),
        ]:
            assert save(endpoint=url) == 400
        assert save(keys={**data["keys"], "p256dh": "A" * 87}) == 400
        assert save() == 200
        assert save() == 200
        assert save(keys={**data["keys"], "auth": encoded(secrets.token_bytes(16))}) == 409
        assert save() == 429
        for provider in [
            "https://web.push.apple.com/abcdeFGHIjkl",
            "https://updates.push.services.mozilla.com/wpush/v2/long-browser-id",
        ]:
            assert PROVIDER.fullmatch(provider)


def test_live_only_nonblocking_encrypted_push_and_opt_out(enabled, device, monkeypatch):
    data, private, secret = device
    started, release = Event(), Event()
    captured = []

    @asynccontextmanager
    async def provider(self, url, *, headers, data, allow_redirects):
        captured.append((url, headers, data, allow_redirects))
        started.set()
        while not release.is_set():
            await asyncio.sleep(0.01)
        yield SimpleNamespace(status=201)

    monkeypatch.setattr(aiohttp.ClientSession, "post", provider)
    with TestClient(create_app(enabled)) as client:
        tick(client, "W")
        h = register(client)
        assert client.post(URL + "/subscribe", json=data, headers=h).status_code == 200
        assert client.post(URL + "/subscribe", json=data, headers=h).status_code == 200
    with TestClient(create_app(enabled)) as client:
        with client.websocket_connect("/ws?matchId=demo&since=0") as ws:
            assert ws.receive_json()["seq"] == 1
            tick(client, "Wd")
            ball = tick(client, "W")
            assert started.wait(3)
            try:
                tick(client, 4)
                assert [ws.receive_json()["seq"] for _ in range(3)] == [2, 3, 4]
            finally:
                release.set()
        assert len(captured) == 1
        url, headers, body, redirects = captured[0]
        assert url == ENDPOINT and redirects is False
        assert headers["TTL"] == "30" and headers["Content-Encoding"] == "aes128gcm"
        assert headers["Authorization"].endswith("k=" + client.get(URL).json()["publicKey"])
        decoded = json.loads(http_ece.decrypt(body, private_key=private, auth_secret=secret))
        assert decoded == payload(ball)
        assert decoded["title"] == "Wicket! India 1/2 (0.2)"
        assert ball["batter"] in decoded["body"]
        client.post("/api/auth/logout", headers=h)
        bogus = dict(data, keys=dict(data["keys"], auth=encoded(secrets.token_bytes(16))))
        assert client.post(URL + "/unsubscribe", json=bogus).status_code == 200
        assert len(client.portal.call(client.app.state.store.subscribers, 5)) == 1
        assert client.post(URL + "/unsubscribe", json=data).status_code == 200
        assert client.portal.call(client.app.state.store.subscribers, 5) == []


@pytest.mark.parametrize("status, count", [(410, 0), (404, 0), (503, 1), (307, 1)])
def test_cleanup_on_expiry_or_gone(enabled, device, monkeypatch, status, count):
    @asynccontextmanager
    async def provider(*args, **kwargs):
        yield SimpleNamespace(status=status)

    monkeypatch.setattr(aiohttp.ClientSession, "post", provider)
    with TestClient(create_app(enabled)) as c:
        h = register(c)
        previous = tick(c, "W")
        assert c.post(URL + "/subscribe", json=device[0], headers=h).status_code == 200
        state = c.app.state
        assert c.portal.call(state.store.subscribers, previous["seq"]) == []
        wicket, _ = c.portal.call(state.store.append, "W")
        c.portal.call(state.push.notify, wicket)
        assert len(c.portal.call(state.store.subscribers, 3)) == count
        with sqlite3.connect(enabled.database) as db:
            db.execute("UPDATE wicket_alerts SET expires=0")
        assert c.portal.call(state.store.subscribers, 3) == []
