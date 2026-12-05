"""Vídeos enviados: registro, miniatura e metadados."""
import shutil
import time
from pathlib import Path

from . import media, store
from .config import CACHE, UPLOADS


def register(upload_id: str, original_name: str, file_path: Path) -> dict:
    """Lê o arquivo já salvo em UPLOADS/<id>/ e grava o upload.json."""
    d = UPLOADS / upload_id
    try:
        info = media.probe(file_path)
    except media.MediaError:
        shutil.rmtree(d, ignore_errors=True)
        raise
    if not info.get("has_video"):
        shutil.rmtree(d, ignore_errors=True)
        raise media.MediaError("Esse arquivo não tem imagem de vídeo.")
    media.thumbnail(file_path, d / "thumb.jpg", at=min(1.0, info["duration"] / 2))
    up = {
        "id": upload_id,
        "name": original_name,
        "file": file_path.name,
        "created": time.time(),
        "duration": round(info["duration"], 2),
        "width": info["width"],
        "height": info["height"],
        "fps": info["fps"],
        "has_audio": info["has_audio"],
        "size": info["size"],
        "format": Path(original_name).suffix.lstrip(".").upper() or info["format"],
        "resolution": media.resolution_label(info["width"], info["height"]),
    }
    store.write_json(d / "upload.json", up)
    return up


def import_file(src: Path, name: str | None = None) -> dict:
    """Copia um arquivo local para o app (usado nos testes e no lote)."""
    uid = store.new_id()
    d = UPLOADS / uid
    d.mkdir(parents=True, exist_ok=True)
    dst = d / f"source{src.suffix.lower()}"
    shutil.copy2(src, dst)
    return register(uid, name or src.name, dst)


def get(upload_id: str) -> dict | None:
    return store.read_json(UPLOADS / upload_id / "upload.json")


def all_uploads() -> list:
    out = []
    for d in UPLOADS.iterdir():
        u = store.read_json(d / "upload.json") if d.is_dir() else None
        if u:
            out.append(u)
    out.sort(key=lambda u: -u.get("created", 0))
    return out


def file_path(up: dict) -> Path:
    return UPLOADS / up["id"] / up["file"]


def delete(upload_id: str) -> bool:
    d = UPLOADS / upload_id
    if not d.exists():
        return False
    shutil.rmtree(d, ignore_errors=True)
    shutil.rmtree(CACHE / upload_id, ignore_errors=True)
    return True
