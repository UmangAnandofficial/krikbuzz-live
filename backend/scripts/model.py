"""Fetch the optional local model and verify it before installation."""

import hashlib
import shutil
import urllib.request
from pathlib import Path

from ..core.config import Settings

URL = (
    "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/"
    "resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf"
)
EXPECTED = "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db"


def valid(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest() == EXPECTED


def download():
    path = Path(Settings().model)
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        if not valid(path):
            raise ValueError(f"{path} is not the expected Qwen model. Choose an unused MODEL_PATH.")
    else:
        print("Downloading Qwen2.5-0.5B-Instruct Q4_K_M (491 MB)")
        part = path.with_suffix(".gguf.partial")
        with urllib.request.urlopen(URL, timeout=120) as response, part.open("wb") as dst:
            shutil.copyfileobj(response, dst)
        if not valid(part):
            raise ValueError("Model download failed checksum verification.")
        part.replace(path)
    print(f"Verified {path}")


if __name__ == "__main__":
    download()
