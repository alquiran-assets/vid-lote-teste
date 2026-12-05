"""Detecção de rosto (OpenCV) para enquadrar o corte vertical na pessoa."""
import subprocess
from pathlib import Path

import cv2
import numpy as np

from .config import FFMPEG
from .media import CREATE_NO_WINDOW

_cascade = None


def _detector():
    global _cascade
    if _cascade is None:
        _cascade = cv2.CascadeClassifier(str(Path(cv2.data.haarcascades) / "haarcascade_frontalface_default.xml"))
    return _cascade


_profile = None


def _profile_det():
    global _profile
    if _profile is None:
        _profile = cv2.CascadeClassifier(str(Path(cv2.data.haarcascades) / "haarcascade_profileface.xml"))
    return _profile


def _all_faces(img: np.ndarray) -> list[tuple[int, int, int, int]]:
    """Rostos de frente e de perfil (os dois lados), sem caixa repetida."""
    aw = img.shape[1]
    ms = (max(16, aw // 24),) * 2
    boxes = [tuple(map(int, f)) for f in _detector().detectMultiScale(img, 1.1, 5, minSize=ms)]
    boxes += [tuple(map(int, f)) for f in _profile_det().detectMultiScale(img, 1.1, 5, minSize=ms)]
    boxes += [(aw - int(f[0]) - int(f[2]), int(f[1]), int(f[2]), int(f[3]))
              for f in _profile_det().detectMultiScale(cv2.flip(img, 1), 1.1, 5, minSize=ms)]
    keep = []
    for b in sorted(boxes, key=lambda b: -b[2] * b[3]):
        if all(_iou(b, k) < 0.25 for k in keep):
            keep.append(b)
    return keep


def _iou(a, b) -> float:
    x0, y0 = max(a[0], b[0]), max(a[1], b[1])
    x1, y1 = min(a[0] + a[2], b[0] + b[2]), min(a[1] + a[3], b[1] + b[3])
    inter = max(0, x1 - x0) * max(0, y1 - y0)
    return inter / float(a[2] * a[3] + b[2] * b[3] - inter or 1)


def _roupa(bgr: np.ndarray, box) -> np.ndarray | None:
    """Assinatura da roupa logo abaixo do rosto (histograma HSV 8x4), para saber quem é quem."""
    x, y, w, h = box
    H, W = bgr.shape[:2]
    x0, x1 = max(0, int(x - 0.4 * w)), min(W, int(x + 1.4 * w))
    y0, y1 = min(H, int(y + 1.3 * h)), min(H, int(y + 2.8 * h))
    if x1 - x0 < 4 or y1 - y0 < 4:
        return None
    roi = bgr[y0:y1, x0:x1]
    hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
    hs = cv2.calcHist([hsv], [0, 1], None, [8, 4], [0, 180, 0, 256]).flatten()
    v = cv2.calcHist([hsv], [2], None, [4], [0, 256]).flatten()
    g = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
    bordas = float((cv2.Canny(g, 60, 140) > 0).mean())  # listras/estampa
    return np.concatenate([hs / (hs.sum() or 1), v / (v.sum() or 1), [float(g.std()) / 64, bordas * 4]])


def speaker_track(src: Path, width: int, height: int, start: float = 0.0, end: float | None = None,
                  fps: float = 4.0, cancel_event=None, cortes: list | None = None) -> list:
    """Para vídeo com mais de uma pessoa (podcast): todos os rostos a cada 0,5 s com a atividade da boca
    (movimento da boca menos o movimento da cabeça) e a assinatura da roupa.
    Devolve [(t, [(cx, cy, atividade, tamanho, roupa)])]."""
    aw = 640   # rosto de perfil em plano aberto some em resolução menor
    ah = max(2, int(round(height * aw / width / 2)) * 2)
    cmd = [FFMPEG, "-v", "error", "-nostdin"]
    if start > 0:
        cmd += ["-ss", f"{start:.3f}"]
    cmd += ["-i", str(src)]
    if end is not None:
        cmd += ["-t", f"{max(end - start, 0.1):.3f}"]
    cmd += ["-an", "-vf", f"fps={fps:g},scale={aw}:{ah}", "-pix_fmt", "bgr24", "-f", "rawvideo", "-"]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, creationflags=CREATE_NO_WINDOW)
    size = aw * ah * 3
    per = max(1, int(round(fps * 0.5)))  # detecta a cada 0,5 s, mede a boca em todos os quadros
    out, boxes, acts, roupas, prev, i = [], [], [], [], None, 0

    def _fecha(t):
        out.append((t, [((x + w / 2) / aw, (y + h / 2) / ah, a, w / aw, r)
                        for (x, y, w, h), a, r in zip(boxes, acts, roupas)]))

    try:
        while True:
            if cancel_event is not None and cancel_event.is_set():
                break
            buf = proc.stdout.read(size)
            if len(buf) < size:
                break
            bgr = np.frombuffer(buf, dtype=np.uint8).reshape(ah, aw, 3)
            img = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
            if i % per == 0:
                if boxes:
                    _fecha(start + (i - per) / fps)
                boxes = _all_faces(img)
                acts = [0.0] * len(boxes)
                roupas = [_roupa(bgr, b) for b in boxes]
            elif prev is not None and boxes:
                diff = cv2.absdiff(img, prev)
                if float(diff.mean()) >= 18 and cortes is not None:
                    cortes.append(start + i / fps - 0.5 / fps)  # troca de câmera
                if float(diff.mean()) < 18:  # troca de câmera: não conta como fala
                    for k, (x, y, w, h) in enumerate(boxes):
                        my0, my1 = y + int(h * 0.6), min(ah, y + int(h * 1.0))
                        ty0, ty1 = max(0, y), y + int(h * 0.45)
                        x0, x1 = max(0, x + int(w * 0.2)), min(aw, x + int(w * 0.8))
                        if my1 > my0 and ty1 > ty0 and x1 > x0:
                            boca = float(diff[my0:my1, x0:x1].mean())
                            testa = float(diff[ty0:ty1, x0:x1].mean())
                            acts[k] += boca - testa
            prev = img
            i += 1
        if boxes:
            _fecha(start + (i - 1) / fps)
    finally:
        proc.kill()
        proc.wait()
    return out


def speaker_center(track, s: float, e: float, default=(0.5, 0.42), quem=None, tamanho: bool = False):
    """Centro de quem fala no intervalo. quem=(diar, protos) de app/falantes: a voz diz quem fala e a roupa diz
    qual rosto é dele; sem isso (ou se ele não aparece no plano), quem mais mexe a boca; empate = rosto maior."""
    if quem:
        from .falantes import quem_e
        diar, protos = quem
        labs = [l for t, l in diar if s <= t <= e and l >= 0]
        if labs and protos:
            alvo = int(np.bincount(labs).argmax())
            pts = [(f[0], f[1], f[3]) for t, fs in track if s - 0.25 <= t <= e + 0.25 for f in fs
                   if len(f) > 4 and quem_e(f[4], protos) == alvo and 0.1 <= f[0] <= 0.9]   # colado na borda: corta a pessoa
            if pts:
                arr = np.array(pts)
                c = (float(np.median(arr[:, 0])), float(np.median(arr[:, 1])))
                return (*c, float(np.median(arr[:, 2]))) if tamanho else c
            # a roupa de quem fala não bateu, mas a do OUTRO bateu: quem fala é o rosto que sobra
            sobra = []
            for t, fs in track:
                if not s - 0.25 <= t <= e + 0.25:
                    continue
                donos = [quem_e(f[4], protos) if len(f) > 4 else None for f in fs]
                if any(d is not None and d != alvo for d in donos):
                    sobra += [(f[0], f[1], f[3]) for f, d in zip(fs, donos)
                              if d is None and 0.1 <= f[0] <= 0.9 and f[1] <= 0.6]
            if sobra:
                arr = np.array(sobra)
                c = (float(np.median(arr[:, 0])), float(np.median(arr[:, 1])))
                return (*c, float(np.median(arr[:, 2]))) if tamanho else c
    amostras = [fs for t, fs in track if s - 0.25 <= t <= e + 0.25] or [fs for _, fs in track]
    bins = {}
    for fs in amostras:
        for cx, cy, a, w, *_ in fs:
            if not 0.1 <= cx <= 0.9:   # rosto colado na borda da imagem: o corte deixaria a pessoa pela metade
                continue
            b = int(cx / 0.12)
            d = bins.setdefault(b, {"a": 0.0, "n": 0, "w": 0.0, "pts": []})
            d["a"] += max(0.0, a)
            d["n"] += 1
            d["w"] = max(d["w"], w)
            d["pts"].append((cx, cy, w))
    if not bins:
        return (*default, 0.0) if tamanho else default
    best = max(bins.values(), key=lambda d: (d["a"] + 0.02 * d["n"], d["w"]))
    arr = np.array(best["pts"])
    c = (float(np.median(arr[:, 0])), float(np.median(arr[:, 1])))
    return (*c, float(np.median(arr[:, 2]))) if tamanho else c


def face_track(src: Path, width: int, height: int, start: float = 0.0, end: float | None = None,
               step: float = 0.5, cancel_event=None) -> list[tuple[float, float, float]]:
    """Devolve [(tempo, cx, cy)] com o centro do maior rosto (0..1) a cada `step` segundos."""
    aw = 320
    ah = max(2, int(round(height * aw / width / 2)) * 2)
    # só quadros-chave: ~11x mais rápido em vídeo 4K de celular, e o filtro fps mantém o ritmo das amostras
    cmd = [FFMPEG, "-v", "error", "-nostdin", "-skip_frame", "nokey"]
    if start > 0:
        cmd += ["-ss", f"{start:.3f}"]
    cmd += ["-i", str(src)]
    if end is not None:
        cmd += ["-t", f"{max(end - start, 0.1):.3f}"]
    cmd += ["-an", "-vf", f"fps={1 / step:.4f},scale={aw}:{ah},format=gray", "-f", "rawvideo", "-"]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, creationflags=CREATE_NO_WINDOW)
    frame_size = aw * ah
    det = _detector()
    track = []
    i = 0
    try:
        while True:
            if cancel_event is not None and cancel_event.is_set():
                break
            buf = proc.stdout.read(frame_size)
            if len(buf) < frame_size:
                break
            img = np.frombuffer(buf, dtype=np.uint8).reshape(ah, aw)
            faces = det.detectMultiScale(img, scaleFactor=1.1, minNeighbors=5, minSize=(max(16, aw // 20),) * 2)
            if len(faces):
                x, y, w, h = max(faces, key=lambda f: f[2] * f[3])
                track.append((start + i * step, (x + w / 2) / aw, (y + h / 2) / ah))
            i += 1
    finally:
        proc.kill()
        proc.wait()
    return track


def center_for(track, s: float, e: float, default=(0.5, 0.42)) -> tuple[float, float]:
    """Centro mediano do rosto num intervalo; cai no global e depois no padrão."""
    pts = [(cx, cy) for t, cx, cy in track if s - 0.25 <= t <= e + 0.25]
    if not pts:
        pts = [(cx, cy) for _, cx, cy in track]
    if not pts:
        return default
    arr = np.array(pts)
    return float(np.median(arr[:, 0])), float(np.median(arr[:, 1]))
