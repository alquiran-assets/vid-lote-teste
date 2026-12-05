"""Ferramentas externas opcionais (código aberto, ficam em ferramentas/):

- Auto-Editor (WyattBlue/auto-editor, Unlicense): outro motor para achar os trechos com fala.
- WhisperX (m-bain/whisperX, BSD-2): alinha as palavras da legenda com wav2vec2 (tempo mais exato).

As duas são opcionais. Se faltarem ou falharem, o app registra no log do job e segue
com o motor de sempre, sem falhar o vídeo.
"""
import ctypes
import json
import os
import subprocess
import threading
import time
from pathlib import Path

from fastapi import APIRouter

from . import media, store
from .config import CACHE, ROOT
from .media import Canceled

FERRAMENTAS = ROOT / "ferramentas"
AE_DIR = FERRAMENTAS / "auto-editor"
AE_EXE = AE_DIR / "auto-editor.exe"
WX_DIR = FERRAMENTAS / "whisperx"
WX_PY = WX_DIR / "venv" / "Scripts" / "python.exe"
WX_SCRIPT = WX_DIR / "alinhar.py"
WX_MODELOS = WX_DIR / "modelos"

BELOW_NORMAL = getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0)
MIN_RAM_GB = 4.0  # regra do dono: só roda processo pesado com pelo menos 4 GB livres

# nível do corte -> (limite de volume, margem em volta da fala, menor silêncio cortado)
AE_LEVELS = {
    "leve": ("0.03", "0.2s", "0.5s"),
    "media": ("0.04", "0.15s", "0.3s"),
    "forte": ("0.05", "0.08s", "0.2s"),
}
AE_MOTION = "0.02"  # abaixo de 2% de movimento conta como trecho parado

router = APIRouter()


class FerramentaErro(Exception):
    pass


# ---------------------------------------------------------------- utilidades

def free_ram_gb() -> float:
    class _Mem(ctypes.Structure):
        _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong),
                    ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                    ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                    ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
                    ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]
    m = _Mem()
    m.dwLength = ctypes.sizeof(_Mem)
    try:
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
        return m.ullAvailPhys / 1024 ** 3
    except (AttributeError, OSError):
        return 99.0  # fora do Windows não dá para medir assim; não bloqueia


def log_line(log_path: Path | None, msg: str) -> None:
    if not log_path:
        return
    with open(log_path, "a", encoding="utf-8") as f:
        f.write(f"[{time.strftime('%H:%M:%S')}] {msg}\n")


def _run(cmd: list, *, timeout: float, cancel_event=None, on_line=None, env=None, cwd=None):
    """Roda um processo de apoio em prioridade baixa, com cancelamento e tempo limite.
    Devolve (código de saída, últimas linhas do stderr). O processo sempre termina aqui."""
    proc = subprocess.Popen([str(c) for c in cmd], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            stdin=subprocess.DEVNULL, cwd=str(cwd) if cwd else None, env=env,
                            creationflags=media.CREATE_NO_WINDOW | BELOW_NORMAL)
    err: list[str] = []

    def _drain_err():
        for line in proc.stderr:
            txt = line.decode("utf-8", "replace").strip()
        if txt:
            err.append(txt)
            del err[:-40]

    def _drain_out():
        for line in proc.stdout:
            if on_line:
                try:
                    on_line(line.decode("utf-8", "replace").strip())
                except Exception:  # progresso nunca derruba o processo
                    pass

    threads = [threading.Thread(target=_drain_err, daemon=True), threading.Thread(target=_drain_out, daemon=True)]
    for t in threads:
        t.start()
    limit = time.time() + timeout
    try:
        while proc.poll() is None:
            if cancel_event is not None and cancel_event.is_set():
                raise Canceled()
            if time.time() > limit:
                raise FerramentaErro(f"passou do tempo limite ({int(timeout)} s)")
            time.sleep(0.2)
    finally:
        if proc.poll() is None:
            proc.kill()
        proc.wait()
        for t in threads:
            t.join(timeout=5)
    return proc.returncode, err


# ---------------------------------------------------------------- status

_ae_version = {"mtime": None, "v": None}


def auto_editor_status() -> dict:
    if not AE_EXE.exists():
        return {"instalado": False, "versao": None}
    mtime = AE_EXE.stat().st_mtime
    if _ae_version["mtime"] != mtime:
        try:
            r = subprocess.run([str(AE_EXE), "--version"], capture_output=True, timeout=20,
                               creationflags=media.CREATE_NO_WINDOW)
            v = r.stdout.decode("utf-8", "replace").strip() if r.returncode == 0 else None
        except (OSError, subprocess.TimeoutExpired):
            v = None
        _ae_version.update(mtime=mtime, v=v)
    return {"instalado": bool(_ae_version["v"]), "versao": _ae_version["v"]}


def whisperx_status() -> dict:
    site = WX_DIR / "venv" / "Lib" / "site-packages"
    dist = sorted(site.glob("whisperx-*.dist-info")) if site.exists() else []
    ok = WX_PY.exists() and WX_SCRIPT.exists() and bool(dist)
    versao = dist[-1].name[len("whisperx-"):-len(".dist-info")] if dist else None
    return {"instalado": ok, "versao": versao}


@router.get("/api/ferramentas")
def ferramentas_status():
    return {"auto_editor": auto_editor_status(), "whisperx": whisperx_status()}


# ---------------------------------------------------------------- Auto-Editor (motor de corte)

def _v3_segments(v3: dict) -> list:
    """Trechos mantidos (em segundos do arquivo original) a partir da timeline v3."""
    num, _, den = str(v3.get("timebase", "30/1")).partition("/")
    tb = float(num) / float(den or 1)
    layers = v3.get("v") or v3.get("a") or []
    out = []
    for clip in (layers[0] if layers else []):
        if clip.get("effects"):  # com velocidade alterada a conta não fecha; não usamos efeitos
            raise FerramentaErro("a timeline veio com efeitos inesperados")
        s = clip["offset"] / tb
        e = (clip["offset"] + clip["dur"]) / tb
        if out and s - out[-1][1] < 0.01:
            out[-1] = (out[-1][0], e)
        else:
            out.append((s, e))
    return out


def auto_editor_segments(src: Path, start: float, end: float, level: str, motion: bool, work_dir: Path,
                         log_path: Path, cancel_event) -> tuple[list, bool] | None:
    """Mesmo formato de engine.speech_segments. Devolve None se não deu (o motor do Vid Lote assume)."""
    if not AE_EXE.exists():
        log_line(log_path, "[auto-editor] não instalado; usando o motor Vid Lote.")
        return None
    thr, margin, mincut = AE_LEVELS.get(level, AE_LEVELS["media"])
    edit = f"(and audio:threshold={thr} motion:threshold={AE_MOTION})" if motion else f"audio:threshold={thr}"
    out = work_dir / "auto-editor.v3"
    out.unlink(missing_ok=True)
    cmd = [AE_EXE, src, "--edit", edit, "--margin", margin, "--smooth", f"{mincut},0.1s",
           "--export", "v3", "-o", out, "--progress", "none"]
    t0 = time.time()
    try:
        code, err = _run(cmd, timeout=max(180.0, max(end, 1.0) * 3), cancel_event=cancel_event, cwd=work_dir)
        if code != 0 or not out.exists():
            raise FerramentaErro(f"saiu com código {code}: " + " | ".join(err[-4:]))
        segs = _v3_segments(json.loads(out.read_text(encoding="utf-8")))
    except Canceled:
        raise
    except (FerramentaErro, OSError, ValueError, KeyError, TypeError) as e:
        log_line(log_path, f"[auto-editor] falhou ({e}); usando o motor Vid Lote.")
        return None
    finally:
        out.unlink(missing_ok=True)
    keep = [(max(s, start), min(e, end)) for s, e in segs if e > start and s < end]
    keep = [(s, e) for s, e in keep if e - s >= 0.15]
    took = time.time() - t0
    if sum(e - s for s, e in keep) < 0.5:
        log_line(log_path, f"[auto-editor] não achou fala suficiente ({took:.1f} s); mantendo o trecho inteiro.")
        return [(start, end)], False
    found = len(keep) > 1 or keep[0][0] - start > 0.05 or end - keep[-1][1] > 0.05
    log_line(log_path, f"[auto-editor] {len(keep)} trechos mantidos, {sum(e - s for s, e in keep):.2f} s de "
                       f"{end - start:.2f} s (nível {level}, parado={'sim' if motion else 'não'}) em {took:.1f} s.")
    return keep, found


# ---------------------------------------------------------------- WhisperX (legenda precisa)

def _clean_aligned(data: dict) -> dict | None:
    segs = []
    for s in data.get("segments") or []:
        words = [w for w in s.get("words") or [] if str(w.get("w", "")).strip()]
        if words:
            segs.append({"start": words[0]["s"], "end": words[-1]["e"], "text": s.get("text", "").strip(),
                         "words": words})
    return {**data, "segments": segs} if segs else None


def precise_transcript(upload_id: str, wav: Path, transcript: dict, model: str, lang: str, log_path: Path,
                       cancel_event, on_progress) -> dict:
    """Transcrição com os tempos das palavras alinhados pelo WhisperX (em cache por vídeo).
    Se não der, devolve a transcrição original e registra o motivo no log."""
    cache = CACHE / upload_id / f"transcript_{model}_{lang}_precisa.json"
    data = store.read_json(cache)
    if data and data.get("segments"):
        log_line(log_path, "[whisperx] alinhamento já feito antes para este vídeo (cache).")
        on_progress(1.0)
        return data
    if not whisperx_status()["instalado"]:
        log_line(log_path, "[whisperx] não instalado; legenda com os tempos normais.")
        return transcript
    if not transcript.get("segments"):
        return transcript
    ram = free_ram_gb()
    if ram < MIN_RAM_GB:
        log_line(log_path, f"[whisperx] só {ram:.1f} GB de RAM livre (mínimo {MIN_RAM_GB:.0f}); legenda com os tempos normais.")
        return transcript
    align_lang = transcript.get("language") if lang == "auto" else lang
    tmp_in = cache.with_name("whisperx_entrada.json")
    tmp_out = cache.with_name("whisperx_saida.json")
    store.write_json(tmp_in, transcript)
    tmp_out.unlink(missing_ok=True)
    env = {**os.environ, "HF_HOME": str(WX_MODELOS / "hf"), "TORCH_HOME": str(WX_MODELOS / "torch"),
           "NLTK_DATA": str(WX_MODELOS / "nltk_data"), "HF_HUB_DISABLE_TELEMETRY": "1",
           "PYTHONIOENCODING": "utf-8"}
    env.pop("PYTHONPATH", None)
    threads = max(1, (os.cpu_count() or 4) // 2)  # metade dos núcleos: CPU nunca a 100%

    def _line(line: str):
        if line.startswith("PROGRESS "):
            on_progress(float(line.split()[1]))

    t0 = time.time()
    try:
        audio_dur = max(transcript["segments"][-1]["end"], 1.0)
        code, err = _run([WX_PY, "-I", WX_SCRIPT, wav, tmp_in, tmp_out, align_lang or "pt", threads],
                         timeout=max(900.0, audio_dur * 4), cancel_event=cancel_event, on_line=_line, env=env)
        if code != 0 or not tmp_out.exists():
            raise FerramentaErro(f"saiu com código {code}: " + " | ".join(err[-4:]))
        data = _clean_aligned(store.read_json(tmp_out) or {})
        if not data:
            raise FerramentaErro("não devolveu nenhuma palavra")
    except Canceled:
        raise
    except (FerramentaErro, OSError, ValueError, KeyError, IndexError) as e:
        log_line(log_path, f"[whisperx] alinhamento falhou ({e}); legenda com os tempos normais.")
        return transcript
    finally:
        tmp_in.unlink(missing_ok=True)
        tmp_out.unlink(missing_ok=True)
    store.write_json(cache, data)
    n = sum(len(s["words"]) for s in data["segments"])
    log_line(log_path, f"[whisperx] alinhamento rodou: {n} palavras alinhadas ({align_lang}) em {time.time() - t0:.1f} s.")
    return data
