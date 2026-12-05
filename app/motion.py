"""Motion de influencer no vídeo pronto (skill motion-influencer, roda no venv dela, tudo local).

Recorte da pessoa, troca de fundo, círculo com texto em arco, texto atrás da pessoa, silhueta,
cartões, interrogações, legenda com palavra-chave e sons de transição. Entrada: vídeo vertical já
cortado pelo Vid Lote. Saída: outro mp4 1080x1920.
"""
import os
import re
import subprocess
import threading
from pathlib import Path

from .config import FFMPEG
from .media import CREATE_NO_WINDOW, Canceled, MediaError

SKILL_DIR = Path(os.environ.get("VIDLOTE_MOTION_DIR") or (Path.home() / ".claude" / "skills" / "motion-influencer"))
SCRIPT = SKILL_DIR / "motion_influencer.py"
PYTHON = SKILL_DIR / "venv" / "Scripts" / "python.exe"


def available() -> bool:
    return SCRIPT.exists() and PYTHON.exists()


def apply(src: Path, dst: Path, work_dir: Path, *, on_progress=None, cancel_event: threading.Event | None = None,
          log_path: Path | None = None, whisper: str = "small") -> None:
    """Aplica o motion em src e grava dst. Progresso: recorte = 0..0.45, render = 0.45..1."""
    if not available():
        raise MediaError("O Motion não está instalado neste PC (falta a pasta motion-influencer).")
    work_dir.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ)
    ffdir = str(Path(FFMPEG).parent) if Path(FFMPEG).parent != Path(".") else ""
    if ffdir:
        env["PATH"] = ffdir + os.pathsep + env.get("PATH", "")
    env["PYTHONIOENCODING"] = "utf-8"
    cmd = [str(PYTHON), "-I", "-u", str(SCRIPT), str(src), "--saida", str(dst), "--whisper", whisper]
    proc = subprocess.Popen(cmd, cwd=str(work_dir), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env,
                            creationflags=CREATE_NO_WINDOW, text=True, encoding="utf-8", errors="replace")
    tail: list[str] = []
    stop = threading.Event()

    def _watch():
        while not stop.wait(0.5):
            if cancel_event is not None and cancel_event.is_set():
                proc.kill()
                return

    threading.Thread(target=_watch, daemon=True).start()
    log = open(log_path, "a", encoding="utf-8") if log_path else None
    try:
        for line in proc.stdout:
            line = line.rstrip()
            if log:
                log.write("[motion] " + line + "\n")
            tail = (tail + [line])[-15:]
            m = re.search(r"(recorte|render) (\d+)/(\d+)", line)
            if m and on_progress:
                frac = int(m.group(2)) / max(1, int(m.group(3)))
                on_progress(0.45 * frac if m.group(1) == "recorte" else 0.45 + 0.55 * frac)
        proc.wait()
    finally:
        stop.set()
        if log:
            log.close()
    if cancel_event is not None and cancel_event.is_set():
        raise Canceled()
    if proc.returncode != 0 or not dst.exists():
        raise MediaError("O Motion falhou: " + " | ".join(t for t in tail[-4:] if t))
