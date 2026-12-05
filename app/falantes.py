"""Quem está falando (podcast com 2 pessoas), tudo local.

1. Áudio: separa as vozes em 2 grupos (MFCC por janela de 1,5 s + mistura gaussiana) -> rótulo 0/1 a cada 0,5 s.
2. Imagem: cada rosto ganha uma "identidade" pela cor da roupa logo abaixo dele (funciona mesmo quando a
   câmera troca de plano e a pessoa muda de lugar na tela).
3. Liga voz -> pessoa pelo movimento da boca somado no vídeo todo.
"""
import wave

import numpy as np

HOP = 0.5   # passo dos rótulos (s)
WIN = 1.5   # janela de voz (s)
# modelo de voz gratuito (WeSpeaker ResNet34, VoxCeleb, ONNX, licença Apache-2.0), baixado em 04/12/26
from pathlib import Path as _P
MODELO_VOZ = _P(__file__).resolve().parent.parent / "ferramentas" / "modelos" / "voz_resnet34.onnx"
_sessao = None
_CENTROS = {}   # wav -> {voz: centro da voz}


def _fbank(sig: np.ndarray, sr: int) -> np.ndarray:
    """Fbank de 80 bandas no padrão Kaldi (25 ms / 10 ms), igual ao treino do WeSpeaker."""
    x = sig * 32768.0
    win, hop, n_fft = int(sr * 0.025), int(sr * 0.01), 512
    n = 1 + (len(x) - win) // hop
    if n <= 0:
        return np.zeros((0, 80), dtype=np.float32)
    idx = np.arange(win)[None, :] + hop * np.arange(n)[:, None]
    fr = x[idx].astype(np.float64)
    fr = fr - fr.mean(1, keepdims=True)
    fr = np.concatenate([fr[:, :1], fr[:, 1:] - 0.97 * fr[:, :-1]], axis=1)
    fr = fr * (np.hanning(win + 2)[1:-1] ** 0.85)        # janela "povey"
    spec = np.abs(np.fft.rfft(fr, n_fft)) ** 2
    mel = lambda f: 1127 * np.log(1 + f / 700)
    fmax = sr / 2
    mpts = np.linspace(mel(20), mel(fmax), 82)
    freqs = np.arange(n_fft // 2 + 1) * sr / n_fft
    mf = mel(freqs)
    fb = np.zeros((80, len(freqs)))
    for i in range(80):
        l, c, r = mpts[i], mpts[i + 1], mpts[i + 2]
        fb[i] = np.clip(np.minimum((mf - l) / (c - l), (r - mf) / (r - c)), 0, None)
    f = np.log(np.maximum(spec @ fb.T, 1.19e-7))
    return f.astype(np.float32)


def _emb(feats: np.ndarray) -> np.ndarray:
    global _sessao
    if _sessao is None:
        import onnxruntime as ort
        op = ort.SessionOptions()
        op.intra_op_num_threads = 4   # PC nunca a 100%
        _sessao = ort.InferenceSession(str(MODELO_VOZ), op, providers=["CPUExecutionProvider"])
    f = feats - feats.mean(0, keepdims=True)
    e = _sessao.run(None, {"feats": f[None].astype(np.float32)})[0][0]
    return e / (np.linalg.norm(e) + 1e-9)


def diarizar_voz(wav_path, start: float = 0.0, end: float | None = None) -> list[tuple[float, int]]:
    """Separa 2 vozes pela "impressão digital" da voz (modelo WeSpeaker), janela de 1,5 s a cada 0,5 s."""
    from sklearn.cluster import AgglomerativeClustering
    with wave.open(str(wav_path), "rb") as w:
        sr = w.getframerate()
        w.setpos(int(start * sr))
        n = (int((end - start) * sr) if end else w.getnframes() - int(start * sr))
        sig = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768.0
    fb = _fbank(sig, sr)
    _, en = _mfcc(sig, sr)
    m = min(len(fb), len(en))
    if m < 300:
        return []
    fb, en = fb[:m], en[:m]
    voiced = en > np.percentile(en, 35)
    fpw, fph = int(WIN / 0.01), int(HOP / 0.01)
    feats, times = [], []
    for i in range(0, m - fpw, fph):
        v = voiced[i:i + fpw]
        feats.append(None if v.mean() < 0.4 else _emb(fb[i:i + fpw][v]))
        times.append(start + (i + fpw / 2) * 0.01)
    X = np.array([f for f in feats if f is not None])
    if len(X) < 20:
        return []
    lab_all = AgglomerativeClustering(2, metric="cosine", linkage="average").fit_predict(X)
    # uma voz só: os dois grupos ficam quase iguais (cosseno dos centros alto) -> tudo é a mesma pessoa
    c0, c1 = X[lab_all == 0].mean(0), X[lab_all == 1].mean(0)
    cos = float(c0 @ c1 / (np.linalg.norm(c0) * np.linalg.norm(c1) + 1e-9))
    if cos > 0.86 or min(np.bincount(lab_all, minlength=2)) < 4:
        lab_all = np.zeros(len(X), dtype=int)
    _CENTROS[str(wav_path)] = {int(c): X[lab_all == c].mean(0).tolist() for c in set(lab_all.tolist())}
    lab = iter(lab_all)
    out = [(t, int(next(lab)) if f is not None else -1) for t, f in zip(times, feats)]
    arr = np.array([l for _, l in out])
    sm = arr.copy()
    for i in range(len(arr)):   # suaviza: maioria em 5 janelas (2,5 s)
        w_ = arr[max(0, i - 2):i + 3]
        w_ = w_[w_ >= 0]
        if len(w_) and arr[i] >= 0:
            sm[i] = np.bincount(w_).argmax()
    return [(t, int(l)) for (t, _), l in zip(out, sm)]


def _mfcc(sig: np.ndarray, sr: int) -> tuple[np.ndarray, np.ndarray]:
    n_fft, hop = 512, int(sr * 0.01)
    win = int(sr * 0.025)
    n = 1 + (len(sig) - win) // hop
    if n <= 0:
        return np.zeros((0, 13)), np.zeros(0)
    idx = np.arange(win)[None, :] + hop * np.arange(n)[:, None]
    frames = sig[idx] * np.hamming(win)
    spec = np.abs(np.fft.rfft(frames, n_fft)) ** 2
    energy = 10 * np.log10(spec.sum(1) + 1e-10)
    mel = lambda f: 2595 * np.log10(1 + f / 700)
    imel = lambda m: 700 * (10 ** (m / 2595) - 1)
    pts = imel(np.linspace(mel(60), mel(sr / 2 - 200), 28))
    bins = np.floor((n_fft + 1) * pts / sr).astype(int)
    fb = np.zeros((26, n_fft // 2 + 1))
    for i in range(26):
        a, b, c = bins[i], bins[i + 1], bins[i + 2]
        fb[i, a:b] = (np.arange(a, b) - a) / max(1, b - a)
        fb[i, b:c] = (c - np.arange(b, c)) / max(1, c - b)
    logmel = np.log(spec @ fb.T + 1e-10)
    k = np.arange(26)
    dct = np.cos(np.pi / 26 * (k[None, :] + 0.5) * np.arange(13)[:, None])
    return logmel @ dct.T, energy


def diarizar(wav_path, start: float = 0.0, end: float | None = None) -> list[tuple[float, int]]:
    """[(tempo, 0|1)] a cada 0,5 s com fala; sem fala = -1. Usa o modelo de voz (WeSpeaker) quando existe."""
    if MODELO_VOZ.exists():
        try:
            r = diarizar_voz(wav_path, start, end)
            if r:
                return r
        except Exception:
            pass
    return diarizar_mfcc(wav_path, start, end)


def diarizar_mfcc(wav_path, start: float = 0.0, end: float | None = None) -> list[tuple[float, int]]:
    """Versão antiga (MFCC + mistura gaussiana): errava com duas vozes masculinas parecidas (04/12/26)."""
    from sklearn.mixture import GaussianMixture
    with wave.open(str(wav_path), "rb") as w:
        sr = w.getframerate()
        w.setpos(int(start * sr))
        n = (int((end - start) * sr) if end else w.getnframes() - int(start * sr))
        sig = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768.0
    cc, en = _mfcc(sig, sr)
    if len(cc) < 300:
        return []
    voiced = en > np.percentile(en, 35)
    feats, times = [], []
    fpw, fph = int(WIN / 0.01), int(HOP / 0.01)
    for i in range(0, len(cc) - fpw, fph):
        v = voiced[i:i + fpw]
        if v.mean() < 0.4:
            feats.append(None)
        else:
            c = cc[i:i + fpw][v][:, 1:]
            feats.append(np.concatenate([c.mean(0), c.std(0)]))
        times.append(start + (i + fpw / 2) * 0.01)
    X = np.array([f for f in feats if f is not None])
    if len(X) < 20:
        return []
    mu, sd = X.mean(0), X.std(0) + 1e-6
    gm = GaussianMixture(2, covariance_type="diag", random_state=0, n_init=3).fit((X - mu) / sd)
    lab = iter(gm.predict((X - mu) / sd))
    out = [(t, int(next(lab)) if f is not None else -1) for t, f in zip(times, feats)]
    # suaviza: maioria em 5 janelas (2,5 s)
    arr = np.array([l for _, l in out])
    sm = arr.copy()
    for i in range(len(arr)):
        w = arr[max(0, i - 2):i + 3]
        w = w[w >= 0]
        if len(w) and arr[i] >= 0:
            sm[i] = np.bincount(w).argmax()
    return [(t, int(l)) for (t, _), l in zip(out, sm)]


def identidades(track) -> dict:
    """Agrupa os rostos em 2 pessoas pela cor da roupa. Devolve {(i_amostra, i_rosto): id}."""
    from sklearn.cluster import KMeans
    chaves, H = [], []
    for i, (_, fs) in enumerate(track):
        for j, f in enumerate(fs):
            if len(f) > 4 and f[4] is not None:
                chaves.append((i, j))
                H.append(f[4])
    if len(H) < 10:
        return {}
    km = KMeans(2, n_init=5, random_state=0).fit(np.array(H))
    return {k: int(l) for k, l in zip(chaves, km.labels_)}


def ligar(track, ids: dict, diar) -> dict:
    """Voz (0/1) -> pessoa (id 0/1) pelo movimento da boca enquanto cada voz fala."""
    if not ids or not diar:
        return {}
    dt = np.array([t for t, _ in diar])
    dl = np.array([l for _, l in diar])
    M = np.zeros((2, 2))      # movimento da boca
    S = np.zeros((2, 2))      # plano solo: o câmera mostra quem fala (sinal mais forte em podcast)
    for i, (t, fs) in enumerate(track):
        k = int(np.argmin(np.abs(dt - t)))
        if abs(dt[k] - t) > 0.6 or dl[k] < 0:
            continue
        for j, f in enumerate(fs):
            p = ids.get((i, j))
            if p is not None:
                M[dl[k], p] += max(0.0, f[2])
        if len(fs) == 1 and 0.3 <= fs[0][0] <= 0.7 and ids.get((i, 0)) is not None:  # rosto sozinho no meio = plano solo
            S[dl[k], ids[(i, 0)]] += 1
    if S.sum() >= 8 and abs((S[0, 0] + S[1, 1]) - (S[0, 1] + S[1, 0])) >= 0.2 * S.sum():
        M = S
    if M.sum() == 0:
        return {}
    return {0: 0, 1: 1} if M[0, 0] + M[1, 1] >= M[0, 1] + M[1, 0] else {0: 1, 1: 0}


def prototipos(src, width: int, height: int, diar, cancel_event=None) -> dict:
    """Roupa de cada voz, aprendida nos planos solo do vídeo inteiro (1 quadro/s): no plano solo o câmera
    mostra quem fala. Devolve {voz: histograma} ou {} se não der para separar."""
    import subprocess
    import cv2
    from .config import FFMPEG
    from .faces import _all_faces, _roupa
    from .media import CREATE_NO_WINDOW
    if not diar:
        return {}
    aw = 384
    ah = max(2, int(round(height * aw / width / 2)) * 2)
    # vídeo curto (corte de 1 min) tem poucos planos solo: olha mais quadros por segundo
    dur = max(1.0, float(diar[-1][0]) if diar else 60.0)
    fps = 1.0 if dur > 600 else min(4.0, max(1.0, 240.0 / dur))
    cmd = [FFMPEG, "-v", "error", "-nostdin", "-i", str(src), "-an", "-vf", f"fps={fps:g},scale={aw}:{ah}",
           "-pix_fmt", "bgr24", "-f", "rawvideo", "-"]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, creationflags=CREATE_NO_WINDOW)
    dt = np.array([t for t, _ in diar])
    dl = np.array([l for _, l in diar])
    H = {0: [], 1: []}
    t = 0.5 / fps
    try:
        while True:
            if cancel_event is not None and cancel_event.is_set():
                break
            buf = proc.stdout.read(aw * ah * 3)
            if len(buf) < aw * ah * 3:
                break
            bgr = np.frombuffer(buf, dtype=np.uint8).reshape(ah, aw, 3)
            fs = _all_faces(cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY))
            if len(fs) == 1:
                x, y, w, h = fs[0]
                k = int(np.argmin(np.abs(dt - t)))
                if 0.3 <= (x + w / 2) / aw <= 0.7 and w / aw >= 0.11 and abs(dt[k] - t) < 0.6 and dl[k] >= 0:
                    r = _roupa(bgr, fs[0])
                    if r is not None:
                        H[int(dl[k])].append(r)
            t += 1.0 / fps
    finally:
        proc.kill()
        proc.wait()
    from sklearn.cluster import KMeans
    X = np.array(H[0] + H[1])
    voz = np.array([0] * len(H[0]) + [1] * len(H[1]))
    if len(X) < 12:
        return {}
    mu, sd = X.mean(0), X.std(0) + 1e-6
    km = KMeans(2, n_init=10, random_state=0).fit((X - mu) / sd)
    mapa = {}
    for c in (0, 1):
        v = voz[km.labels_ == c]
        if len(v) < 5:
            return {}
        share = np.bincount(v, minlength=2) / len(v)
        mapa[c] = (int(share.argmax()), float(share.max()))
    if mapa[0][0] == mapa[1][0] or min(mapa[0][1], mapa[1][1]) < 0.55:  # não separou as pessoas pela voz
        return {}
    return {"mu": mu.tolist(), "sd": sd.tolist(),
            "centros": {str(mapa[c][0]): km.cluster_centers_[c].tolist() for c in (0, 1)}}


def quem_e(roupa, protos: dict):
    """Voz (0/1) dona desta roupa, ou None se não der para dizer."""
    if roupa is None or not protos:
        return None
    x = (np.array(roupa) - np.array(protos["mu"])) / np.array(protos["sd"])
    d = {int(l): float(np.linalg.norm(x - np.array(c))) for l, c in protos["centros"].items()}
    a, b = sorted(d, key=d.get)
    return a if d[b] - d[a] > 0.15 * d[b] else None



# ---------------------------------------------------------------- pessoas já conhecidas (voz + roupa)
def _arquivo_pessoas():
    from .config import DATA
    return DATA / "pessoas.json"


def protos_com_memoria(wav_path, src, width: int, height: int, diar, cancel_event=None) -> dict:
    """Aprende quem é quem pelos planos solo; se o vídeo não tem plano solo (corte curto, câmera única),
    reconhece pela VOZ as pessoas que já apareceram em outro vídeo e usa a roupa guardada delas."""
    from . import store
    pr = prototipos(src, width, height, diar, cancel_event)
    centros = _CENTROS.get(str(wav_path)) or {}
    arq = _arquivo_pessoas()
    pessoas = store.read_json(arq, []) or []
    if pr and centros:   # aprendeu: guarda/atualiza as pessoas
        mu, sd = np.array(pr["mu"]), np.array(pr["sd"])
        for voz, c in pr["centros"].items():
            emb = centros.get(int(voz))
            if emb is None:
                continue
            roupa = (mu + sd * np.array(c)).tolist()
            e = np.array(emb) / (np.linalg.norm(emb) + 1e-9)
            best = max(pessoas, key=lambda p: float(np.dot(e, p["voz"])), default=None)
            if best is not None and float(np.dot(e, best["voz"])) > 0.7:
                n = best.get("n", 1)
                v = (np.array(best["voz"]) * n + e) / (n + 1)
                best["voz"] = (v / np.linalg.norm(v)).tolist()
                best["roupa"] = ((np.array(best["roupa"]) * n + np.array(roupa)) / (n + 1)).tolist()
                best["n"] = n + 1
            else:
                pessoas.append({"voz": e.tolist(), "roupa": roupa, "n": 1})
        store.write_json(arq, pessoas[-50:])
        return pr
    if pr or not centros or not pessoas:
        return pr
    # reconhece: cada voz deste vídeo -> a pessoa conhecida com a voz mais parecida
    par = {}
    for voz, emb in centros.items():
        e = np.array(emb) / (np.linalg.norm(emb) + 1e-9)
        sims = [float(np.dot(e, p["voz"])) for p in pessoas]
        k = int(np.argmax(sims))
        if sims[k] > 0.55:
            par[voz] = k
    if len(par) < 2 or len(set(par.values())) < 2:
        return {}
    R = np.array([pessoas[k]["roupa"] for k in par.values()])
    mu, sd = R.mean(0), np.abs(R[0] - R[1]) / 2 + 1e-3
    return {"mu": mu.tolist(), "sd": sd.tolist(), "origem": "memoria",
            "centros": {str(v): ((np.array(pessoas[k]["roupa"]) - mu) / sd).tolist() for v, k in par.items()}}
