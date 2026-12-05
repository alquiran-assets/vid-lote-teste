"""Persistência simples em JSON (um arquivo por recurso), segura para threads."""
import json
import os
import threading
import time
import uuid
from pathlib import Path

_lock = threading.RLock()


def new_id() -> str:
    return uuid.uuid4().hex[:12]


def now() -> float:
    return time.time()


def read_json(path: Path, default=None):
    with _lock:
        try:
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        except (FileNotFoundError, json.JSONDecodeError):
            return default


def write_json(path: Path, data) -> None:
    with _lock:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + ".tmp")
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        os.replace(tmp, path)


def update_json(path: Path, fn, default=None):
    """Lê, aplica fn(dado) e grava, tudo sob o mesmo lock."""
    with _lock:
        data = read_json(path, default)
        data = fn(data)
        write_json(path, data)
        return data
