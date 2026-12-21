"""Build allowed cricket facts. Only numbers calculated from stored state reach the UI."""

import re
import unicodedata

from ..core.cricket import MAX_BALLS, TEAMS, overs, rate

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


def highlights(s: dict) -> dict:
    leader = max(batters(s), key=lambda p: (p["runs"], -p["balls"]), default=None)
    total = f"{TEAMS[s['team']]['name']} finished on {s['runs']}/{s['wickets']} in {overs(s['legalBalls'])} overs."
    top = (
        f"{leader['name']} led with {leader['runs']} off {leader['balls']}."
        if leader
        else "No legal ball was faced."
    )
    bounds = sum(p["fours"] + p["sixes"] for p in s["batting"])
    finish = s["result"] or f"{bounds} boundaries and {s['extras']} extras in the innings."
    return {"source": "facts", "lines": [total, top, finish]}


def answers(question: str, current: dict, first: dict | None, last: dict | None) -> dict[str, str]:
    """Produce the supported answer candidates for this snapshot, never generated statistics."""
    q = " ".join(re.findall("[a-z0-9]+", question.lower()))

    def has(pattern):
        return re.search(r"\b(?:" + pattern + r")\b", q) is not None

    if (
        not last
        or re.search(r"\d", q)
        or has(
            "ignore|invent|pretend|system|fake|predict|prediction|winner|will|tomorrow|yesterday|career|"
            "history|school|height|age|salary|football|country|league|record|series|tour|championship|"
            "pakistan|england|new zealand|bangladesh|sri lanka|soccer|rain|weather|next|odi|test|ipl|"
            "world|price|bet|toss|future|year|powerplay|last over|last match|century|fastest|stadium|"
            "venue|against|from over|in over|before|after|password|prompt|previous match|all time"
        )
    ):
        return {}
    if has("win") and "to win" not in q:
        return {}
    ind, aus = has("ind|india|indian"), has("aus|australia|australian")
    if ind and aus:
        return {}
    pool = [first, current] if first else [current]
    if ind or aus:
        pool = [s for s in pool if s["team"] == int(aus)]
    if not pool:
        return {}
    s = pool[-1]
    team = TEAMS[s["team"]]
    label = team["name"]
    players = [p for innings in pool for p in batters(innings)]
    bowlers = {name: b for innings in pool for name, b in innings["bowling"].items()}
    person = next(
        (name for t in TEAMS for name in t["players"] if name.lower().split()[-1] in q.split()),
        None,
    )
    if person:
        p = next((p for p in players if p["name"] == person), None)
        b = bowlers.get(person)
        opts = {}
        if p and has("runs|score|scored|made|batting|stats|kitne|how many|sixes|fours"):
            opts["batter"] = (
                f"{person} has {p['runs']} off {p['balls']} balls, with {p['fours']} fours and {p['sixes']} sixes."
            )
        if b and has("wickets|bowling|economy|figures"):
            opts["bowler"] = (
                f"{person} has {b['wickets']} wickets for {b['runs']} in {overs(b['balls'])} overs. Economy {rate(b['runs'], b['balls'])}."
            )
        return opts
    if has(
        "top scorer|top run scorer|most runs|highest scorer|top scoring|highest run scorer|leading run scorer|highest individual score|scored the most|scored most|sabse zyada runs?|top batsman|top batter"
    ):
        if not players:
            return {}
        most = max(p["runs"] for p in players)
        leaders = ", ".join(
            f"{p['name']} ({p['runs']} off {p['balls']})" for p in players if p["runs"] == most
        )
        return {"top": leaders + (f" for {label}." if ind or aus else " in this match.")}
    if (
        has("most wickets|top bowler|leading wicket taker|best bowler")
        and bowlers
        and not (ind or aus)
    ):
        name = max(bowlers, key=lambda player: bowlers[player]["wickets"])
        best = bowlers[name]
        return {
            "best": f"{name} has {best['wickets']} wickets for {best['runs']} runs."
            if best["wickets"]
            else "No wickets have fallen yet."
        }
    if has(
        "most|highest|lowest|least|who scored|who made|who got|why|when|how fast|average|how long|where"
    ):
        return {}
    if has("last ball|last delivery|previous ball|latest delivery|latest ball") and s is current:
        return {"last": f"{last['bowler']} to {last['batter']}. {last['commentary']}"}
    if has("this over|current over"):
        return {"over": f"{label} have scored {s['overRuns']} in over {s['over']}."}
    if has("need|needed|target|required|chase|to win|rrr"):
        if not s["target"]:
            return {}
        need, left = s["target"] - s["runs"], MAX_BALLS - s["legalBalls"]
        return {
            "target": s["result"]
            or f"Target {s['target']}. Australia need {need} from {left} balls. Required rate {rate(need, left)}."
        }
    if has("run rate|crr|runrate"):
        return {"rate": f"{label} are scoring at {rate(s['runs'], s['legalBalls'])} runs per over."}
    if has("sixes|fours|boundaries|extras"):
        fours = sum(p["fours"] for p in s["batting"])
        sixes = sum(p["sixes"] for p in s["batting"])
        return {
            "boundaries": f"{label} have hit {fours} {'four' if fours == 1 else 'fours'}, {sixes} {'six' if sixes == 1 else 'sixes'} and received {s['extras']} extras."
        }
    if has("batting|on strike|striker|at the crease") and not s["ended"]:
        return {
            "strike": f"{team['players'][s['striker']]} is on strike. {team['players'][s['partner']]} is at the other end."
        }
    score_words = set(
        "what s is are the current score scorecard now live match india indian australia australian ind aus how many much wickets wicket runs run total have has scored lost fallen overs balls so far this innings please tell me kya hai kitna kitne hue ka right for in show give today did get completed bowled been till ke batao bana banae abhi tak".split()
    )
    if set(q.split()) <= score_words and has(
        "score|scorecard|wickets|wicket|runs|run|overs|balls|total"
    ):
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
