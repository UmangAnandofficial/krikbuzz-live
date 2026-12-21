from backend.core.cricket import deliver, fresh, next_over, points, rate


def test_wide_locks_over_but_does_not_advance_legal_count():
    s = fresh()
    assert next_over(s) == dict(innings=1, over=1)
    for seq, kind in enumerate(["Wd", 1, 2, "W", 4, "Nb", 0, 6], 1):
        b, s = deliver(s, seq, kind)
        assert next_over(s) == dict(innings=1, over=2)
        assert b["overEnd"] == (seq == 8)
    assert (s["runs"], s["wickets"], s["extras"], s["legalBalls"], s["striker"]) == (15, 1, 2, 6, 0)
    assert b["score"]["runRate"] == 15
    assert s["batting"][1]["out"]
    _, s = deliver(s, 9, "Wd")
    assert s["overRuns"] == 1 and next_over(s)["over"] == 3


def test_full_innings_chase_on_wide_and_distinct_new_game():
    s = fresh()
    for seq in range(1, 121):
        _, s = deliver(s, seq, 0)
    assert s["ended"] and next_over(s) == dict(innings=2, over=1)
    _, s = deliver(s, 121, "Wd")
    assert s["legalBalls"] == 0 and s["result"] == "Australia win by 10 wickets"
    _, s = deliver(s, 122, 4)
    assert s == deliver(fresh(3), 122, 4)[1]


def test_all_out_and_tie():
    s = fresh()
    for seq in range(1, 21):
        _, s = deliver(s, seq, "W")
    assert s["wickets"] == 10 and s["result"] == "Match tied"


def test_points_and_run_rate_match_react():
    assert [points("0-5", n) for n in [0, 5, 6, 10, 11, 36]] == [10, 10, 3, 3, 0, 0]
    assert [points("11+", n) for n in [4, 9, 20]] == [0, 3, 10]
    assert rate(19, 16) == "7.13"
