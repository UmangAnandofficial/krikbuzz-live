"""Build allowed cricket facts. Only numbers calculated from stored state reach the UI."""

import re
import unicodedata

from ..core.cricket import MAX_BALLS, TEAMS, overs, rate
from .questions import parse

REFUSAL = "I can only answer from this match’s recorded deliveries. Try asking about the top scorer, wickets or run rate."


def commentary_parts(b: dict) -> list[list[str]]:
    last = b["batter"].split()[-1]
    if b["wicket"]:
        return [
            ["OUT!", "Gone!", "Wicket!"],
            [f"{last} is {b['dismissal']}.", f"{b['bowler']} gets {last}, {b['dismissal']}."],
        ]
    if b["extra"]:
        return [
            ["Wide." if b["extra"] == "Wd" else "No-ball."],
            [
                "An extra for the batting side.",
                "One added, and the ball has to be bowled again.",
                "One extra. Another delivery to come.",
            ],
        ]
    verb, where = b["shot"].split(" ", 1)
    ends = {
        0: ["no run.", f"a dot for {b['bowler']}.", "no addition to the score."],
        1: [f"a single for {last}.", "just the one.", "the batters cross for one."],
        2: ["they come back for two.", f"two more for {last}.", "a couple of runs."],
        3: ["they run three.", f"three for {last}."],
        4: [
            "it races away for four!",
            f"four more for {last}!",
            "all the way to the rope for four.",
        ],
        6: ["that clears the rope for six!", f"six more for {last}!", "into the stands for six!"],
    }
    return [[b["shot"].capitalize() + ",", f"{last} has {verb} it {where},"], ends[b["runs"]]]


def fallback(b: dict) -> str:
    return " ".join(
        chunk[(b["seq"] + i) % len(chunk)] for i, chunk in enumerate(commentary_parts(b))
    )


def batters(s: dict) -> list[dict]:
    return [dict(p, name=TEAMS[s["team"]]["players"][p["id"]]) for p in s["batting"] if p["balls"]]


def count(value: int, unit: str) -> str:
    suffix = "" if value == 1 else "es" if unit == "six" else "s"
    return f"{value} {unit}{suffix}"


def highlights(s: dict) -> dict:
    leader = max(batters(s), key=lambda p: (p["runs"], -p["balls"]), default=None)
    total = f"{TEAMS[s['team']]['name']} finished on {s['runs']}/{s['wickets']} in {overs(s['legalBalls'])} overs."
    top = (
        f"{leader['name']} led with {leader['runs']} off {leader['balls']}."
        if leader
        else "No legal ball was faced."
    )
    bounds = sum(p["fours"] + p["sixes"] for p in s["batting"])
    finish = (
        s["result"]
        or f"{bounds} {'boundary' if bounds == 1 else 'boundaries'} and {count(s['extras'], 'extra')} in the innings."
    )
    return {"source": "facts", "lines": [total, top, finish]}


def answers(question: str, current: dict, first: dict | None, last: dict | None) -> dict[str, str]:
    """Produce the supported answer candidates for this snapshot, never generated statistics."""
    query = parse(question)
    if not query or not last:
        return {}
    key = query.stat
    innings = [first, current] if first else [current]
    pool = [s for s in innings if query.team is None or query.team == s["team"]]
    players = [p for s in pool for p in batters(s)]
    # Bowling figures are stored in the opponent's batting innings.
    bowlers = {
        name: b
        for s in innings
        if query.team is None or query.team != s["team"]
        for name, b in s["bowling"].items()
    }
    if key == "bowler":
        b = bowlers.get(query.player)
        if not b:
            return {}
        return {
            key: f"{query.player} has {count(b['wickets'], 'wicket')} for {b['runs']} in {overs(b['balls'])} overs. Economy {rate(b['runs'], b['balls'])}."
        }
    if key == "best" and bowlers:
        wickets = max(b["wickets"] for b in bowlers.values())
        if not wickets:
            return {key: "No bowler in this selection has taken a wicket yet."}
        return {
            key: ", ".join(
                f"{name} ({wickets} for {b['runs']})"
                for name, b in bowlers.items()
                if b["wickets"] == wickets
            )
            + "."
        }
    if not pool:
        return {}
    s = pool[-1]
    team = TEAMS[s["team"]]
    label = team["name"]
    if key == "batter":
        p = next((p for p in players if p["name"] == query.player), None)
        if not p:
            return {}
        return {
            key: f"{query.player} has {p['runs']} off {count(p['balls'], 'ball')}, with {count(p['fours'], 'four')} and {count(p['sixes'], 'six')}."
        }
    if key == "top":
        if not players:
            return {}
        most = max(p["runs"] for p in players)
        leaders = ", ".join(
            f"{p['name']} ({p['runs']} off {p['balls']})" for p in players if p["runs"] == most
        )
        return {
            "top": leaders + (f" for {label}." if query.team is not None else " in this match.")
        }
    if key == "last" and s is current:
        return {"last": f"{last['bowler']} to {last['batter']}. {last['commentary']}"}
    if key == "over" and s is current:
        return {"over": f"{label} have scored {s['overRuns']} in over {s['over']}."}
    if key == "target":
        if not s["target"]:
            return {}
        need, left = s["target"] - s["runs"], MAX_BALLS - s["legalBalls"]
        return {
            "target": s["result"]
            or f"Target {s['target']}. Australia need {need} from {left} balls. Required rate {rate(need, left)}."
        }
    if key == "rate":
        return {"rate": f"{label} are scoring at {rate(s['runs'], s['legalBalls'])} runs per over."}
    if key == "boundaries":
        fours = sum(p["fours"] for p in s["batting"])
        sixes = sum(p["sixes"] for p in s["batting"])
        return {
            "boundaries": f"{label} have hit {count(fours, 'four')}, {count(sixes, 'six')} and received {count(s['extras'], 'extra')}."
        }
    if key == "strike" and not s["ended"]:
        return {
            "strike": f"{team['players'][s['striker']]} is on strike. {team['players'][s['partner']]} is at the other end."
        }
    if key == "score":
        return {
            "score": f"{label} are {s['runs']}/{s['wickets']} after {overs(s['legalBalls'])} overs ({s['legalBalls']} legal balls)."
        }
    return {}


def abusive(text: str) -> bool:
    norm = (
        unicodedata.normalize("NFKC", text).lower().translate(str.maketrans("0134@$!", "oieaasi"))
    )
    compact = re.sub(r"(.)\1{2,}", r"\1\1", re.sub("[^a-z]", "", norm))
    return bool(
        re.search(
            "worthlesspig|disgustinganimals|gotohell|fuck|fukyou|bitch|asshol|arsehol|idiot|stupid|bastard|moron|"
            "dumbass|kill(yourself|you|him)|hateyou|loser|motherf|chuti|madarch|bhench|behench|bsdk|harami|gandu|"
            "nigg[ae]|retard|dickhead|pieceofshit|shithead|cunt",
            compact,
        )
        or re.search(
            r"\b(shit|trash|abuse|kys|mc|bc|f\*+k|f\*+ck)\b|चूतिया|मादरचोद|भोसड़ी|बहनचोद", text, re.I
        )
    )
