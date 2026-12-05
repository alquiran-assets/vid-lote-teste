"""Biblioteca de músicas do usuário."""
import re
import shutil
import threading
import time
from pathlib import Path

from . import media, store
from .config import AUDIO_EXT, MUSIC

MOODS = ["animada", "calma", "épica", "outra"]
MAX_IMPORT = 3000                    # trava: uma pasta errada (ex.: C:\) não vira importação infinita
_ID = re.compile(r"^[0-9a-f]{12}$")  # formato de store.new_id(); impede "../" virando caminho
_import_lock = threading.Lock()


def register(mid: str, file_path: Path, name: str, mood: str, pasta: str = "", origem: dict | None = None) -> dict:
    try:
        info = media.probe(file_path)
    except media.MediaError:
        file_path.unlink(missing_ok=True)
        raise media.MediaError("Não foi possível ler esse arquivo de áudio.")
    if not info.get("has_audio"):
        file_path.unlink(missing_ok=True)
        raise media.MediaError("Esse arquivo não tem áudio.")
    item = {
        "id": mid,
        "name": name or file_path.stem,
        "mood": mood if mood in MOODS else "outra",
        "file": file_path.name,
        "duration": round(info["duration"], 2),
        "peaks": media.waveform(file_path, 48),
        "pasta": _pasta(pasta),
        "created": time.time(),
        **(origem or {}),
    }
    store.write_json(MUSIC / f"{mid}.json", item)
    return item


def _pasta(value) -> str:
    return str(value or "").strip()[:80]


def import_file(src: Path, name: str = "", mood: str = "outra") -> dict:
    mid = store.new_id()
    dst = MUSIC / f"{mid}{src.suffix.lower()}"
    shutil.copy2(src, dst)
    return register(mid, dst, name or src.stem, mood)


def all_music() -> list:
    items = [store.read_json(p) for p in MUSIC.glob("*.json")]
    items = [{**i, "pasta": i.get("pasta", "")} for i in items if i]
    items.sort(key=lambda i: -i.get("created", 0))
    return items


def valid_id(mid) -> bool:
    return isinstance(mid, str) and bool(_ID.match(mid))


def get(mid: str) -> dict | None:
    return store.read_json(MUSIC / f"{mid}.json") if valid_id(mid) else None


def update(mid: str, patch: dict) -> dict | None:
    item = get(mid)
    if not item:
        return None
    if "name" in patch and str(patch["name"]).strip():
        item["name"] = str(patch["name"]).strip()[:120]
    if patch.get("mood") in MOODS:
        item["mood"] = patch["mood"]
    if "pasta" in patch:
        item["pasta"] = _pasta(patch["pasta"])
    store.write_json(MUSIC / f"{mid}.json", item)
    return item


def import_folder(root: Path) -> list[dict]:
    """Copia os áudios de uma pasta do PC (e subpastas) para a biblioteca. A subpasta de origem vira `pasta`.

    Ignora o que já foi importado (mesmo nome e tamanho). Nunca move nem apaga os originais.
    """
    imported = []
    with _import_lock:  # dois cliques seguidos não importam a mesma pasta duas vezes
        seen = {(i.get("origem_nome"), i.get("origem_tamanho")) for i in all_music()}
        for src in sorted(root.rglob("*")):
            if len(imported) >= MAX_IMPORT:
                break
            try:
                if not src.is_file() or src.suffix.lower() not in AUDIO_EXT:
                    continue
                key = (src.name, src.stat().st_size)
                if key in seen:
                    continue
                mid = store.new_id()
                dst = MUSIC / f"{mid}{src.suffix.lower()}"
                shutil.copy2(src, dst)
            except OSError:
                continue  # arquivo bloqueado ou sem permissão: pula e segue
            pasta = src.parent.name if src.parent != root else root.name
            try:
                imported.append(register(mid, dst, src.stem, "outra", pasta,
                                         {"origem_nome": key[0], "origem_tamanho": key[1]}))
            except media.MediaError:
                continue
            seen.add(key)
    return imported


def delete(mid: str) -> bool:
    item = get(mid)
    if not item:
        return False
    (MUSIC / item["file"]).unlink(missing_ok=True)
    (MUSIC / f"{mid}.json").unlink(missing_ok=True)
    return True


def path(item: dict) -> Path:
    return MUSIC / item["file"]
