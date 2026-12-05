"""Biblioteca de apoio (b-roll): imagens e vídeos do dono que o app encaixa nos momentos da fala.

- O dono arrasta os arquivos (ou cola/escolhe uma pasta com o vídeo + os assets).
- Cada asset tem uma etiqueta (por padrão, o nome do arquivo). Quando a fala cita a etiqueta, o asset cobre a tela
  naquele instante (fundo desfocado, nunca corta) e a voz continua. A legenda fica por cima.
- Nada é apagado: os arquivos do dono ficam onde estão; o app guarda cópias em uploads/<id>/apoio/.
"""
import re
import shutil
import unicodedata
from pathlib import Path

from . import media, store
from .config import IMAGE_EXT, UPLOADS, VIDEO_EXT

MAX_EVENTOS = 40          # limite por render (cada encaixe é uma entrada do ffmpeg)
DUR_IMAGEM = 2.4          # imagem fica 2,4 s (regra do dono: no máx. 5 s, padrão 3-4 s)
DUR_VIDEO = 2.0           # filmagem de banco: no máximo 2 s na tela (dono 04/12/26)
ESPACO = 2.6              # dinâmico: no mínimo 2,6 s entre o começo de um encaixe e o do próximo
FOLGA = 0.4               # respiro sem apoio depois de cada encaixe
REPETIR = 20.0            # o mesmo asset não repete antes de 20 s
INICIO_MIN = 0.6

# palavras de nome de arquivo que não dizem nada sobre o assunto
SEM_ASSUNTO = {"video", "videos", "imagem", "imagens", "foto", "fotos", "img", "clip", "clipe", "final", "copia", "copy",
               "stock", "pexels", "shutterstock", "freepik", "download", "screenshot", "captura", "tela", "novo", "nova",
               "para", "com", "uma", "uns", "das", "dos", "sem", "mais", "mp4", "jpg", "png"}


def _pasta(uid: str) -> Path:
    return UPLOADS / uid / "apoio"


def _reg(uid: str) -> Path:
    return UPLOADS / uid / "apoio.json"


def listar(uid: str) -> list:
    return store.read_json(_reg(uid), []) or []


def caminho(uid: str, a: dict) -> Path:
    return _pasta(uid) / a["arquivo"]


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode()
    return s.lower()


def _radical(w: str) -> str:
    return w[:-1] if len(w) > 3 and w.endswith("s") else w


def _palavras(texto: str) -> list[str]:
    return [_radical(w) for w in re.findall(r"[a-z]+", _norm(texto))]


def etiqueta_padrao(nome: str) -> str:
    """cigarro_01.mp4 -> 'cigarro'; 'Dinheiro na mesa.png' -> 'dinheiro mesa'."""
    base = Path(nome).stem
    ws = [w for w in re.findall(r"[a-zA-ZÀ-ÿ]+", base.replace("_", " ").replace("-", " "))]
    keep = [w.lower() for w in ws if len(w) >= 3 and _norm(w) not in SEM_ASSUNTO]
    return ", ".join(keep) if keep else ""


def _tokens_etiqueta(et: str) -> list[str]:
    out = []
    for w in _palavras(et.replace(",", " ")):
        if len(w) >= 4 and w not in SEM_ASSUNTO:
            out.append(w)
    return out


def _casa(a: str, b: str) -> bool:
    if a == b:
        return True
    n = min(len(a), len(b))
    if n < 6:
        return False
    k = 0
    while k < n and a[k] == b[k]:
        k += 1
    return k >= max(5, n - 1)   # treinar / treino


def tipo_de(ext: str) -> str | None:
    ext = ext.lower()
    if ext in IMAGE_EXT:
        return "imagem"
    if ext in VIDEO_EXT:
        return "video"
    return None


def registrar(uid: str, arquivo: Path, nome_original: str) -> dict:
    """Lê um arquivo já copiado para uploads/<id>/apoio/ e o põe na biblioteca."""
    tipo = tipo_de(arquivo.suffix)
    if not tipo:
        arquivo.unlink(missing_ok=True)
        raise media.MediaError("Aceito imagem (PNG, JPG, WEBP) ou vídeo (MP4, MOV, MKV, M4V, WEBM, AVI).")
    try:
        info = media.probe(arquivo)
    except media.MediaError:
        arquivo.unlink(missing_ok=True)
        raise
    if not info.get("has_video") or not info.get("width"):
        arquivo.unlink(missing_ok=True)
        raise media.MediaError("Esse arquivo não tem imagem.")
    aid = arquivo.stem
    media.thumbnail(arquivo, _pasta(uid) / f"{aid}.jpg", at=0.0 if tipo == "imagem" else min(0.8, info["duration"] / 2),
                    width=240)
    item = {"id": aid, "nome": nome_original, "etiqueta": etiqueta_padrao(nome_original), "tipo": tipo,
            "duracao": round(info["duration"], 2) if tipo == "video" else 0.0,
            "w": info["width"], "h": info["height"], "arquivo": arquivo.name}
    store.update_json(_reg(uid), lambda d: (d or []) + [item], [])
    return item


def importar_arquivo(uid: str, origem: Path) -> dict:
    """Copia um arquivo do dono para a biblioteca do projeto (o original não é tocado)."""
    aid = store.new_id()
    dst = _pasta(uid) / f"{aid}{origem.suffix.lower()}"
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(origem, dst)
    return registrar(uid, dst, origem.name)


def etiquetar(uid: str, aid: str, etiqueta: str) -> dict | None:
    achado = {}

    def f(d):
        for a in d or []:
            if a["id"] == aid:
                a["etiqueta"] = str(etiqueta or "")[:120]
                achado.update(a)
        return d
    store.update_json(_reg(uid), f, [])
    return achado or None


def remover(uid: str, aid: str) -> bool:
    """Tira da biblioteca. O arquivo copiado fica na pasta (nada é apagado)."""
    achou = []

    def f(d):
        keep = [a for a in (d or []) if a["id"] != aid]
        achou.append(len(keep) != len(d or []))
        return keep
    store.update_json(_reg(uid), f, [])
    return bool(achou and achou[0])


def escanear_pasta(raiz: Path, principal: str | None = None) -> dict:
    """Pasta do dono com o vídeo + os assets. O vídeo principal é o mais longo; se houver dois longos parecidos,
    devolve `escolher` para o dono dizer qual é."""
    imgs, vids = [], []
    for p in sorted(raiz.rglob("*")):
        if not p.is_file() or len(p.relative_to(raiz).parts) > 3:
            continue
        t = tipo_de(p.suffix)
        if t == "imagem":
            imgs.append(p)
        elif t == "video":
            try:
                d = media.probe(p).get("duration", 0.0)
            except media.MediaError:
                continue
            vids.append((d, p))
    vids.sort(key=lambda x: -x[0])
    if not vids:
        raise media.MediaError("Não achei nenhum vídeo nessa pasta.")
    pri = None
    if principal:
        pri = next((p for _, p in vids if p.name == principal), None)
    if pri is None:
        if len(vids) == 1 or vids[0][0] >= 2.5 * vids[1][0]:
            pri = vids[0][1]
        else:
            return {"escolher": [{"nome": p.name, "duracao": round(d, 1)} for d, p in vids[:6]]}
    assets = imgs + [p for _, p in vids if p != pri]
    return {"principal": pri, "assets": assets}


def encaixar(words: list[dict], assets: list[dict], total: float, estilo: dict | None = None) -> list[dict]:
    """Liga cada asset ao instante em que a fala cita a etiqueta. `words` no tempo do vídeo final.
    Devolve [{asset, t0, t1, palavra}]. Asset que a fala nunca cita não entra (nada aleatório)."""
    est = estilo or {}
    espaco = float(est.get("espaco", ESPACO))
    d_img = float(est.get("dur_imagem", DUR_IMAGEM))
    d_vid = float(est.get("dur_video", DUR_VIDEO))
    chaves = [(a, _tokens_etiqueta(a.get("etiqueta") or "")) for a in assets]
    chaves = [(a, t) for a, t in chaves if t]
    eventos, livre, ultimo = [], 0.0, {}
    for w in words:
        if len(eventos) >= MAX_EVENTOS:
            break
        t = float(w["s"])
        if t < max(livre, INICIO_MIN):
            continue
        ws = _palavras(w["w"])
        if not ws or len(ws[0]) < 4:
            continue
        hit = None
        for a, toks in chaves:
            if t - ultimo.get(a["id"], -999) < REPETIR:
                continue
            if any(_casa(x, y) for x in toks for y in ws):
                hit = a
                break
        if not hit:
            continue
        d = d_img if hit["tipo"] == "imagem" else min(d_vid, hit.get("duracao") or d_vid)
        d = min(d, total - t - 0.05)
        if d < 0.9:
            continue
        eventos.append({"asset": hit, "t0": round(t, 3), "t1": round(t + d, 3), "palavra": w["w"]})
        ultimo[hit["id"]] = t
        livre = max(t + espaco, t + d + FOLGA)
    return eventos


def aplicar(f: list, entradas: list, idx: int, v: str, eventos: list, uid: str, W: int, H: int, fps: float,
            pb: bool = False, cobrir: bool = True) -> tuple[str, int]:
    """Acrescenta os encaixes ao filtro do ffmpeg. Cada asset vira um quadro W×H (fundo desfocado + asset inteiro),
    entra em t0 e sai em t1, por cima da imagem e por baixo da legenda. A voz não muda."""
    for i, ev in enumerate(eventos):
        a, t0, t1 = ev["asset"], ev["t0"], ev["t1"]
        d = t1 - t0
        p = str(caminho(uid, a))
        if a["tipo"] == "imagem":
            entradas += ["-loop", "1", "-framerate", f"{fps:g}", "-t", f"{d + 0.1:.3f}", "-i", p]
        else:
            entradas += ["-t", f"{d + 0.1:.3f}", "-i", p]
        k, idx = idx, idx + 1
        n = f"ap{i}"
        gray = ",hue=s=0" if pb else ""
        if cobrir:   # b-roll preenche o quadro todo (como na referência do Flávio); corte só nas bordas
            f.append(f"[{k}:v]fps={fps:g},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},setsar=1{gray}[{n}c]")
        else:        # inteiro no meio, com fundo desfocado
            f.append(f"[{k}:v]fps={fps:g},split[{n}a][{n}b]")
            f.append(f"[{n}a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=30:5[{n}bg]")
            f.append(f"[{n}b]scale={W}:{H}:force_original_aspect_ratio=decrease[{n}fg]")
            f.append(f"[{n}bg][{n}fg]overlay=(W-w)/2:(H-h)/2,setsar=1{gray}[{n}c]")
        cur = f"{n}c"
        if a["tipo"] == "imagem":   # zoom bem lento na imagem parada (nada de movimento rápido)
            frames = max(2, int(d * fps))
            f.append(f"[{cur}]scale={W * 2}:{H * 2}:flags=bicubic,zoompan=z='1+0.05*on/{frames}':x='iw/2-(iw/zoom/2)'"
                     f":y='ih/2-(ih/zoom/2)':d=1:s={W}x{H}:fps={fps:g},setsar=1[{n}z]")
            cur = f"{n}z"
        f.append(f"[{cur}]setpts=PTS-STARTPTS+{t0:.3f}/TB[{n}t]")
        nv = f"vap{i}"
        f.append(f"[{v}][{n}t]overlay=0:0:enable='between(t,{t0:.3f},{t1:.3f})':eof_action=pass[{nv}]")
        v = nv
    return v, idx
