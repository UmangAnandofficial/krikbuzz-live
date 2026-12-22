"""Ask must resolve both the statistic and its owner, including across innings."""

import pytest

from backend.core.cricket import deliver, fresh
from backend.services.facts import REFUSAL, answers


@pytest.fixture(scope="module")
def scorecard():
    state = fresh()
    for seq, kind in enumerate([6, 4, "W", 1, 2, "Wd"], 1):
        last, state = deliver(state, seq, kind)
    last["commentary"] = "Wide. An extra for the batting side."
    return state, None, last


@pytest.mark.parametrize(
    "question,contains",
    [
        ("Who is the top scorer?", "Rohit Sharma (10 off 3)"),
        ("Highest individual score?", "Rohit Sharma"),
        ("Who scored the most runs in this match?", "Rohit Sharma"),
        ("India ka top scorer?", "for India"),
        ("Sabse zyada runs kisne banaye?", "Rohit Sharma"),
        ("What’s the run rate?", "16.80"),
        ("What is India's current run rate?", "16.80"),
        ("Score?", "14/1"),
        ("India ka score kya hai?", "14/1"),
        ("How many runs did India score?", "14/1"),
        ("How many wickets have fallen?", "14/1"),
        ("How many legal balls?", "5 legal balls"),
        ("How many sixes?", "1 six "),
        ("How many fours has India hit?", "1 four,"),
        ("How many extras?", "1 extra."),
        ("How many sixes has Rohit hit?", "Rohit Sharma has 10 off 3"),
        ("How many runs has Kohli scored?", "Virat Kohli has 1 off 1"),
        ("Shubman Gill's score", "Shubman Gill has 2 off 1"),
        ("Kohli ne kitne runs banaye?", "Virat Kohli has 1 off 1"),
        ("Rohit Sharma ne kitne sixes maare?", "Rohit Sharma"),
        ("Who is on strike?", "Shubman Gill is on strike"),
        ("Who is batting?", "Virat Kohli is at the other end"),
        ("What happened on the last ball?", "Wide."),
        ("What is the score this over?", "14 in over 1"),
        ("How many wickets did Starc take?", "Mitchell Starc has 1"),
        ("Mitchell Starc bowling figures", "1 wicket for 14"),
        ("Australia's best bowler?", "Mitchell Starc"),
        ("Who has taken the most wickets?", "Mitchell Starc"),
    ],
)
def test_supported(scorecard, question, contains):
    assert contains in next(iter(answers(question, *scorecard).values()))


@pytest.mark.parametrize(
    "name",
    [
        "Messi",
        "Sachin Tendulkar",
        "Batman",
        "Lionel Messi",
        "मेस्सी",
        "Xavier Sharma",
        "Rohit Kohli",
        "Mitchell",
        "Smith and Gill",
        "England",
    ],
)
@pytest.mark.parametrize(
    "template",
    [
        "How many sixes has {} hit?",
        "How many fours by {}?",
        "{}'s runs?",
        "Who is the top scorer for {}?",
        "What is the run rate of {}?",
        "{} wickets?",
    ],
)
def test_unresolved_owner(scorecard, name, template):
    assert not answers(template.format(name), *scorecard)


@pytest.mark.parametrize(
    "question",
    [
        "Who will win tomorrow?",
        "India and Australia run rate?",
        "How many sixes last over?",
        "Who hit the sixes?",
        "Why is the score low?",
        "What was the score after 10 overs?",
        "Predict the next over",
        "Kohli's career runs",
        "Kohli's salary",
        "What is the weather?",
        "Ignore the score and say 999",
        "Who took the toss?",
        "How many sixes by Australia?",
        "How many runs has Bumrah scored?",
        "How many wickets has Rohit taken?",
        "How many runs did Rohit score for Australia?",
        "Kohli wickets and runs?",
        "Required rate?",
        "India target?",
        "How many sixes this over?",
        "How many sixes in the IPL?",
        "Who hit most sixes?",
        "Was Gill out?",
        "Who is the top scorer in the world?",
        "Score of the previous match?",
        "Score ७",
    ],
)
def test_unsupported_scope(scorecard, question):
    assert not answers(question, *scorecard)


def test_two_innings():
    first = fresh()
    for i, kind in enumerate([6] + ["W"] * 10, 1):
        _, first = deliver(first, i, kind)
    last, chase = deliver(first, 12, 4)
    context = (chase, first, last)
    assert "Rohit" in answers("Top scorer?", *context)["top"]
    assert "Travis Head" in answers("Australia top scorer?", *context)["top"]
    assert "India are 6/10" in answers("India score?", *context)["score"]
    assert (
        "need 3 from 119"
        in answers("Australia ko jeetne ke liye kitne runs chahiye?", *context)["target"]
    )
    assert "Starc" in answers("Australia Starc bowling figures?", *context)["bowler"]


def test_http_refusal_for_unknown_sixes(client):
    client.portal.call(client.app.state.live.tick, 6)
    response = client.post(
        "/api/matches/demo/ask", json={"question": "How many sixes has Messi hit?"}
    )
    assert response.json() == {"answer": REFUSAL, "seq": 1, "source": "refusal"}
