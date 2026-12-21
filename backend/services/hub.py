"""Match-local WebSocket fan-out with durable catch-up and optional Redis relay."""

import asyncio
import json
import logging
from dataclasses import dataclass, field
from uuid import uuid4

from anyio import CancelScope
from fastapi import WebSocket, WebSocketDisconnect
from redis.asyncio import Redis
from redis.exceptions import RedisError

from ..db.store import Store, encode

log = logging.getLogger(__name__)


@dataclass(eq=False)
class Peer:
    socket: WebSocket
    cursor: int
    inbox: asyncio.Queue = field(default_factory=lambda: asyncio.Queue(maxsize=512))
    overloaded: asyncio.Event = field(default_factory=asyncio.Event)


class Hub:
    def __init__(self, store: Store, channel: str):
        self.store = store
        self.channel = channel
        self.instance = uuid4().hex
        self.peers = set()
        self.redis = None
        self.tasks = []

    async def start(self, url):
        if url:
            self.redis = Redis.from_url(url, decode_responses=True, socket_connect_timeout=2)
            self.subscription = self.redis.pubsub(ignore_subscribe_messages=True)
            await self.subscription.subscribe(self.channel)
            self.tasks = [asyncio.create_task(self._listen()), asyncio.create_task(self._repair())]

    async def close(self):
        for task in self.tasks:
            task.cancel()
        await asyncio.gather(*self.tasks, return_exceptions=True)
        if self.redis:
            await self.subscription.aclose()
            await self.redis.aclose()

    def _dispatch(self, event):
        raw = encode(event)
        seq = event.get("seq") if event["type"] == "ball" else None
        for peer in self.peers:
            if seq is not None and seq <= peer.cursor:
                continue
            try:
                peer.inbox.put_nowait((seq, raw))
            except asyncio.QueueFull:
                # A stalled phone must not stall other fans or grow memory indefinitely.
                peer.overloaded.set()

    async def emit(self, event):
        self._dispatch(event)
        if self.redis:
            try:
                await asyncio.wait_for(
                    self.redis.publish(self.channel, encode([self.instance, event])), 0.25
                )
            except (RedisError, TimeoutError):
                log.warning("Relay unavailable, ball log repair remains active")

    async def _listen(self):
        while True:
            try:
                message = await self.subscription.get_message(timeout=1)
                if message and message["type"] == "message":
                    origin, event = json.loads(message["data"])
                    if origin != self.instance:
                        self._dispatch(event)
            except (RedisError, ValueError, KeyError, TypeError):
                log.warning("Retrying Redis subscription")
                await asyncio.sleep(0.3)

    async def _repair(self):
        # Redis is advisory. Even a lost final publish is recoverable without a later ball.
        while True:
            await asyncio.sleep(0.4)
            if self.peers:
                tip = await self.store.tip()
                for peer in self.peers:
                    if peer.cursor < tip and peer.inbox.empty():
                        peer.inbox.put_nowait((tip, None))

    async def _replay(self, peer, through):
        while peer.cursor < through:
            batch = await self.store.history(peer.cursor, 128, through)
            if not batch:
                raise RuntimeError("Non-contiguous delivery log")
            for ball in batch:
                if ball["seq"] != peer.cursor + 1:
                    raise RuntimeError("Missing delivery")
                await peer.socket.send_text(encode(ball))
                peer.cursor = ball["seq"]

    async def _send(self, peer, tip):
        # Queue was registered before reading the watermark. Replay up to the
        # watermark, ignore overlap, then drain the single ordered live writer.
        await self._replay(peer, tip)
        while True:
            seq, raw = await peer.inbox.get()
            if seq is None:
                await peer.socket.send_text(raw)
                continue
            if seq <= peer.cursor:
                continue
            if raw is None or seq > peer.cursor + 1:
                await self._replay(peer, seq)
            else:
                await peer.socket.send_text(raw)
                peer.cursor = seq

    async def _read(self, socket):
        while (await socket.receive())["type"] != "websocket.disconnect":
            pass

    async def serve(self, socket: WebSocket, since: int):
        peer = Peer(socket, since)
        self.peers.add(peer)
        tasks = []
        try:
            tip = await self.store.tip()
            if since > tip:
                await socket.close(code=1008)
                return
            await socket.accept()
            tasks = [
                asyncio.create_task(coro)
                for coro in (self._send(peer, tip), self._read(socket), peer.overloaded.wait())
            ]
            done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in done:
                task.result()
            if peer.overloaded.is_set():
                await socket.close(code=1013, reason="Resume from last sequence")
        except (WebSocketDisconnect, OSError):
            pass
        finally:
            self.peers.discard(peer)
            for task in tasks:
                task.cancel()
            with CancelScope(shield=True):
                await asyncio.gather(*tasks, return_exceptions=True)
