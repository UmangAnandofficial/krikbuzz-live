"""Authoritative T20 scoring. Keys match the wire and stored snapshot format."""

import json
import random
import time
from copy import deepcopy
from decimal import ROUND_HALF_UP, Decimal

from .config import ROOT

TEAMS = json.loads((ROOT / "shared/teams.json").read_text(encoding="utf-8"))
BUCKETS = ("0-5", "6-10", "11+")
BOWLING_ORDER = (8, 10, 7, 8, 10, 6, 9, 3, 9, 6, 7, 3, 9, 6, 9, 7, 8, 10, 7, 8)
MAX_OVERS = len(BOWLING_ORDER)
MAX_BALLS = MAX_OVERS * 6
DOT_SHOTS = (
    "defended back to the bowler",
    "cut straight to point",
    "blocked into the off side",
    "driven straight to cover",
)
SIX_SHOTS = (
    "lofted over long-on",
    "pulled over deep square leg",
    "swept over midwicket",
    "launched straight down the ground",
)
SHOTS = (
    "clipped through midwicket",
    "steered past point",
    "driven through cover",
    "worked towards fine leg",
    "punched down the ground",
)
DISMISSALS = ("bowled", "caught at mid-off", "lbw", "caught behind", "caught at deep midwicket")


def now_ms() -> int:
    return time.time_ns() // 1_000_000


def overs(balls: int) -> str:
    return f"{balls // 6}.{balls % 6}"


def rate(runs: int, balls: int) -> str:
    # Match JavaScript Number.toFixed(2), including exact halves like 7.125.
    if not balls:
        return "0.00"
    return str(
        Decimal.from_float(runs * 6 / balls).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    )


def points(pick: str, runs: int) -> int:
    index = 0 if runs <= 5 else 1 if runs <= 10 else 2
    return (10, 3, 0)[abs(BUCKETS.index(pick) - index)]


def next_over(state: dict) -> dict:
    # Even an opening wide puts the over in progress.
    started = bool(state["recent"])
    if state["ended"] or (started and state["over"] == MAX_OVERS):
        return {"innings": state["innings"] + 1, "over": 1}
    return {"innings": state["innings"], "over": state["over"] + int(started)}


def batter(i: int) -> dict:
    return dict(id=i, runs=0, balls=0, fours=0, sixes=0, out=False)


def fresh(innings: int = 1, target: int | None = None) -> dict:
    return dict(
        innings=innings,
        team=(innings - 1) % 2,
        target=target,
        runs=0,
        wickets=0,
        legalBalls=0,
        extras=0,
        striker=0,
        partner=1,
        batting=[batter(0), batter(1)],
        bowling={},
        over=1,
        recent=[],
        overRuns=0,
        ended=False,
        result="",
    )


def random_kind() -> int | str:
    return random.choices(
        ["Wd", "Nb", "W", 0, 1, 2, 3, 4, 6], weights=[25, 9, 50, 281, 355, 107, 8, 115, 50]
    )[0]


def _swap(s: dict) -> None:
    s["striker"], s["partner"] = s["partner"], s["striker"]


def _apply_legal(s: dict, runs: int, wicket: bool, bowler: dict) -> None:
    bat = s["batting"][s["striker"]]
    s["legalBalls"] += 1
    bowler["balls"] += 1
    bat["balls"] += 1
    bat["runs"] += runs
    if runs in (4, 6):
        bat["fours" if runs == 4 else "sixes"] += 1
    if wicket:
        bat["out"] = True
        bowler["wickets"] += 1
        s["wickets"] += 1
        if s["wickets"] < 10 and s["legalBalls"] < MAX_BALLS:
            s["striker"] = len(s["batting"])
            s["batting"].append(batter(s["striker"]))
    elif runs % 2:
        _swap(s)
    if s["legalBalls"] % 6 == 0:
        _swap(s)


def match_result(s: dict) -> str:
    diff = s["target"] - 1 - s["runs"]
    if not diff:
        return "Match tied"
    if diff > 0:
        return f"India win by {diff} run{'s' if diff != 1 else ''}"
    left = 10 - s["wickets"]
    return f"Australia win by {left} wicket{'s' if left != 1 else ''}"


def deliver(previous: dict, seq: int, kind: str | int) -> tuple[dict, dict]:
    if previous["ended"]:
        target = previous["runs"] + 1 if previous["team"] == 0 else None
        s = fresh(previous["innings"] + 1, target)
    else:
        s = deepcopy(previous)
    over = s["legalBalls"] // 6 + 1
    if over != s["over"]:
        s.update(over=over, recent=[], overRuns=0)
    extra = kind if kind in ("Wd", "Nb") else None
    wicket = kind == "W"
    runs = 1 if extra else 0 if wicket else int(kind)
    bowler = TEAMS[1 - s["team"]]["players"][BOWLING_ORDER[over - 1]]
    ball = dict(
        type="ball",
        matchId="demo",
        seq=seq,
        timestamp=now_ms(),
        innings=s["innings"],
        over=over,
        ball=s["legalBalls"] % 6 + 1,
        batter=TEAMS[s["team"]]["players"][s["striker"]],
        bowler=bowler,
        runs=runs,
        extra=extra,
        legal=not extra,
        wicket=wicket,
    )
    if wicket:
        ball["dismissal"] = random.choice(DISMISSALS)
    elif not extra:
        ball["shot"] = random.choice(DOT_SHOTS if not runs else SIX_SHOTS if runs == 6 else SHOTS)
    bowl = s["bowling"].setdefault(bowler, dict(runs=0, wickets=0, balls=0))
    s["recent"].append(str(kind))
    s["runs"] += runs
    s["overRuns"] += runs
    bowl["runs"] += runs
    if extra:
        s["extras"] += runs
    else:
        _apply_legal(s, runs, wicket, bowl)
    s["ended"] = (
        s["wickets"] == 10
        or s["legalBalls"] == MAX_BALLS
        or (s["target"] is not None and s["runs"] >= s["target"])
    )
    if s["ended"] and s["target"]:
        s["result"] = match_result(s)
    score = {k: s[k] for k in ("runs", "wickets", "legalBalls", "overRuns", "target")}
    score.update(overs=overs(s["legalBalls"]), runRate=float(rate(s["runs"], s["legalBalls"])))
    ball.update(
        score=score,
        inningsEnd=s["ended"],
        overEnd=s["ended"] or (not extra and s["legalBalls"] % 6 == 0),
    )
    return ball, s
