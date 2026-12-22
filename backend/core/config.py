"""Resolve paths independently of the launcher's working directory."""

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

BACKEND = Path(__file__).resolve().parents[1]
ROOT = BACKEND.parent
load_dotenv(BACKEND / ".env")


@dataclass(frozen=True, slots=True)
class Settings:
    database: str = os.getenv("DB_PATH", str(BACKEND / "data/live.db"))
    model: str = os.getenv("MODEL_PATH", str(BACKEND / "models/qwen.gguf"))
    ai: bool = os.getenv("AI_MODE") != "off"
    simulate: bool = os.getenv("SIMULATOR") != "off"
    seed: bool = os.getenv("DEMO_SEED") != "off"
    redis_url: str | None = os.getenv("REDIS_URL")
    channel: str = os.getenv("REDIS_CHANNEL", "krikbuzz:demo")
    admin_email: str | None = os.getenv("ADMIN_EMAIL")
    admin_password: str | None = os.getenv("ADMIN_PASSWORD")
    interval_ms: int = 2550
    push_contact: str = os.getenv("PUSH_CONTACT", "")
    site_address: str = os.getenv("SITE_ADDRESS", "")
