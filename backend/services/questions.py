"""Resolve a question to one supported statistic and an unambiguous subject.

Keep the whole question in scope. Dropping an unknown name before resolving
"sixes", for example, would turn a question about a player into a team total.
"""

import re
import unicodedata
from dataclasses import dataclass

from ..core.cricket import TEAMS


@dataclass(frozen=True)
class Query:
    stat: str
    team: int | None = None
    player: str | None = None


TEAM_NAMES = {"india": 0, "ind": 0, "indian": 0, "aus": 1, "australia": 1, "australian": 1}
PLAYERS = {name: i for i, team in enumerate(TEAMS) for name in team["players"]}
NAME_WORDS = {word for name in PLAYERS for word in name.casefold().split()}

# Only grammatical fillers can disappear. Preserve qualifiers such as "last",
# "most" and "this over" so a narrower request cannot become an innings total.
FILLERS = set(
    "what who which s the is are a does did have has had many much how please tell me show "
    "give of for on at by in to right now so far till this match game today ka ke ki ko "
    "ne hai hain kya kitna kitne kitni abhi tak batao live team".split()
)

PLAYER_STATS = {
    "batter": r"runs?(?: scored?| made| bana(?:ye|e)?)?|scored?(?: runs?)?|batting(?: stats| figures)?|stats|balls(?: faced)?|(?:sixes|fours|boundaries)(?: hit| maare| mare)?|hit (?:sixes|fours|boundaries)",
    "bowler": r"wickets?(?: taken| take| liye)?|(?:take|took) wickets?|bowling(?: figures| stats)?|economy(?: rate)?|figures",
}

MATCH_STATS = {
    "top": r"(?:current )?(?:top|highest|leading) (?:run )?(?:scorer|batsman|batter)|top scoring|highest individual score|(?:scored |made |score |batter scored )?most runs|scored most|sabse (?:zyada|jyada) runs?(?: kisne)?(?: banaye| banayein| banae)?(?: kisne)?",
    "best": r"(?:taken |took |got )?most wickets|top bowler|leading wicket taker|best bowler",
    "last": r"(?:happened |result )?(?:last|previous|latest) (?:ball|delivery)(?: result)?",
    "over": r"(?:runs? |runs? scored |score )?(?:current )?over(?: runs?| score)?",
    "target": r"(?:runs? )?(?:need|needed|required)(?: runs?)?(?: win)?|runs? win|(?:winning )?target|chase(?: update)?|required (?:run )?rate|rrr|jeetne liye runs? chahiye",
    "rate": r"(?:current )?(?:run rate|crr|runrate)",
    "boundaries": r"(?:total )?(?:hit )?(?:sixes|fours|boundaries|extras)(?: hit| scored| maare| mare)?",
    "strike": r"(?:currently )?(?:batting|strike|striker|crease)",
    "score": r"(?:current )?(?:innings )?(?:total )?(?:score|scorecard|total|runs?|wickets?|overs|balls|legal balls)(?: score| scored| lost| fallen| completed| bowled| hue| bane)?",
}


def parse(question: str) -> Query | None:
    text = unicodedata.normalize("NFKC", question).casefold()
    # Avoid silently stripping an unsupported name in another script or a number.
    if not re.fullmatch(r"[a-z\s'’.,?!-]+", text):
        return None
    words = re.findall("[a-z]+", text)
    if "from" in words and "over" not in words:
        return None
    if "over" in words and not ({"current", "this"} & set(words)):
        return None
    teams = {TEAM_NAMES[w] for w in words if w in TEAM_NAMES}
    if len(teams) > 1:
        return None
    team = next(iter(teams), None)
    names = [w for w in words if w in NAME_WORDS]
    player = None
    if names:
        candidates = [
            full
            for full, side in PLAYERS.items()
            if (team is None or team == side)
            and (
                full.casefold().split() == names
                or (len(names) == 1 and names[0] in full.casefold().split())
            )
        ]
        if len(candidates) != 1:
            return None
        player = candidates[0]
    remainder = " ".join(
        w
        for w in words
        if w != "from" and w not in FILLERS and w not in NAME_WORDS and w not in TEAM_NAMES
    )
    rules = PLAYER_STATS if player else MATCH_STATS
    for stat, pattern in rules.items():
        if re.fullmatch(pattern, remainder):
            if stat in ("score", "boundaries", "over", "rate") and "who" in words:
                return None
            return Query(stat, team, player)
    return None
