from typing import Annotated

from fastapi import APIRouter, Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from ..db.store import Problem
from ..services.auth import digest
from .schemas import Credentials, Signup

security = HTTPBearer(auto_error=False)


async def signed_in(
    request: Request, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(security)]
):
    if credentials:
        key = digest(credentials.credentials)
        user = await request.app.state.store.account(key)
        if user:
            request.state.session = key
            return user
    raise Problem(401, "Sign in to continue.")


Fan = Annotated[dict, Depends(signed_in)]


async def throttle(request: Request):
    await request.app.state.store.limit("auth:" + request.client.host, 40, 60_000)


router = APIRouter(prefix="/api/auth", tags=["Accounts"], dependencies=[Depends(throttle)])


@router.post("/signup", status_code=201)
async def signup(data: Signup, request: Request):
    auth = request.app.state.auth
    user = await auth.create(data.email, data.password, data.name)
    return await auth.issue(user)


@router.post("/login")
async def login(data: Credentials, request: Request):
    return await request.app.state.auth.login(data.email, data.password)


@router.post("/logout")
async def logout(request: Request, user: Fan):
    await request.app.state.store.logout(request.state.session)
    return {"ok": True}
