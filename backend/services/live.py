"""Commit a delivery before fan-out. Long-running jobs never hold a score transaction."""

import asyncio
import logging
import sqlite3

from ..core.cricket import random_kind
from ..db.store import DEMO_CHAT
from .facts import highlights

log = logging.getLogger(__name__)


class LiveMatch:
    def __init__(self, settings, store, hub, ai, push):
        self.settings = settings
        self.store = store
        self.hub = hub
        self.ai = ai
        self.push = push
        self.tasks = set()
        self.tick_lock = asyncio.Lock()

    def spawn(self, coro):
        task = asyncio.create_task(coro)
        self.tasks.add(task)
        task.add_done_callback(self._finished)

    def _finished(self, task):
        self.tasks.discard(task)
        if not task.cancelled() and task.exception():
            log.error("Background job failed", exc_info=task.exception())

    def start(self):
        if self.settings.ai:
            self.spawn(self.ai.start(self.settings.model))
        if self.settings.simulate:
            self.spawn(self._simulate())
            if self.settings.ai:
                self.spawn(self._recover())

    async def close(self):
        outstanding = list(self.tasks)
        for task in outstanding:
            task.cancel()
        await asyncio.gather(*outstanding, return_exceptions=True)

    async def _simulate(self):
        while True:
            try:
                await self.tick(delay=self.settings.interval_ms)
            except sqlite3.OperationalError:
                log.exception("Delivery write failed. Retrying.")
            await asyncio.sleep(0.1)

    async def _recover(self):
        next_summary_check = 0
        clock = asyncio.get_running_loop().time
        while True:
            await asyncio.sleep(0.8)
            if self.ai.status == "Qwen2.5-0.5B" and not self.ai.pending:
                # Recover the latest summary if the model was warming up or the job timed out.
                if clock() >= next_summary_check:
                    next_summary_check = clock() + 15
                    state = await self.store.pending_summary()
                    if state:
                        await self._summarize(state)
                pending = await self.store.pending()
                if pending:
                    await self._describe(pending)

    async def _describe(self, b):
        line = await self.ai.commentary(b)
        if line:
            await self.store.enrich(b, line)
            await self.hub.emit(dict(type="commentary", seq=b["seq"], commentary=line, source="ai"))

    async def _summarize(self, s):
        result = await self.ai.summary(s)
        if result:
            await self.store.save_summary(s["innings"], result)
            await self.hub.emit(dict(type="summary", innings=s["innings"], summary=result))

    async def leaderboard(self):
        await self.hub.emit(dict(type="leaderboard", leaderboard=await self.store.board()))

    async def tick(self, kind=None, delay=0):
        async with self.tick_lock:
            result = await self.store.append(random_kind() if kind is None else kind, delay)
            if not result:
                return None
            b, s = result
            await self.hub.emit(b)
            self.spawn(self._describe(b))
            if b["wicket"] and self.push.public_key:
                self.spawn(self.push.notify(b))
            if b["overEnd"]:
                await self.leaderboard()
            if b["inningsEnd"]:
                await self.hub.emit(
                    dict(type="summary", innings=b["innings"], summary=highlights(s))
                )
                self.spawn(self._summarize(s))
            if self.settings.seed and b["seq"] % 9 == 0:
                row = DEMO_CHAT[(b["seq"] // 9) % len(DEMO_CHAT)]
                await self.hub.emit(await self.store.chat(None, *row))
            return b
