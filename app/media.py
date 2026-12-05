"""Utilitários de mídia: ffprobe, miniaturas, forma de onda e execução do ffmpeg."""
import json
import re
import subprocess
import threading
from pathlib import Path

import numpy as np

from .config import FFMPEG, FFPROBE

CREATE_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


class Canceled(Exception):
    pass


class MediaError(Exception):
    pass


def _run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, creationflags=CREATE_NO_WINDOW, **kw)


def probe(path: Path) -> dict:
    """Duração, resolução, fps, rotação e presença de áudio."""
    r = _run([FFPROBE, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)])
    if r.returncode != 0:
        raise MediaError("Não foi possível ler o arquivo. Ele pode estar corrompido ou não é um vídeo.")
    info = json.loads(r.stdout.decode("utf-8", "replace") or "{}")
    streams = info.get("streams", [])
    v = next((s for s in streams if s.get("codec_type") == "video" and not s.get("disposition", {}).get("attached_pic")), None)
    a = next((s for s in streams if s.get("codec_type") == "audio"), None)
    duration = float(info.get("format", {}).get("duration") or 0)
    out = {
        "duration": duration,
        "has_video": v is not None,
        "has_audio": a is not None,
        "size": int(info.get("format", {}).get("size") or path.stat().st_size),
        "format": path.suffix.lstrip(".").upper(),
    }
    if v:
        w, h = int(v.get("width") or 0), int(v.get("height") or 0)
        rot = 0
        for sd in v.get("side_data_list", []) or []:
            if "rotation" in sd:
                rot = int(float(sd["rotation"]))
        if not rot:
            rot = int(float((v.get("tags") or {}).get("rotate", 0) or 0))
        if abs(rot) % 180 == 90:
            w, h = h, w
        fps = 30.0
        for key in ("avg_frame_rate", "r_frame_rate"):
            val = v.get(key) or "0/0"
            try:
                n, d = val.split("/")
                if float(d) > 0 and float(n) > 0:
                    fps = float(n) / float(d)
                    break
            except ValueError:
                pass
        out.update({"width": w, "height": h, "fps": round(min(max(fps, 1.0), 120.0), 3)})
        if not duration:
            out["duration"] = float(v.get("duration") or 0)
    if a:
        out["audio_codec"] = a.get("codec_name")
    return out


def resolution_label(w: int, h: int) -> str:
    short = min(w, h)
    if short >= 2000:
        return "4K"
    if short >= 1400:
        return "1440p"
    if short >= 1000:
        return "1080p"
    if short >= 700:
        return "720p"
    return f"{short}p"


def thumbnail(src: Path, dst: Path, at: float = 1.0, width: int = 480) -> bool:
    dst.parent.mkdir(parents=True, exist_ok=True)
    for t in (at, 0):
        r = _run([FFMPEG, "-y", "-v", "error", "-ss", f"{max(t, 0):.2f}", "-i", str(src), "-frames:v", "1",
                  "-vf", f"scale={width}:-2", "-q:v", "4", str(dst)])
        if r.returncode == 0 and dst.exists() and dst.stat().st_size > 0:
            return True
    return False


def waveform(src: Path, points: int = 64) -> list:
    """Picos normalizados (0..1) para desenhar a forma de onda."""
    r = _run([FFMPEG, "-v", "error", "-i", str(src), "-ac", "1", "-ar", "4000", "-f", "s16le", "-"])
    if r.returncode != 0 or not r.stdout:
        return [0.0] * points
    samples = np.abs(np.frombuffer(r.stdout, dtype=np.int16).astype(np.float32))
    if samples.size < points:
        return [0.0] * points
    chunks = np.array_split(samples, points)
    peaks = np.array([c.max() for c in chunks])
    top = peaks.max() or 1.0
    return [round(float(p / top), 3) for p in peaks]


_TIME_RE = re.compile(r"out_time_us=(\d+)")


def run_ffmpeg(args, *, duration: float, on_progress=None, cancel_event: threading.Event | None = None,
               cwd: Path | None = None, log_path: Path | None = None) -> None:
    """Roda o ffmpeg reportando progresso (0..1) e permitindo cancelar."""
    cmd = [FFMPEG, "-y", "-hide_banner", "-nostdin", "-progress", "pipe:1", "-nostats"] + [str(a) for a in args]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, cwd=str(cwd) if cwd else None,
                            creationflags=CREATE_NO_WINDOW)
    err_lines: list[str] = []

    def _drain():
        for line in proc.stderr:
            err_lines.append(line.decode("utf-8", "replace").rstrip())
            if len(err_lines) > 400:
                del err_lines[:200]

    t = threading.Thread(target=_drain, daemon=True)
    t.start()
    try:
        for raw in proc.stdout:
            if cancel_event is not None and cancel_event.is_set():
                proc.kill()
                proc.wait()
                raise Canceled()
            m = _TIME_RE.match(raw.decode("ascii", "ignore").strip())
            if m and on_progress and duration > 0:
                on_progress(min(int(m.group(1)) / 1e6 / duration, 1.0))
        proc.wait()
    finally:
        if proc.poll() is None:
            proc.kill()
        t.join(timeout=5)
        if log_path:
            with open(log_path, "a", encoding="utf-8") as f:
                f.write("$ " + " ".join(cmd) + "\n" + "\n".join(err_lines[-120:]) + "\n\n")
    if cancel_event is not None and cancel_event.is_set():
        raise Canceled()
    if proc.returncode != 0:
        tail = "\n".join(err_lines[-15:])
        raise MediaError(f"O ffmpeg falhou (código {proc.returncode}).\n{tail}")


def run_simple(args, cwd: Path | None = None) -> str:
    """Roda o ffmpeg e devolve o stderr (para filtros de análise como silencedetect)."""
    r = _run([FFMPEG, "-hide_banner", "-nostdin"] + [str(a) for a in args], cwd=str(cwd) if cwd else None)
    return r.stderr.decode("utf-8", "replace")
