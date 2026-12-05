"""Fontes instaladas no Windows (do sistema e do usuário), para a legenda e o Plugin CapCut.

Lê o nome da família de cada arquivo .ttf/.otf/.ttc com o Pillow e guarda em cache.
O cache é refeito quando muda a quantidade ou a data das pastas de fontes.
"""
import json
import os
import shutil
import threading
from pathlib import Path

from .config import CACHE

PASTAS = [Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts",
          Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "Windows" / "Fonts",
          Path(__file__).resolve().parent / "fonts"]  # fontes que vêm junto do app (Anton)
EXT = {".ttf", ".otf", ".ttc"}
CACHE_FILE = CACHE / "fontes.json"
_lock = threading.Lock()
_mem = None


def _assinatura() -> str:
    partes = []
    for d in PASTAS:
        try:
            st = d.stat()
            n = sum(1 for p in d.iterdir() if p.suffix.lower() in EXT)
            partes.append(f"{d}|{st.st_mtime_ns}|{n}")
        except OSError:
            partes.append(f"{d}|-")
    return "v2;" + ";".join(partes)


def _id1(path: Path) -> str:
    """Nome de família (nameID 1) gravado no arquivo. É o que o libass usa para achar a fonte;
    em fontes com família tipográfica (ex.: Helvetica Now Display) ele é diferente do nome mostrado."""
    import struct
    try:
        d = path.read_bytes()[:400000]
        if d[:4] == b"ttcf":
            off0 = struct.unpack(">I", d[12:16])[0]
            d = d[off0:] if False else d
        n = struct.unpack(">H", d[4:6])[0]
        for i in range(n):
            tag, _cs, off, _ln = struct.unpack(">4sIII", d[12 + i * 16:28 + i * 16])
            if tag == b"name":
                cnt, so = struct.unpack(">HH", d[off + 2:off + 6])
                for k in range(cnt):
                    pid, _e, _l, nid, ln, o = struct.unpack(">6H", d[off + 6 + k * 12:off + 18 + k * 12])
                    if nid == 1 and pid in (1, 3):
                        raw = d[off + so + o:off + so + o + ln]
                        return raw.decode("utf-16-be" if pid == 3 else "latin-1").strip()
    except Exception:
        pass
    return ""


def _varrer() -> dict:
    from PIL import ImageFont
    fam: dict[str, list] = {}
    for d in PASTAS:
        if not d.is_dir():
            continue
        for p in d.iterdir():
            if p.suffix.lower() not in EXT:
                continue
            try:
                family, style = ImageFont.truetype(str(p), 12).getname()
            except Exception:
                continue
            if not family or family.startswith("."):
                continue
            fam.setdefault(family.strip(), []).append({"arquivo": str(p), "estilo": (style or "").strip(), "id1": _id1(p)})
    return fam


def _dados() -> dict:
    global _mem
    with _lock:
        sig = _assinatura()
        if _mem and _mem.get("sig") == sig:
            return _mem
        try:
            data = json.loads(CACHE_FILE.read_text(encoding="utf-8"))
            if data.get("sig") == sig:
                _mem = data
                return data
        except (OSError, ValueError):
            pass
        data = {"sig": sig, "familias": _varrer()}
        try:
            CACHE_FILE.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        except OSError:
            pass
        _mem = data
        return data


def listar() -> list[str]:
    """Nomes das famílias instaladas, em ordem alfabética."""
    return sorted(_dados()["familias"], key=str.lower)


def existe(nome: str) -> bool:
    return bool(nome) and nome in _dados()["familias"]


def arquivos(nome: str) -> list[Path]:
    """Arquivos da família, com o estilo normal primeiro."""
    itens = _dados()["familias"].get(nome or "", [])
    ordem = {"regular": 0, "normal": 0, "book": 1, "bold": 2}
    itens = sorted(itens, key=lambda i: ordem.get(i["estilo"].lower(), 3))
    return [Path(i["arquivo"]) for i in itens if Path(i["arquivo"]).is_file()]


def nome_libass(nome: str) -> str:
    """Nome de fonte que o libass (legenda queimada no vídeo) entende para esta família."""
    itens = _dados()["familias"].get(nome or "", [])
    ordem = {"regular": 0, "normal": 0, "book": 1}
    itens = sorted(itens, key=lambda i: ordem.get(i["estilo"].lower(), 3))
    return (itens[0].get("id1") if itens else "") or nome


def arquivo(nome: str) -> Path | None:
    a = arquivos(nome)
    return a[0] if a else None


def copiar_para(nome: str, destino: Path) -> bool:
    """Copia os arquivos da família para `destino` (usado como fontsdir do libass). Devolve se copiou algo."""
    a = arquivos(nome)
    if not a:
        return False
    destino.mkdir(parents=True, exist_ok=True)
    for p in a:
        try:
            shutil.copy2(p, destino / p.name)
        except OSError:
            pass
    return any(destino.iterdir())
