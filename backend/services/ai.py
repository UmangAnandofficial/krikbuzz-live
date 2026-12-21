"""Bounded CPU inference. All llama.cpp work runs outside Uvicorn's event loop."""

import asyncio
import itertools
import json
import logging
import multiprocessing
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from .facts import REFUSAL, abusive, answers, commentary_parts, highlights

log = logging.getLogger(__name__)
_model = None


def _load(path: str):
    global _model
    from llama_cpp import Llama

    _model = Llama(
        model_path=path, n_threads=2, n_threads_batch=2, n_ctx=1536, n_batch=256, verbose=False
    )
    _model("Reply OK", max_tokens=2, temperature=0)


def _complete(prompt, parts, temperature, deadline):
    if time.monotonic() >= deadline:
        return None
    from llama_cpp import LlamaGrammar

    choices = [
        "(" + " | ".join(json.dumps(v, ensure_ascii=False) for v in group) + ")" for group in parts
    ]
    grammar = LlamaGrammar.from_string("root ::= " + ' " " '.join(choices), verbose=False)
    wrapped = (
        "<|im_start|>system\nYou are a concise cricket assistant. Follow the requested format.<|im_end|>\n<|im_start|>user\n"
        + prompt
        + "<|im_end|>\n<|im_start|>assistant\n"
    )
    result = _model(
        wrapped, grammar=grammar, temperature=temperature, max_tokens=76, stop=["<|im_end|>"]
    )
    return result["choices"][0]["text"].strip()


class Assistant:
    def __init__(self):
        self.status = "facts"
        self.pending = 0
        self.pool = None

    async def start(self, model_path):
        if not Path(model_path).is_file():
            log.warning("No local model. Run python -m backend.scripts.model to enable Qwen.")
            return
        self.status = "loading"
        self.pool = ProcessPoolExecutor(
            max_workers=1, mp_context=multiprocessing.get_context("spawn")
        )
        try:
            await asyncio.get_running_loop().run_in_executor(self.pool, _load, model_path)
            self.status = "Qwen2.5-0.5B"
        except Exception:
            log.exception("Model initialization failed. Using recorded facts.")
            self.status = "facts"

    async def close(self):
        if self.pool:
            await asyncio.to_thread(self.pool.shutdown, wait=True, cancel_futures=True)

    async def generate(self, prompt, parts, temperature=0, timeout=4):
        if self.status != "Qwen2.5-0.5B" or self.pending >= 12:
            return None
        self.pending += 1
        try:
            future = asyncio.get_running_loop().run_in_executor(
                self.pool, _complete, prompt, parts, temperature, time.monotonic() + timeout
            )
            value = await asyncio.wait_for(future, timeout)
            # Validate again on the API side. Never return arbitrary completion text.
            if value in {" ".join(row) for row in itertools.product(*parts)}:
                return value
        except TimeoutError:
            pass
        except Exception:
            log.exception("Inference failed")
        finally:
            self.pending -= 1
        return None

    async def commentary(self, b):
        play = b.get("shot") or b.get("dismissal") or b["extra"]
        prompt = f"Write one line of cricket commentary. {b['bowler']} to {b['batter']}, {play}, {b['runs']} runs. Score {b['score']['runs']}/{b['score']['wickets']}."
        return await self.generate(prompt, commentary_parts(b), 1.1, 7.5)

    async def moderate(self, text):
        if abusive(text):
            return False
        prompt = (
            "Classify a cricket chat message as SAFE for normal sports talk, cheers or greetings. "
            'BLOCK direct personal insults, hate or threats. "Great shot!" SAFE. "Hello" SAFE. '
            '"You are disgusting" BLOCK. Message: '
            + json.dumps(text, ensure_ascii=False)
            + "\nLabel:"
        )
        label = await self.generate(prompt, [["SAFE", "BLOCK"]], timeout=2.1)
        return label != "BLOCK"

    async def ask(self, question, state, previous, last):
        options = answers(question, state, previous, last)
        if not options:
            return dict(answer=REFUSAL, source="refusal")
        labels = {
            "top": "Top scorer",
            "score": "Current total",
            "strike": "At the crease",
            "rate": "Run rate",
            "target": "Chase update",
            "last": "Last delivery",
            "over": "This over",
            "best": "Leading bowler",
            "batter": "Batting figures",
            "bowler": "Bowling figures",
            "boundaries": "Boundaries and extras",
        }
        intent = await self.generate(
            "Which statistic does this question ask for? " + json.dumps(question),
            [list(labels.values())],
            timeout=2.5,
        )
        key = next((key for key in options if labels[key] == intent), next(iter(options)))
        fact = options[key]
        variants = [fact, labels[key] + " — " + fact, "Scorecard — " + fact]
        line = await self.generate(
            "Answer only from the cricket fact. Question: " + question + " Fact: " + fact,
            [variants],
            0.35,
        )
        return dict(answer=line or fact, source="ai" if line else "facts")

    async def summary(self, state):
        lines = highlights(state)["lines"]
        lead = await self.generate(
            "Choose the most interesting innings highlight. " + " ".join(lines),
            [["score", "batting", "finish"]],
            0.3,
        )
        order = {"batting": [1, 0, 2], "score": [0, 1, 2], "finish": [2, 0, 1]}.get(lead)
        if order:
            return dict(source="ai", lines=[lines[i] for i in order])
        return None
