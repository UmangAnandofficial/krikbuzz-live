import json

from ..core.config import ROOT
from ..main import create_app
from ..scripts.postman import collection


def test_reference():
    app = create_app()
    spec = app.openapi()
    assert spec == app.openapi()
    paths = spec["paths"]
    assert sum(map(len, paths.values())) == 17
    chat = paths["/api/matches/{match_id}/chat"]["post"]
    assert {"400", "401", "422", "429"} <= chat["responses"].keys()
    assert "respectful" in chat["responses"]["422"]["description"]
    assert json.loads((ROOT / "docs/Krikbuzz.postman_collection.json").read_text()) == collection()
