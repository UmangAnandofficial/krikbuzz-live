"""Examples and descriptions shared by Swagger UI, ReDoc and Postman."""

from fastapi import FastAPI
from fastapi.openapi.docs import get_redoc_html, get_swagger_ui_html
from fastapi.responses import FileResponse

from ..core.config import ROOT

DESCRIPTION = """Follow the simulated India vs Australia T20. Use **demo** as the match ID.

1. Sign up or log in. Copy the token into **Authorize** without the Bearer prefix.
2. Read the match snapshot and use its **nextPrediction** values to pick an over.
3. Resume at `/ws?matchId=demo&since=42`. Only ball events advance the cursor.
   Chat, commentary, leaderboard and summary events share the socket.

[Match centre](/) · [Swagger UI](/docs) · [Reference](/redoc) · [WebSocket playground](/ws-demo) · [OpenAPI](/openapi.json) · [Postman collection](/postman.json)
"""

credentials = dict(email="fan@example.com", password="ChangeMe-729!")
session = dict(
    token="example-token", user=dict(id=7, name="Anya", email=credentials["email"], role="fan")
)
pick = dict(innings=1, over=2, bucket="6-10")
score = dict(runs=4, wickets=0, legalBalls=1, overRuns=4, target=None, overs="0.1", runRate=24.0)
ball = dict(
    type="ball",
    matchId="demo",
    seq=1,
    timestamp=1781000000000,
    innings=1,
    over=1,
    ball=1,
    batter="Rohit Sharma",
    bowler="Mitchell Starc",
    runs=4,
    extra=None,
    legal=True,
    wicket=False,
    score=score,
    shot="driven through cover",
    commentary="Sharma drives for four.",
    source="facts",
    inningsEnd=False,
    overEnd=False,
)
game = dict(
    id="demo",
    seq=1,
    teams=["India", "Australia"],
    innings=1,
    over=1,
    lastTick=ball["timestamp"],
    state=dict(innings=1, team=0, runs=4, wickets=0, legalBalls=1, extras=0, ended=False),
    nextPrediction=dict(innings=1, over=2),
)
message = dict(
    id=3, matchId="demo", userId=7, name="Anya", text="What a drive!", timestamp=ball["timestamp"]
)
rank = dict(rank=1, userId=7, name="Anya", points=10, played=1, correct=1)
# Endpoint name, section, explanation, sample body, sample response, extra errors.
subscription = dict(
    endpoint="https://fcm.googleapis.com/fcm/send/replace-with-device-endpoint",
    keys=dict(p256dh="browser-public-key", auth="device-secret"),
)
operations = {
    "push_config": (
        "Wicket alerts",
        "Read the VAPID public key and alert duration. An empty key means in-tab alerts only.",
        None,
        dict(enabled=True, publicKey="base64url-public-key", durationMs=1800000),
        [],
    ),
    "subscribe": (
        "Wicket alerts",
        "Opt this browser into the next 30 minutes of wickets. Send PushSubscription.toJSON().",
        subscription,
        dict(expiresAt=1781001800000),
        [409, 429, 503],
    ),
    "unsubscribe": (
        "Wicket alerts",
        "Stop this device using its endpoint and auth secret. Works after sign-out.",
        subscription,
        dict(ok=True),
        [],
    ),
    "health": ("Matches", "Check service availability.", None, dict(status="ok"), []),
    "matches": ("Matches", "List matches and the next open over.", None, dict(matches=[game]), []),
    "snapshot": (
        "Matches",
        "Read the scoreboard, recent events and AI status. Start the socket at this seq.",
        None,
        dict(
            **game,
            balls=[ball],
            messages=[message],
            leaderboard=[],
            previous=None,
            last=None,
            ai="Qwen2.5-0.5B",
        ),
        [],
    ),
    "balls": (
        "Matches",
        "Get every delivery after since in ascending order. Zero returns the full history. Wides advance seq but leave legalBalls unchanged.",
        None,
        dict(balls=[ball]),
        [400],
    ),
    "signup": (
        "Accounts",
        "Create a fan account. Choose a unique email and your own password.",
        dict(**credentials, name="Anya"),
        session,
        [409, 422, 429],
    ),
    "login": (
        "Accounts",
        "Exchange credentials for a bearer token.",
        credentials,
        session,
        [401, 429],
    ),
    "logout": ("Accounts", "Revoke the current bearer token.", None, dict(ok=True), [429]),
    "predict": (
        "Predictions",
        "Use nextPrediction from GET /api/matches. The first delivery locks the over, including a wide. One pick per fan.",
        pick,
        dict(prediction=dict(**pick, points=None)),
        [409],
    ),
    "predictions": (
        "Predictions",
        "Read your last 12 picks. Pending points are null.",
        None,
        dict(predictions=[dict(**pick, points=10, actual=8, void=0)]),
        [],
    ),
    "leaderboard": (
        "Predictions",
        "Top 100 fans. Exact picks earn 10 points, neighbouring buckets earn 3.",
        None,
        dict(leaderboard=[rank]),
        [],
    ),
    "messages": ("Fan chat", "Read up to 60 recent messages.", None, dict(messages=[message]), []),
    "chat": (
        "Fan chat",
        "Send a moderated message. Each fan can send five per ten seconds.",
        dict(text=message["text"]),
        dict(type="chat", **message),
        [422, 429],
    ),
    "ask": (
        "Ask the match",
        "Ask about recorded play. Unsupported questions receive a refusal. Limit of 30 per minute per IP.",
        dict(question="Who is the top scorer?"),
        dict(answer="Rohit Sharma leads with 4 runs.", seq=1, source="facts"),
        [429],
    ),
    "simulate": (
        "Administration",
        "Admin only. Immediately add one delivery to the live match.",
        None,
        dict(ball=ball),
        [403],
    ),
}
errors = {
    503: "Background alerts are unavailable. Use in-tab alerts instead.",
    400: "Invalid request.",
    401: "Sign in to continue.",
    403: "Only admins can simulate a ball.",
    404: "Match not found.",
    409: "This over is locked. Pick the next open over.",
    413: "Request too large.",
    422: "Please keep the chat respectful.",
    429: "Too many requests. Please wait a few seconds.",
}


def shape(value, key=""):
    if isinstance(value, dict):
        return dict(type="object", properties={k: shape(v, k) for k, v in value.items()})
    if isinstance(value, list):
        return dict(type="array", items=shape(value[0] if value else rank))
    if key in ("last", "previous"):
        return {"type": ["object", "null"]}
    if key in ("extra", "userId", "points", "target", "actual"):
        return {"type": ["string" if key == "extra" else "integer", "null"]}
    return dict(type={str: "string", int: "integer", bool: "boolean", float: "number"}[type(value)])


def response(description, data):
    return {
        "description": description,
        "content": {"application/json": {"schema": shape(data), "example": data}},
    }


def install(app: FastAPI):
    app.description = DESCRIPTION
    original = app.openapi

    def schema():
        if app.openapi_schema:
            return app.openapi_schema
        spec = original()
        for methods in spec["paths"].values():
            for op in methods.values():
                name = op["operationId"].split("_api_")[0]
                tag, detail, body, result, codes = operations[name]
                op.update(tags=[tag], description=detail, operationId=name)
                codes = set(codes)
                if "security" in op:
                    codes.add(401)
                for param in op.get("parameters", []):
                    if param["name"] == "match_id":
                        param["example"] = "demo"
                        codes.add(404)
                if body:
                    codes.update([400, 413])
                    op["requestBody"]["content"]["application/json"]["example"] = body
                success = next(c for c in op["responses"] if c.startswith("2"))
                op["responses"] = {success: response("Success", result)}
                messages = errors.copy()
                if name == "signup":
                    messages.update(
                        {
                            409: "This email is already registered.",
                            422: "Please use a different display name.",
                        }
                    )
                if name == "subscribe":
                    messages[409] = "Subscription changed. Reset notifications in this browser."
                if name == "login":
                    messages[401] = "The email or password is incorrect."
                for code in sorted(codes):
                    op["responses"][str(code)] = response(
                        messages[code], dict(error=messages[code])
                    )
        for key in ("HTTPValidationError", "ValidationError"):
            spec["components"]["schemas"].pop(key, None)
        return spec

    app.openapi = schema

    @app.get("/docs", include_in_schema=False)
    def swagger():
        return get_swagger_ui_html(
            openapi_url="/openapi.json",
            title="Krikbuzz Live | API",
            swagger_js_url="/swagger-ui-bundle.js",
            swagger_css_url="/swagger-ui.css",
            swagger_favicon_url="/mark.svg",
            swagger_ui_parameters={
                "filter": True,
                "validatorUrl": None,
                "defaultModelsExpandDepth": -1,
            },
        )

    @app.get("/redoc", include_in_schema=False)
    def reference():
        return get_redoc_html(
            openapi_url="/openapi.json",
            title="Krikbuzz Live | Reference",
            redoc_js_url="/redoc.standalone.js",
            redoc_favicon_url="/mark.svg",
            with_google_fonts=False,
        )

    @app.get("/ws-demo", include_in_schema=False)
    def playground():
        return FileResponse(ROOT / "frontend/dist/playground.html")

    @app.get("/postman.json", include_in_schema=False)
    def collection():
        return FileResponse(
            ROOT / "docs/Krikbuzz.postman_collection.json",
            filename="Krikbuzz.postman_collection.json",
        )
