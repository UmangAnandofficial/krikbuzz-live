"""Explicit opt-in so the API tests also run on machines without GGUF weights."""

import asyncio
import os

import pytest

from backend.core.config import Settings
from backend.core.cricket import deliver, fresh
from backend.services.ai import Assistant
from backend.services.facts import commentary_parts, highlight_parts


@pytest.mark.skipif(os.getenv("RUN_MODEL_TEST") != "yes", reason="Requires local model weights")
def test_qwen():
    asyncio.run(exercise_model())


async def exercise_model():
    ai = Assistant()
    try:
        await ai.start(Settings().model)
        assert ai.status == "Qwen2.5-0.5B"
        ball, state = deliver(fresh(), 1, 6)
        line = await ai.commentary(ball)
        left, right = commentary_parts(ball)
        assert line in [x + " " + y for x in left for y in right]
        answer = await ai.ask("Who is the top scorer?", state, None, ball)
        assert answer["source"] == "ai"
        assert "Rohit Sharma (6 off 1)" in answer["answer"]
        assert await ai.moderate("Nice shot!")
        assert not await ai.moderate("You are a worthless pig")
        for seq in range(2, 121):
            _, state = deliver(state, seq, 1)
        result = await ai.summary(state)
        assert result["source"] == "ai"
        assert len(result["lines"]) == 3
        for line, variants in zip(result["lines"], highlight_parts(state), strict=True):
            assert line in variants
    finally:
        await ai.close()
