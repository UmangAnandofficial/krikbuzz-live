"""FastAPI application and one origin for the React production build."""

import os
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from .api import auth, matches
from .api.reference import install
from .core.config import ROOT, Settings
from .db.store import Problem, Store
from .services.ai import Assistant
from .services.auth import Auth
from .services.hub import Hub
from .services.live import LiveMatch
from .services.push import WicketPush


def create_app(settings: Settings | None = None):
    config = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        runtime = app.state
        runtime.store = Store()
        await runtime.store.open(config.database, config.seed)
        runtime.auth = Auth(runtime.store)
        runtime.ai = Assistant()
        runtime.hub = Hub(runtime.store, config.channel)
        runtime.push = WicketPush(runtime.store)
        runtime.live = LiveMatch(config, runtime.store, runtime.hub, runtime.ai, runtime.push)
        try:
            await runtime.auth.provision(config.admin_email, config.admin_password)
            await runtime.push.start(config)
            await runtime.hub.start(config.redis_url)
            runtime.live.start()
            yield
        finally:
            await runtime.live.close()
            await runtime.push.close()
            await runtime.hub.close()
            await runtime.ai.close()
            await runtime.store.close()

    app = FastAPI(
        title="Krikbuzz Live", version="2.0", lifespan=lifespan, redoc_url=None, docs_url=None
    )
    install(app)

    @app.exception_handler(Problem)
    async def problem(request: Request, exc: Problem):
        return JSONResponse({"error": str(exc)}, status_code=exc.status)

    @app.exception_handler(RequestValidationError)
    async def invalid(request: Request, exc: RequestValidationError):
        first = exc.errors()[0]
        field = str(first["loc"][-1]) if first["loc"] else "request"
        return JSONResponse({"error": f"Invalid {field}. {first['msg']}"}, status_code=400)

    @app.middleware("http")
    async def headers(request: Request, call_next):
        size = request.headers.get("content-length", "0")
        if not size.isdigit() or len(size) > 10 or int(size) > 8192:
            return JSONResponse({"error": "Request too large."}, status_code=413)
        response = await call_next(request)
        path = request.url.path
        if path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        elif path == "/sw.js":
            response.headers["Cache-Control"] = "no-cache"
        if path not in ("/docs", "/redoc"):
            response.headers["Content-Security-Policy"] = (
                "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; object-src 'none'; base-uri 'self'"
            )
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        return response

    app.include_router(auth.router)
    app.include_router(matches.router)
    dist = ROOT / "frontend/dist"
    if (dist / "index.html").exists():
        app.mount("/", StaticFiles(directory=dist, html=True), name="react")
    return app


app = create_app()
if __name__ == "__main__":
    uvicorn.run(
        app,
        host="0.0.0.0",
        port=int(os.getenv("PORT", "3000")),
        ws_max_size=2048,
        ws_per_message_deflate=False,
        ws_ping_interval=15,
    )
