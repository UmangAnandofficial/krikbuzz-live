"""Regenerate the importable REST collection with python -m backend.scripts.postman."""

import json

from ..core.config import ROOT
from ..main import app


def collection():
    folders = {}
    for path, methods in app.openapi()["paths"].items():
        for verb, op in methods.items():
            request = dict(
                method=verb.upper(),
                url="{{baseUrl}}" + path.replace("{match_id}", "demo"),
                description=op["description"],
            )
            if "security" in op:
                request["auth"] = {
                    "type": "bearer",
                    "bearer": [{"key": "token", "value": "{{token}}", "type": "string"}],
                }
            if "requestBody" in op:
                body = op["requestBody"]["content"]["application/json"]["example"]
                request["body"] = dict(
                    mode="raw",
                    raw=json.dumps(body, indent=2),
                    options=dict(raw=dict(language="json")),
                )
            item = dict(name=op["summary"], request=request)
            if op["operationId"] in ("signup", "login"):
                item["event"] = [
                    dict(
                        listen="test",
                        script=dict(
                            type="text/javascript",
                            exec=[
                                'if (pm.response.json().token) pm.collectionVariables.set("token", pm.response.json().token);'
                            ],
                        ),
                    )
                ]
            folders.setdefault(op["tags"][0], []).append(item)
    return dict(
        info=dict(
            name="Krikbuzz Live",
            schema="https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
        ),
        variable=[dict(key="baseUrl", value="http://localhost:3000"), dict(key="token", value="")],
        item=[dict(name=k, item=v) for k, v in folders.items()],
    )


if __name__ == "__main__":
    (ROOT / "docs/Krikbuzz.postman_collection.json").write_text(
        json.dumps(collection(), indent=2) + "\n"
    )
