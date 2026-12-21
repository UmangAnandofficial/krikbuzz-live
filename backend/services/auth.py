"""Opaque seven-day sessions. Keep the saved salt and digest formats interoperable."""

import asyncio
import hashlib
import hmac
import re
import secrets

from ..db.store import Problem, Store
from .facts import abusive


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _derive(password: str, salt: str) -> str:
    return hashlib.scrypt(
        password.encode(), salt=salt.encode(), n=32768, r=8, p=1, maxmem=64 * 1024 * 1024, dklen=64
    ).hex()


class Auth:
    def __init__(self, store: Store):
        self.store = store
        self.hash_slots = asyncio.Semaphore(3)

    async def derive(self, password, salt):
        async with self.hash_slots:
            return await asyncio.to_thread(_derive, password, salt)

    async def create(self, email, password, name, role="fan"):
        email = email.strip().lower()
        name = name.strip()
        if (
            not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email)
            or not name
            or len(name) > 36
            or len(email) > 254
        ):
            raise Problem(400, "Enter a valid email and display name.")
        if not 8 <= len(password) <= 256:
            raise Problem(400, "Use 8–256 characters for your password.")
        if abusive(name):
            raise Problem(422, "Please use a different display name.")
        salt = secrets.token_hex(16)
        hashed = await self.derive(password, salt)
        return await self.store.create_user(email, name, salt + ":" + hashed, role)

    async def provision(self, email, password):
        if email and password:
            old = await self.store.by_email(email.strip().lower())
            if old is None:
                await self.create(email, password, "Match admin", "admin")
            elif old["role"] != "admin":
                raise RuntimeError("Admin email already belongs to a fan")

    async def issue(self, user):
        token = secrets.token_urlsafe(32)
        await self.store.session(digest(token), user["id"])
        return dict(token=token, user=user)

    async def login(self, email, password):
        user = await self.store.by_email(email.strip().lower())
        salt, expected = (user.pop("hash") if user else "0" * 32 + ":").split(":", 1)
        value = await self.derive(password, salt)
        if not user or not hmac.compare_digest(value, expected):
            raise Problem(401, "The email or password is incorrect.")
        return await self.issue(user)
