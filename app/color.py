"""Ajustes de cor manuais (mesmos controles do painel Ajuste do CapCut) convertidos em filtros do ffmpeg.

As escalas seguem o CapCut: a maioria vai de -50 a 50; nitidez, brilho do efeito, partículas e fade vão de 0 a 100.
É uma aproximação: os números do CapCut não são publicados, então o mesmo valor pode dar um resultado um pouco diferente.
"""
import math

BASICO = {
    # chave: (mínimo, máximo)
    "temperatura": (-50, 50),
    "matiz": (-50, 50),
    "saturacao": (-50, 50),
    "exposicao": (-50, 50),
    "contraste": (-50, 50),
    "destacar": (-50, 50),
    "sombra": (-50, 50),
    "brancos": (-50, 50),
    "pretos": (-50, 50),
    "brilho": (-50, 50),
    "nitidez": (0, 100),
    "brilho_efeito": (0, 100),
    "particulas": (0, 100),
    "fade": (0, 100),
    "vinheta": (-50, 50),
}
CORES = ["vermelho", "laranja", "amarelo", "verde", "ciano", "azul", "roxo", "magenta"]
# faixas do filtro huesaturation (laranja e roxo não existem nele: usam as duas cores vizinhas)
FLAGS = {"vermelho": "r", "laranja": "r+y", "amarelo": "y", "verde": "g", "ciano": "c", "azul": "b",
         "roxo": "b+m", "magenta": "m"}

DEFAULT = {"ativo": False, **{k: 0 for k in BASICO}, "hsl": {c: {"h": 0, "s": 0, "l": 0} for c in CORES}}


def _num(v, lo, hi):
    try:
        return max(lo, min(hi, float(v)))
    except (TypeError, ValueError):
        return 0.0


def normalize(c: dict | None) -> dict:
    c = c or {}
    out = {"ativo": bool(c.get("ativo"))}
    for k, (lo, hi) in BASICO.items():
        out[k] = _num(c.get(k, 0), lo, hi)
    hsl = c.get("hsl") or {}
    out["hsl"] = {cor: {x: _num((hsl.get(cor) or {}).get(x, 0), -50, 50) for x in ("h", "s", "l")} for cor in CORES}
    return out


def has_effect(c: dict) -> bool:
    c = normalize(c)
    return c["ativo"] and (any(c[k] for k in BASICO) or any(v for cor in c["hsl"].values() for v in cor.values()))


def _curve(c) -> str | None:
    """Curva de tons: exposição, destacar, sombra, brancos, pretos e fade."""
    n = lambda k: c[k] / 50.0  # noqa: E731
    if not any(c[k] for k in ("exposicao", "destacar", "sombra", "brancos", "pretos", "fade")):
        return None
    gain = 2 ** (n("exposicao") * 1.0)
    bump = lambda x, mu, sig: math.exp(-((x - mu) ** 2) / (2 * sig * sig))  # noqa: E731
    pts, last = [], 0.0
    for i in range(11):
        x = i / 10
        y = x * gain
        y += 0.12 * n("destacar") * bump(x, 0.75, 0.15)
        y += 0.12 * n("sombra") * bump(x, 0.25, 0.15)
        y += 0.10 * n("brancos") * bump(x, 1.0, 0.12)
        y += 0.10 * n("pretos") * bump(x, 0.0, 0.12)
        fade = c["fade"] / 100.0
        y = y * (1 - 0.18 * fade) + 0.18 * fade
        y = max(0.0, min(1.0, y))
        y = max(y, last)  # curva sempre subindo
        last = y
        pts.append(f"{x:.2f}/{y:.4f}")
    return "curves=master='" + " ".join(pts) + "'"


def build_filter(c: dict | None) -> str:
    """Cadeia de filtros do ffmpeg (texto vazio quando não há ajuste)."""
    if not c:
        return ""
    c = normalize(c)
    if not has_effect(c):
        return ""
    n = lambda k: c[k] / 50.0  # noqa: E731
    f = []
    if c["temperatura"] or c["matiz"]:
        t, m = n("temperatura"), n("matiz")
        f.append(f"colorbalance=rs={0.06 * t:.3f}:rm={0.12 * t:.3f}:rh={0.06 * t:.3f}"
                 f":bs={-0.06 * t:.3f}:bm={-0.12 * t:.3f}:bh={-0.06 * t:.3f}"
                 f":gm={-0.12 * m:.3f}")
    curva = _curve(c)
    if curva:
        f.append(curva)
    if c["contraste"] or c["saturacao"] or c["brilho"]:
        f.append(f"eq=contrast={1 + 0.4 * n('contraste'):.3f}:saturation={1 + 0.8 * n('saturacao'):.3f}"
                 f":brightness={0.12 * n('brilho'):.3f}")
    for cor in CORES:
        h, s, l_ = (c["hsl"][cor][x] / 50.0 for x in ("h", "s", "l"))
        if h or s or l_:
            f.append(f"huesaturation=hue={30 * h:.2f}:saturation={0.6 * s:.3f}:intensity={0.3 * l_:.3f}"
                     f":colors={FLAGS[cor]}")
    if c["nitidez"]:
        f.append(f"unsharp=5:5:{1.2 * c['nitidez'] / 100:.3f}:5:5:0")
    if c["particulas"]:
        f.append(f"noise=alls={round(c['particulas'] * 0.25)}:allf=t")
    if c["vinheta"]:
        v = n("vinheta")
        f.append(f"vignette=angle={abs(v) * math.pi / 4:.4f}" + (":mode=backward" if v < 0 else ""))
    chain = ",".join(f)
    if c["brilho_efeito"]:
        # brilho suave (glow): mistura uma cópia desfocada em modo "tela"
        op = 0.45 * c["brilho_efeito"] / 100
        chain = (chain + "," if chain else "") + (
            f"split[cgA][cgB];[cgB]gblur=sigma=18[cgG];[cgA][cgG]blend=all_mode=screen:all_opacity={op:.3f}")
    return chain
