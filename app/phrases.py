"""Frase em lote: camada de texto (PNG transparente) nos estilos reto, serifado e olho de peixe."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from .config import FONTS, REELS_MAX_FPS, REELS_WIDTH

STYLES = ("reto", "serifado", "olho_de_peixe")

# fonte, eixos variáveis (None = fonte estática), tamanho (fração da largura), centro vertical (fração da altura),
# largura máxima do bloco (fração da largura), brilho (glow) e contorno e sombra padrão; a cor está em COLORS. O olho de peixe segue o
# REF.mp4 do dono (VD 4): bloco estreito (~0,5 da largura), lilás, na parte de baixo. O serifado segue o IMG_0757
# (creme com brilho amarelo, no meio). Tamanhos medidos nesses dois vídeos (passo de linha 0,055 e 0,067 da largura).
_LOOK = {
    "reto": {"font": "Inter.ttf", "axes": [14, 600], "size": 0.056, "center": 0.62, "line": 1.28, "width": 0.78,
             "contorno": "leve", "sombra": "suave"},
    "serifado": {"font": "InstrumentSerif-Regular.ttf", "axes": None, "size": 0.075, "center": 0.46, "line": 1.02,
                 "width": 0.7, "glow": True,
                 "contorno": "nenhum", "sombra": "suave"},
    "olho_de_peixe": {"font": "InstrumentSerif-Regular.ttf", "axes": None, "size": 0.063, "center": 0.70, "line": 1.02,
                      "width": 0.52, "glow": True,
                      "contorno": "nenhum", "sombra": "suave"},
}

# cores do texto: (cor, brilho, opacidade do brilho, cor da borda escura sob a letra). "padrao" = cor do estilo.
COLORS = {
    "branco": ((255, 255, 255, 255), (255, 255, 255), 0.25, (70, 70, 70)),
    "creme": ((255, 246, 200, 255), (255, 214, 64), 0.7, (90, 60, 10)),
    "pastel": ((246, 214, 248, 255), (236, 170, 244), 0.7, (90, 60, 10)),
}
CORES = ("padrao",) + tuple(COLORS)
_DEFAULT_COLOR = {"reto": "branco", "serifado": "creme", "olho_de_peixe": "pastel"}
MAX_LINES = 8
FISH_K = 0.28       # força do bojo do olho de peixe

CONTORNOS = ("nenhum", "leve", "medio")
SOMBRAS = ("nenhuma", "suave", "media")
SIZE_MIN, SIZE_MAX = 0.6, 1.6
EDGE_MARGIN = 0.02  # o texto fica pelo menos esta fração da tela longe da borda
PREVIEW_W = 540     # largura de referência da camada devolvida ao front para arrastar sobre a miniatura
# contorno: (espessura em fração do corpo da letra, opacidade). Sombra: (desfoque, opacidade, desvio x, desvio y).
# Medido nos Reels de outubro do dono: texto branco, contorno quase imperceptível e sombra difusa curta para baixo.
_STROKE = {"leve": (0.028, 0.5), "medio": (0.06, 0.8)}
_SHADOW = {"suave": (0.11, 0.6, 0.02, 0.05), "media": (0.09, 0.9, 0.03, 0.07)}


def parse_look(d: dict, root: dict | None = None) -> dict:
    """Lê x, y, size, contorno e sombra de um item (contorno/sombra/size caem no nível raiz).
    Ausente ou null = padrão do estilo. Levanta ValueError com a mensagem para o usuário."""
    root = root or {}
    out = {}
    for k in ("x", "y"):
        v = d.get(k)
        if v is not None and (isinstance(v, bool) or not isinstance(v, (int, float)) or not 0 <= v <= 1):
            raise ValueError(f"Posição inválida: {k} deve ser um número entre 0 e 1.")
        out[k] = None if v is None else float(v)
    size = d.get("size")
    if size is None:
        size = root.get("size")
    if size is None:
        size = 1.0
    if isinstance(size, bool) or not isinstance(size, (int, float)) or not SIZE_MIN <= size <= SIZE_MAX:
        raise ValueError(f"Tamanho inválido: use um número entre {SIZE_MIN} e {SIZE_MAX}.")
    out["size"] = float(size)
    for k, allowed in (("contorno", CONTORNOS), ("sombra", SOMBRAS)):
        v = d.get(k)
        if v is None:
            v = root.get(k)
        if v is not None and v not in allowed:
            raise ValueError(f"{k.capitalize()} inválido. Use {', '.join(allowed)}.")
        out[k] = v
    cor = d.get("cor")
    if cor is None:
        cor = root.get("cor")
    if cor is not None and cor not in CORES:
        raise ValueError(f"Cor inválida. Use {', '.join(CORES)}.")
    out["cor"] = cor
    return out


def parse_style(d: dict, root: dict | None = None) -> str:
    """Estilo do item (sobrepõe o da raiz). Levanta ValueError com a mensagem para o usuário."""
    style = d.get("style")
    if style is None:
        style = (root or {}).get("style")
    if style not in STYLES:
        raise ValueError("Estilo inválido. Use reto, serifado ou olho_de_peixe.")
    return style


def target_size(w: int, h: int) -> tuple[int, int]:
    """Tamanho de saída no padrão Reels: vertical em 1080 de largura (9:16 -> 1080x1920), horizontal até 1920."""
    if h > w:
        return REELS_WIDTH, int(round(h * REELS_WIDTH / w / 2)) * 2
    out_w = min(w, 1920)
    return out_w // 2 * 2, int(round(h * out_w / w / 2)) * 2


def target_fps(fps: float) -> float:
    return round(min(fps or 30.0, REELS_MAX_FPS), 3)


def _font(style: str, size: int) -> ImageFont.FreeTypeFont:
    look = _LOOK[style]
    f = ImageFont.truetype(str(FONTS / look["font"]), size)
    if look["axes"]:
        f.set_variation_by_axes(look["axes"])
    return f


def wrap(text: str, font: ImageFont.FreeTypeFont, max_w: float) -> list[str]:
    lines = []
    for para in text.replace("\r", "").split("\n"):
        cur = ""
        for word in para.split():
            test = f"{cur} {word}".strip()
            if cur and font.getlength(test) > max_w:
                lines.append(cur)
                cur = word
            else:
                cur = test
        lines.append(cur)
    return [l for l in lines if l.strip()]


def _fit(text: str, style: str, width: int, size: float) -> tuple[ImageFont.FreeTypeFont, list[str]]:
    px = max(16, int(width * _LOOK[style]["size"] * size))
    wrap_w = min(_LOOK[style]["width"] * size, 0.92) * width
    while True:
        font = _font(style, px)
        lines = wrap(text, font, wrap_w)
        if len(lines) <= MAX_LINES or px <= 24:
            return font, lines
        px = int(px * 0.92)


def _bulge(img: Image.Image, k: float) -> Image.Image:
    """Distorção de lente (bojo no centro) só na camada de texto: remapeia os pixels com amostragem bilinear."""
    a = np.asarray(img, dtype=np.float32)
    h, w = a.shape[:2]
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    half = w / 2
    u, v = (xs - w / 2) / half, (ys - h / 2) / half
    f = 1 + k * (u * u + v * v)
    sx, sy = u * f * half + w / 2, v * f * half + h / 2
    x0, y0 = np.floor(sx).astype(int), np.floor(sy).astype(int)
    fx, fy = (sx - x0)[..., None], (sy - y0)[..., None]

    def px(yy, xx):
        ok = ((xx >= 0) & (xx < w) & (yy >= 0) & (yy < h))[..., None]
        return np.where(ok, a[np.clip(yy, 0, h - 1), np.clip(xx, 0, w - 1)], 0)

    out = (px(y0, x0) * (1 - fx) * (1 - fy) + px(y0, x0 + 1) * fx * (1 - fy)
           + px(y0 + 1, x0) * (1 - fx) * fy + px(y0 + 1, x0 + 1) * fx * fy)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")


def _paint(layer: Image.Image, mask: Image.Image, color: tuple, opacity: float = 1.0, at=(0, 0)):
    layer.paste(Image.new("RGBA", mask.size, color), at, mask.point(lambda p: int(p * opacity)))


def ref_width(width: int, height: int) -> int:
    """Largura de referência do corpo da letra: no vídeo horizontal usa a largura de um 9:16 da mesma altura
    (senão a letra cresce com a largura de 1920 e o texto tapa a tela toda)."""
    return min(width, max(1, round(height * 9 / 16)))


def render_block(text: str, style: str, width: int, size: float = 1.0, contorno: str | None = None,
                 sombra: str | None = None, ref: int | None = None,
                 cor: str | None = None) -> tuple[Image.Image, tuple[float, float]]:
    """Bloco de texto RGBA (com contorno, sombra, brilho e, no olho de peixe, o arqueado) e margem transparente.
    `width` é a largura do vídeo. Devolve (bloco, (meia largura, meia altura) do texto sem a margem, em px)."""
    look = _LOOK[style]
    text_color, glow_color, glow_op, edge_color = COLORS[cor if cor in COLORS else _DEFAULT_COLOR[style]]
    contorno, sombra = contorno or look["contorno"], sombra or look["sombra"]
    font, lines = _fit(text.strip(), style, ref or width, size)
    fs = font.size
    asc, desc = font.getmetrics()
    step = int(fs * look["line"])
    pad = int(fs * 1.6)
    layer_h = step * (len(lines) - 1) + asc + desc + pad * 2

    def silhouette(grow: int = 0) -> Image.Image:
        m = Image.new("L", (width, layer_h), 0)
        d = ImageDraw.Draw(m)
        for i, line in enumerate(lines):
            d.text((width / 2, pad + i * step), line, font=font, fill=255, anchor="ma",
                   stroke_width=grow, stroke_fill=255)
        return m

    mask = silhouette()
    grow = max(1, round(fs * _STROKE[contorno][0])) if contorno != "nenhum" else 0
    outer = silhouette(grow) if grow else mask
    layer = Image.new("RGBA", mask.size, (0, 0, 0, 0))
    if "glow" in look:
        glow = mask.filter(ImageFilter.GaussianBlur(fs * 0.16)).point(lambda p: min(255, int(p * 1.6)))
        _paint(layer, glow, glow_color + (255,), glow_op)
    if sombra != "nenhuma":
        blur, opacity, dx, dy = _SHADOW[sombra]
        shade = outer.filter(ImageFilter.GaussianBlur(fs * blur))
        _paint(layer, shade, (0, 0, 0, 255), opacity, (round(fs * dx), round(fs * dy)))
    if "glow" in look:
        edge = mask.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
        _paint(layer, edge, edge_color + (255,), 0.55)
    if grow:
        _paint(layer, outer, (0, 0, 0, 255), _STROKE[contorno][1])
    _paint(layer, mask, text_color)
    if style == "olho_de_peixe":
        layer = _bulge(layer, FISH_K)

    left, top, right, bottom = layer.getchannel("A").point(lambda p: 255 if p >= 200 else 0).getbbox()
    cx, cy = round((left + right) / 2), round((top + bottom) / 2)
    cw, ch = (right - left) // 2 + int(fs * 0.7), (bottom - top) // 2 + int(fs * 0.7)
    return layer.crop((cx - cw, cy - ch, cx + cw, cy + ch)), ((right - left) / 2, (bottom - top) / 2)


def default_center(style: str) -> tuple[float, float]:
    return 0.5, _LOOK[style]["center"]


def clamp_center(x: float, y: float, half_w: float, half_h: float, width: int, height: int) -> tuple[float, float]:
    """Mantém o texto (sem a margem transparente) inteiro dentro do quadro. x, y em fração 0..1."""
    def lim(v, half, total):
        lo = half / total + EDGE_MARGIN
        return 0.5 if lo >= 1 - lo else min(max(v, lo), 1 - lo)
    return lim(x, half_w, width), lim(y, half_h, height)


def render_layer(text: str, style: str, width: int, height: int, look: dict | None = None):
    """Camada pronta para sobrepor no vídeo: (imagem RGBA, esquerda, topo) em px do vídeo."""
    look = look or {}
    block, (hw, hh) = render_block(text, style, width, look.get("size") or 1.0, look.get("contorno"), look.get("sombra"),
                                   ref_width(width, height), look.get("cor"))
    dx, dy = default_center(style)
    x, y = clamp_center(dx if look.get("x") is None else look["x"], dy if look.get("y") is None else look["y"],
                        hw, hh, width, height)
    # posição par: o overlay do ffmpeg em yuv420 desloca 1 px quando x ou y é ímpar
    return block, round((x * width - block.width / 2) / 2) * 2, round((y * height - block.height / 2) / 2) * 2


def preview_layer(text: str, style: str, width: int, height: int, look: dict) -> tuple[Image.Image, dict]:
    """O mesmo bloco do render final em escala de prévia (largura de referência 540) e os dados para o front posicionar."""
    block, (hw, hh) = render_block(text, style, width, look["size"], look["contorno"], look["sombra"],
                                   ref_width(width, height), look.get("cor"))
    k = PREVIEW_W / width
    small = block.resize((max(1, round(block.width * k)), max(1, round(block.height * k))), Image.LANCZOS)
    dx, dy = clamp_center(*default_center(style), hw, hh, width, height)
    lo_x, lo_y = clamp_center(0, 0, hw, hh, width, height)
    hi_x, hi_y = clamp_center(1, 1, hw, hh, width, height)
    return small, {"W": small.width, "H": small.height, "DX": dx, "DY": dy,
                   "MINX": lo_x, "MAXX": hi_x, "MINY": lo_y, "MAXY": hi_y}
