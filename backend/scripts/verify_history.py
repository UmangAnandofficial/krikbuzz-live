"""Read-only replay of a saved database before switching runtimes."""

import argparse
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from backend.core.cricket import deliver, fresh


def verify(path):
    with closing(sqlite3.connect(Path(path).resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.execute("BEGIN")
        tip, snapshot = db.execute("SELECT seq,state FROM matches WHERE id='demo'").fetchone()
        state = fresh()
        cursor = 0
        for seq, raw in db.execute("SELECT seq,event FROM balls WHERE matchId='demo' ORDER BY seq"):
            if seq != cursor + 1:
                raise ValueError(f"missing delivery after {cursor}")
            b = json.loads(raw)
            kind = b["extra"] or ("W" if b["wicket"] else b["runs"])
            actual, state = deliver(state, seq, kind)
            for field in (
                "seq",
                "innings",
                "over",
                "ball",
                "batter",
                "bowler",
                "score",
                "overEnd",
                "inningsEnd",
            ):
                if actual[field] != b[field]:
                    raise ValueError(f"delivery {seq} differs on {field}")
            cursor = seq
        if cursor != tip or state != json.loads(snapshot):
            raise ValueError("Final scorecard differs from the saved snapshot")
        return cursor


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path")
    print(f"Verified {verify(parser.parse_args().path)} deliveries and the complete scorecard")
