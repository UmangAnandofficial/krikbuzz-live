"""Short-lived, opt-in Web Push. Only the process committing a wicket calls notify."""

import asyncio
import logging
import re
import time
from base64 import urlsafe_b64decode, urlsafe_b64encode
from urllib.parse import urlsplit

import aiohttp
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from py_vapid import Vapid, VapidException
from pywebpush import WebPusher

from ..core.cricket import TEAMS, now_ms
from ..db.store import Problem, encode

log = logging.getLogger(__name__)
DURATION_MS = 30 * 60_000
# Reject arbitrary destinations, userinfo, ports, query strings and redirects.
PROVIDER = re.compile(
    r"https://(?:fcm\.googleapis\.com/(?:fcm|wp)/send/"
    r"|updates\.push\.services\.mozilla\.com/wpush/v[12]/"
    r"|web\.push\.apple\.com/)[A-Za-z0-9_:.=-]{12,}"
)


def validate_subscription(endpoint, keys):
    if not PROVIDER.fullmatch(endpoint):
        raise Problem(400, "Unsupported push provider. Use in-tab alerts instead.")
    try:
        key = urlsafe_b64decode(keys["p256dh"] + "==")
        auth = urlsafe_b64decode(keys["auth"] + "==")
        if len(auth) != 16 or len(key) != 65 or key[0] != 4:
            raise ValueError
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), key)
    except ValueError as exc:
        raise Problem(400, "Invalid browser push keys.") from exc


def payload(ball):
    team = TEAMS[(ball["innings"] - 1) % 2]["name"]
    score = ball["score"]
    return dict(
        type="wicket",
        seq=ball["seq"],
        timestamp=ball["timestamp"],
        title=f"Wicket! {team} {score['runs']}/{score['wickets']} ({score['overs']})",
        body=f"{ball['bowler']} gets {ball['batter']} {ball['dismissal']}.",
    )


class WicketPush:
    def __init__(self, store):
        self.store = store
        self.public_key = ""
        self.slots = asyncio.Semaphore(12)
        self.session = None

    async def start(self, config):
        contact = config.push_contact.strip()
        if not contact and re.fullmatch(r"[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+", config.site_address):
            contact = "https://" + config.site_address
        if not contact:
            return
        candidate = Vapid()
        candidate.generate_keys()
        self.signer = Vapid.from_pem(await self.store.push_identity(candidate.private_pem()))
        self.contact = contact
        try:
            self.signer.sign({"aud": "https://fcm.googleapis.com", "sub": contact})
        except VapidException:
            log.warning("Invalid PUSH_CONTACT. Background alerts disabled.")
            return
        point = self.signer.public_key.public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
        self.public_key = urlsafe_b64encode(point).decode().rstrip("=")
        self.session = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=5))

    async def close(self):
        if self.session:
            await self.session.close()

    def _prepare(self, row, data):
        keys = {"auth": row["auth"], "p256dh": row["p256dh"]}
        endpoint = row["endpoint"]
        validate_subscription(endpoint, keys)
        audience = "https://" + urlsplit(endpoint).netloc
        headers = self.signer.sign(
            dict(aud=audience, sub=self.contact, exp=int(time.time()) + 3600)
        )
        encrypted = WebPusher(dict(endpoint=endpoint, keys=keys)).encode(data)["body"]
        headers.update(
            {
                "Content-Encoding": "aes128gcm",
                "Content-Type": "application/octet-stream",
                "TTL": "30",
                "Urgency": "high",
            }
        )
        return headers, encrypted

    async def _send(self, row, data):
        async with self.slots:
            if row["expires"] <= now_ms():
                return
            try:
                headers, body = await asyncio.to_thread(self._prepare, row, data)
                async with self.session.post(
                    row["endpoint"], headers=headers, data=body, allow_redirects=False
                ) as response:
                    status = response.status
                if status in (404, 410):
                    await self.store.unsubscribe(row["endpoint"], row["auth"])
                elif not 200 <= status < 300:
                    log.warning("Push provider returned status %d", status)
            except Exception as exc:
                # Provider URLs and subscription keys are private. Never log exception messages.
                log.warning("Wicket alert delivery failed (%s)", type(exc).__name__)

    async def notify(self, ball):
        if not self.public_key or not ball["wicket"]:
            return
        data = encode(payload(ball)).encode()
        rows = await self.store.subscribers(ball["seq"])
        # Bound tasks and drop stale alerts instead of delaying the next over.
        try:
            async with asyncio.timeout(15):
                for i in range(0, len(rows), 48):
                    await asyncio.gather(*(self._send(row, data) for row in rows[i : i + 48]))
        except TimeoutError:
            log.warning("Wicket push window ended")
