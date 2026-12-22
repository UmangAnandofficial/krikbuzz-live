from fastapi import APIRouter, Depends, Query, Request, WebSocket
from fastapi.responses import StreamingResponse

from ..db.store import MATCH, Problem, encode
from ..services.facts import abusive
from ..services.push import DURATION_MS, validate_subscription
from .auth import Fan
from .schemas import Chat, Prediction, Question, Subscription


async def require_match(match_id: str):
    if match_id != MATCH:
        raise Problem(404, "Match not found.")


router = APIRouter()
match = APIRouter(
    prefix="/api/matches/{match_id}", tags=["Match centre"], dependencies=[Depends(require_match)]
)


@router.get("/api/health")
async def health():
    return {"status": "ok"}


@router.get("/api/matches")
async def matches(request: Request):
    return {"matches": [await request.app.state.store.current()]}


@router.websocket("/ws")
async def stream(websocket: WebSocket, matchId: str = "", since: str = "0"):
    if matchId != MATCH or not since.isascii() or not since.isdigit() or len(since) > 16:
        await websocket.close(code=1008)
        return
    await websocket.app.state.hub.serve(websocket, int(since))


@match.get("/state")
async def snapshot(request: Request):
    runtime = request.app.state
    return {**await runtime.store.snapshot(), "ai": runtime.ai.status}


@match.get("/balls")
async def balls(request: Request, since: int = Query(default=0, ge=0, le=2**53 - 1)):
    """Page through a fixed sequence ceiling, even if the match advances during a long response."""
    store = request.app.state.store
    tip = await store.tip()

    async def stream_history():
        cursor = since
        yield '{"balls":['
        while cursor < tip:
            batch = await store.history(cursor, 256, tip)
            if not batch:
                raise RuntimeError("Missing delivery in history")
            yield ("," if cursor != since else "") + ",".join(encode(row) for row in batch)
            cursor = batch[-1]["seq"]
        yield "]}"

    return StreamingResponse(stream_history(), media_type="application/json")


@match.get("/leaderboard")
async def leaderboard(request: Request):
    return {"leaderboard": await request.app.state.store.board()}


@match.get("/predictions")
async def predictions(request: Request, user: Fan):
    return {"predictions": await request.app.state.store.picks(user["id"])}


@match.post("/predictions", status_code=201)
async def predict(request: Request, user: Fan, data: Prediction):
    runtime = request.app.state
    pick = await runtime.store.predict(user["id"], data.model_dump())
    await runtime.live.leaderboard()
    return {"prediction": pick}


@match.get("/chat")
async def messages(request: Request):
    return {"messages": await request.app.state.store.messages()}


@match.post("/chat", status_code=201)
async def chat(request: Request, user: Fan, data: Chat):
    runtime = request.app.state
    if abusive(data.text):
        raise Problem(422, "Please keep the chat respectful.")
    await runtime.store.limit(f"chat:{user['id']}", 5, 10_000)
    if not await runtime.ai.moderate(data.text):
        raise Problem(422, "Please keep the chat respectful.")
    event = await runtime.store.chat(user["id"], user["name"], data.text)
    await runtime.hub.emit(event)
    return event


@match.post("/ask")
async def ask(request: Request, data: Question):
    runtime = request.app.state
    await runtime.store.limit("ask:" + request.client.host, 30, 60_000)
    seq, state, first, last = await runtime.store.question_context()
    return {**await runtime.ai.ask(data.question, state, first, last), "seq": seq}


@match.post("/simulate")
async def simulate(request: Request, user: Fan):
    if user["role"] != "admin":
        raise Problem(403, "Only admins can simulate a ball.")
    return {"ball": await request.app.state.live.tick()}


@match.get("/push")
async def push_config(request: Request):
    key = request.app.state.push.public_key
    return dict(enabled=bool(key), publicKey=key, durationMs=DURATION_MS)


@match.post("/push/subscribe")
async def subscribe(request: Request, user: Fan, data: Subscription):
    runtime = request.app.state
    if not runtime.push.public_key:
        raise Problem(503, "Background alerts are unavailable. Use in-tab alerts instead.")
    await runtime.store.limit(f"push:{user['id']}", 8, 60_000)
    keys = data.keys.model_dump()
    validate_subscription(data.endpoint, keys)
    expires = await runtime.store.subscribe(user["id"], data.endpoint, keys, DURATION_MS)
    return {"expiresAt": expires}


@match.post("/push/unsubscribe")
async def unsubscribe(request: Request, data: Subscription):
    await request.app.state.store.unsubscribe(data.endpoint, data.keys.auth)
    return {"ok": True}


router.include_router(match)
