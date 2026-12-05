"""Legendas: remapeamento de tempo após os cortes, ASS palavra por palavra e SRT."""
from pathlib import Path

DEFAULT_STYLE = {
    "name": "Destaque amarelo",
    "font": "Arial Black",
    "size": 78,               # em pixels, referência: lado menor do vídeo = 1080
    "text_color": "#FFFFFF",
    "highlight_color": "#FFE600",
    "outline_color": "#000000",
    "outline": 5,
    "shadow": 2,
    "position": "bottom",     # top | middle | bottom | custom (arrastada na prévia)
    "pos_x": 0.5,             # centro da legenda quando position = custom (fração da largura)
    "pos_y": 0.8,             # centro da legenda quando position = custom (fração da altura)
    "words_per_line": 3,
    "animation": "pop",       # none | pop | fade
    "uppercase": True,
    "bold": True,
    "emphasis": False,         # destaca 1 palavra-chave por bloco (cor + itálico)
    "emphasis_color": "#F0F848",
    "emphasis_italic": True,
    # Palavra-chave com fonte/cor/tamanho próprios (estilos modelados no Base Captions, 01/12/26)
    "key_mode": False,
    "key_font": "Inter",
    "key_color": "#FFFFFF",
    "key_scale": 1.0,
    "key_italic": False,
    "key_bold": True,
    "key_uppercase": False,
    "key_line": False,        # palavra-chave numa linha só dela
    "italic": False,
    "reveal": False,          # as palavras do bloco aparecem uma a uma (com desfoque -> nítido)
    "formato": "",            # fernando | cinema | tipografico: legenda das referências (app/estilos_ref.py)
}

BASE_STYLES = [
    DEFAULT_STYLE,
    {**DEFAULT_STYLE, "name": "Clássica branca", "font": "Arial", "size": 64, "highlight_color": "#FFFFFF",
     "outline": 3, "shadow": 1, "words_per_line": 5, "animation": "fade", "uppercase": False},
    {**DEFAULT_STYLE, "name": "Neon roxo", "font": "Impact", "size": 84, "highlight_color": "#B49CFF",
     "outline_color": "#2A0088", "outline": 6, "shadow": 0, "words_per_line": 2, "animation": "pop"},
    # Modelo A (vídeos de referência de 17/11/26): letra fina branca, minúscula, 3 palavras, sobre o peito,
    # com 1 palavra-chave por bloco em neon itálico. Medido: neon #F0F848.
    {**DEFAULT_STYLE, "name": "Ketherink Kafka", "font": "Helvetica Now Display", "size": 77,
     "text_color": "#FFFFFF", "highlight_color": "#FFFFFF", "outline": 0, "shadow": 1, "position": "custom",
     "pos_x": 0.5, "pos_y": 0.67, "words_per_line": 3, "animation": "none", "uppercase": False, "bold": False,
     "emphasis": True},
    # Modelo B: uma palavra por vez, MAIÚSCULA gigante em neon no terço de cima, corte seco (sem pop).
    # Medido: altura das letras 12,7% da tela, topo em 20,9%, cada palavra ~0,3 s.
    {**DEFAULT_STYLE, "name": "Giu Becker", "font": "Anton", "size": 485,
     "text_color": "#F0F848", "highlight_color": "#F0F848", "outline": 0, "shadow": 0, "position": "custom",
     "pos_x": 0.5, "pos_y": 0.257, "words_per_line": 1, "animation": "none", "uppercase": True, "bold": False},
]

# Estilos dinâmicos modelados nos vídeos do Base Captions (basefl.com/captions) e no post de referência
# do Instagram (palavra-chave vermelha gigante): texto base pequeno e a palavra-chave em outra fonte/cor.
_BC = {**DEFAULT_STYLE, "outline": 0, "shadow": 2, "position": "custom", "pos_x": .5, "pos_y": .74,
       "words_per_line": 4, "animation": "none", "uppercase": False, "bold": True, "key_mode": True,
       "reveal": True, "text_color": "#FFFFFF", "highlight_color": "#FFFFFF", "font": "Inter"}
DYNAMIC_STYLES = [
    {**_BC, "name": "Fernando Luz Style", "size": 52, "key_font": "Instrument Serif", "key_scale": 1.7,
     "key_italic": True, "key_bold": False, "key_line": True},
    {**_BC, "name": "Dynamic Bold", "size": 40, "key_font": "Arial Black", "key_color": "#E4FF3A",
     "key_scale": 2.4, "key_line": True},
    {**_BC, "name": "Minimal Bold", "size": 40, "uppercase": True, "key_mode": False, "words_per_line": 5},
    {**_BC, "name": "Smart Type", "size": 44, "font": "Courier New", "italic": True, "bold": False,
     "key_font": "Anton", "key_color": "#2BFF4A", "key_scale": 2.8, "key_bold": False, "key_uppercase": True,
     "key_line": True},
    {**_BC, "name": "Editorial Amarelo", "size": 58, "key_font": "Instrument Serif", "key_color": "#F5D33C",
     "key_scale": 1.15, "key_italic": True, "key_bold": False},
    {**_BC, "name": "Mint Pop", "size": 44, "bold": False, "key_color": "#DFFFE9", "key_scale": 1.35},
    {**_BC, "name": "Coolvetica Yellow Glow", "size": 40, "key_color": "#F2E14A", "key_scale": 1.0},
    # post do Instagram (motion influencer): Montserrat branca + palavra-chave Montserrat Black vermelha
    {**_BC, "name": "Influencer Vermelho", "size": 54, "font": "Montserrat", "shadow": 3, "outline": 2,
     "key_font": "Montserrat Black", "key_color": "#DA221C", "key_scale": 1.75, "key_line": True,
     "key_uppercase": False, "words_per_line": 5},
]
BASE_STYLES += DYNAMIC_STYLES
# Legendas das referências do dono, montadas em app/estilos_ref.py (layout e animação próprios)
REF_STYLES = [
    {**DEFAULT_STYLE, "name": "Ref. Fernando Luz", "formato": "fernando", "font": "Helvetica Now Display",
     "key_font": "Cormorant Garamond", "key_color": "#E31414", "key_mode": True, "key_italic": True, "key_line": True,
     "key_scale": 1.85, "size": 92, "uppercase": False, "outline": 0, "shadow": 2, "words_per_line": 3,
     "reveal": True, "animation": "none", "position": "custom", "pos_y": 0.6},
    {**DEFAULT_STYLE, "name": "Ref. Cinema lateral", "formato": "cinema", "font": "Helvetica Now Display",
     "size": 67, "uppercase": False, "bold": False, "outline": 0, "shadow": 0, "words_per_line": 2,
     "reveal": True, "animation": "none"},
    {**DEFAULT_STYLE, "name": "Ref. Tipográfico", "formato": "tipografico", "font": "Montserrat",
     "key_font": "Alex Brush", "key_color": "#F2B705", "key_mode": True, "key_line": True, "key_scale": 1.6,
     "size": 150, "uppercase": False, "outline": 0, "shadow": 3, "words_per_line": 5, "reveal": True,
     "animation": "none", "position": "custom", "pos_y": 0.6},
    {**DEFAULT_STYLE, "name": "Ref. Thiago Finch", "formato": "finch", "font": "Inter",
     "key_font": "Apple Garamond", "key_color": "#E3C58B", "key_mode": True, "key_italic": True, "key_line": True,
     "key_scale": 2.6, "size": 63, "uppercase": False, "outline": 0, "shadow": 1, "words_per_line": 4,
     "reveal": True, "animation": "none", "position": "custom", "pos_y": 0.585},
]
REF_STYLES.append(
    {**DEFAULT_STYLE, "name": "Ref. Flávio Augusto", "formato": "flavio", "font": "Inter",
     "key_font": "Instrument Serif", "key_color": "#7C88FF", "key_mode": True, "key_italic": True, "key_line": True,
     "key_scale": 3.8, "size": 52, "uppercase": False, "outline": 0, "shadow": 1, "words_per_line": 3,
     "reveal": True, "animation": "none", "position": "custom", "pos_y": 0.6})
BASE_STYLES += REF_STYLES
# legendas que o dono mandou tirar do sistema (04/12/26); a definição fica acima para voltar se ele pedir
REMOVIDAS = {"Neon roxo", "Clássica branca", "Influencer Vermelho", "Coolvetica Yellow Glow", "Giu Becker",
            "Ref. Cinema lateral"}
BASE_STYLES = [s for s in BASE_STYLES if s["name"] not in REMOVIDAS]

# palavras que não viram "palavra-chave"
STOPWORDS = {"a", "o", "as", "os", "um", "uma", "uns", "umas", "de", "da", "do", "das", "dos", "em", "no", "na",
             "nos", "nas", "por", "para", "pra", "com", "sem", "e", "ou", "mas", "que", "se", "eu", "tu", "ele",
             "ela", "nós", "você", "vocês", "me", "te", "lhe", "meu", "minha", "seu", "sua", "é", "são", "foi",
             "tá", "tô", "já", "não", "sim", "ao", "à", "num", "numa", "pelo", "pela", "isso", "esse", "essa",
             "aqui", "ali", "lá", "como", "quando", "onde", "porque", "também", "ainda", "mais", "muito", "só"}


def key_index(words: list) -> int:
    """Índice da palavra-chave de um bloco: a maior que não seja palavra de ligação (-1 se não houver)."""
    best, score = -1, 0
    for i, w in enumerate(words):
        clean = "".join(ch for ch in w.lower() if ch.isalnum())
        if not clean or clean in STOPWORDS:
            continue
        sc = len(clean) + (2 if clean.isdigit() else 0)
        if sc > score:
            best, score = i, sc
    return best

SAFE_FONTS = ["Arial Black", "Arial", "Impact", "Segoe UI Black", "Segoe UI", "Verdana", "Trebuchet MS",
              "Tahoma", "Georgia", "Comic Sans MS"]


def remap_words(segments: list, keep: list[tuple[float, float]]) -> list[dict]:
    """Converte tempos das palavras (tempo do arquivo original) para o tempo do vídeo editado.

    keep: trechos mantidos [(início, fim)] no tempo original, ordenados.
    """
    out = []
    offsets = []
    acc = 0.0
    for s, e in keep:
        offsets.append(acc)
        acc += e - s
    for seg in segments:
        seg_words = seg.get("words", [])
        for idx, w in enumerate(seg_words):
            ws, we = w["s"], max(w["e"], w["s"] + 0.05)
            # o Whisper costuma esticar a 1ª palavra da frase para dentro da pausa anterior,
            # então a palavra fica no trecho com mais sobreposição (ou no mais próximo)
            best, best_inter, best_dist = None, 0.0, 1e9
            for k, (ks, ke) in enumerate(keep):
                inter = min(we, ke) - max(ws, ks)
                dist = 0.0 if inter > 0 else min(abs(ws - ke), abs(we - ks))
                if inter > best_inter or (best_inter == 0 and inter <= 0 and dist < best_dist):
                    best, best_inter, best_dist = k, max(inter, 0.0), dist
            if best is None or (best_inter == 0 and best_dist > 0.6):
                continue
            ks, ke = keep[best]
            off = offsets[best]
            ns = off + min(max(ws, ks), ke - 0.05) - ks
            ne = off + min(max(we, ks + 0.05), ke) - ks
            out.append({"w": w["w"], "s": ns, "e": max(ne, ns + 0.05), "end_of_sentence": idx == len(seg_words) - 1,
                        **{k: w[k] for k in ("d", "k", "k2") if k in w}})  # marcas de destaque (app/destaque.py)
    out.sort(key=lambda x: x["s"])
    return out


def group_words(words: list[dict], per_line: int) -> list[list[dict]]:
    groups, cur = [], []
    for i, w in enumerate(words):
        if cur:
            gap = w["s"] - cur[-1]["e"]
            prev = cur[-1]["w"]
            if len(cur) >= per_line or gap > 0.6 or prev[-1:] in ".?!" or cur[-1].get("end_of_sentence"):
                groups.append(cur)
                cur = []
        cur.append(w)
    if cur:
        groups.append(cur)
    return groups


def _ass_color(hex_color: str, alpha: int = 0) -> str:
    h = (hex_color or "#FFFFFF").lstrip("#")
    if len(h) != 6:
        h = "FFFFFF"
    r, g, b = h[0:2], h[2:4], h[4:6]
    return f"&H{alpha:02X}{b}{g}{r}".upper()


def _ass_time(t: float) -> str:
    t = max(t, 0.0)
    cs = int(round(t * 100))
    h, cs = divmod(cs, 360000)
    m, cs = divmod(cs, 6000)
    s, cs = divmod(cs, 100)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def _esc(text: str) -> str:
    return text.replace("\\", "/").replace("{", "(").replace("}", ")").replace("\n", " ")


def _medidor(font: str, size: int):
    """Mede a largura em pixels de um texto na fonte da legenda (aproximação se a fonte não for achada)."""
    try:
        from PIL import ImageFont
        from . import fontes
        arq = fontes.arquivo(font)
        if arq:
            f = ImageFont.truetype(str(arq), size)
            return lambda t: f.getlength(t)
    except Exception:
        pass
    return lambda t: len(t) * size * 0.62


def build_ass(words: list[dict], style: dict, width: int, height: int, path: Path) -> int:
    """Escreve o .ass e devolve quantos blocos de legenda foram gerados."""
    st = {**DEFAULT_STYLE, **(style or {})}
    scale = min(width, height) / 1080.0
    size = max(12, int(st["size"] * scale))
    outline = max(0, float(st["outline"]) * scale)
    shadow = max(0, float(st["shadow"]) * scale)
    pos = st.get("position", "bottom")
    align = {"top": 8, "middle": 5}.get(pos, 2)
    vertical = height > width
    margin_v = int(height * ({"top": 0.12, "middle": 0.0}.get(pos, 0.20 if vertical else 0.08)))
    margin_h = int(width * 0.08)
    text_c = _ass_color(st["text_color"])
    hi_c = _ass_color(st["highlight_color"])
    out_c = _ass_color(st["outline_color"])
    try:
        from . import fontes
        font_ass = fontes.nome_libass(st["font"])
    except Exception:
        font_ass = st["font"]
    st["_font_ass"] = font_ass
    back_c = _ass_color("#000000", 0x80)
    upper = bool(st.get("uppercase"))
    anim = st.get("animation", "none")
    emph = bool(st.get("emphasis"))
    emph_c = _ass_color(st.get("emphasis_color") or "#F0F848")
    emph_i = "\\i1" if st.get("emphasis_italic", True) else ""
    custom = None
    if pos == "custom":
        px = min(0.95, max(0.05, float(st.get("pos_x", 0.5))))
        py = min(0.95, max(0.05, float(st.get("pos_y", 0.8))))
        custom = (px * width, py * height, _medidor(st["font"], size), outline)

    lines = [
        "[Script Info]",
        "ScriptType: v4.00+",
        f"PlayResX: {width}",
        f"PlayResY: {height}",
        "WrapStyle: 0",
        "ScaledBorderAndShadow: yes",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, "
        "Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, "
        "MarginR, MarginV, Encoding",
        f"Style: Cap,{font_ass},{size},{text_c},{text_c},{out_c},{back_c},{-1 if st.get('bold', True) else 0},0,0,0,100,100,0,0,1,"
        f"{outline:.1f},{shadow:.1f},{align},{margin_h},{margin_h},{margin_v},1",
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    groups = group_words(words, max(1, int(st.get("words_per_line", 3))))
    if st.get("key_mode") or st.get("reveal"):
        lines += _eventos_dinamicos(groups, st, width, height, size, scale, custom, text_c)
        path.write_text("\n".join(lines) + "\n", encoding="utf-8")
        return len(groups)
    for gi, g in enumerate(groups):
        texts = [_esc(w["w"].upper() if upper else w["w"]) for w in g]
        next_start = groups[gi + 1][0]["s"] if gi + 1 < len(groups) else g[-1]["e"] + 0.5
        group_end = min(g[-1]["e"] + 0.35, next_start)
        for i, w in enumerate(g):
            start = w["s"]
            end = g[i + 1]["s"] if i + 1 < len(g) else group_end
            if end - start < 0.02:
                continue
            parts = []
            ki = key_index([w2["w"] for w2 in g]) if emph and len(g) > 1 else -1
            for j, t in enumerate(texts):
                if j == ki:
                    parts.append(f"{{\\c{emph_c}{emph_i}}}{t}{{\\i0\\c{text_c}}}")
                elif j == i and st["highlight_color"].upper() != st["text_color"].upper():
                    parts.append(f"{{\\c{hi_c}}}{t}{{\\c{text_c}}}")
                else:
                    parts.append(t)
            prefix = ""
            if i == 0 and anim == "pop":
                prefix = "{\\fscx80\\fscy80\\t(0,110,\\fscx100\\fscy100)}"
            elif i == 0 and anim == "fade":
                prefix = "{\\fad(120,0)}"
            place = ""
            if custom:
                cx, cy, medir, ol = custom
                # legenda arrastada: o centro fica onde o dono soltou, mas a frase nunca sai da tela
                half = (medir(" ".join(texts)) + 2 * ol) / 2
                m = width * 0.03
                cx = min(max(cx, m + half), width - m - half) if 2 * half < width - 2 * m else width / 2
                place = "{\\an5\\pos(%d,%d)}" % (int(cx), int(cy))
            lines.append(f"Dialogue: 0,{_ass_time(start)},{_ass_time(end)},Cap,,0,0,0,,{place}{prefix}{' '.join(parts)}")
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return len(groups)


def _srt_time(t: float) -> str:
    ms = int(round(max(t, 0) * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def build_srt(words: list[dict], path: Path, offset: float = 0.0) -> int:
    groups = group_words(words, 8)
    blocks = []
    for i, g in enumerate(groups, 1):
        text = " ".join(w["w"] for w in g)
        blocks.append(f"{i}\n{_srt_time(g[0]['s'] + offset)} --> {_srt_time(g[-1]['e'] + offset)}\n{text}\n")
    path.write_text("\n".join(blocks), encoding="utf-8")
    return len(blocks)


def _eventos_dinamicos(groups, st, width, height, size, scale, custom, text_c) -> list[str]:
    """Legenda dinâmica: as palavras do bloco entram uma a uma (desfoque -> nítido) e a palavra-chave vem
    em outra fonte, cor e tamanho (opcionalmente numa linha só dela)."""
    try:
        from . import fontes
        key_font = fontes.nome_libass(st.get("key_font") or st["font"])
    except Exception:
        key_font = st.get("key_font") or st["font"]
    key_c = _ass_color(st.get("key_color") or "#FFFFFF")
    if width > height:  # horizontal: o lado menor encolhe a letra demais; compensa
        size = int(size * 1.35)
    key_size = int(size * float(st.get("key_scale") or 1.0))
    base_i = 1 if st.get("italic") else 0
    base_b = 1 if st.get("bold", True) else 0
    if custom:
        x, y = int(width / 2), int(custom[1])
    else:
        x = int(width / 2)
        y = int(height * {"top": 0.2, "middle": 0.5}.get(st.get("position"), 0.78 if height > width else 0.8))
    out = []
    for gi, g in enumerate(groups):
        ws = [w["w"] for w in g]
        ki = key_index(ws) if st.get("key_mode") and len(g) > 1 else -1
        next_start = groups[gi + 1][0]["s"] if gi + 1 < len(groups) else g[-1]["e"] + 0.5
        group_end = min(g[-1]["e"] + 0.35, next_start)
        idxs = range(len(g)) if st.get("reveal") else [len(g) - 1]
        for i in idxs:
            start = g[i]["s"] if st.get("reveal") else g[0]["s"]
            end = g[i + 1]["s"] if (st.get("reveal") and i + 1 < len(g)) else group_end
            if end - start < 0.02:
                continue
            B = "\\"  # barra das tags do ASS
            NL = B + "N"
            shown = i + 1 if st.get("reveal") else len(g)
            parts = []
            for j in range(shown):
                t = ws[j]
                nova = st.get("reveal") and j == i
                anim = ("{" + B + "blur8" + B + "alpha&H60&" + B + "t(0,130," + B + "blur0" + B + "alpha&H00&)}"
                        if nova else "")
                if j == ki:
                    t = _esc(t.upper() if st.get("key_uppercase") else t)
                    tag = ("{" + B + f"fn{key_font}" + B + f"fs{key_size}" + B + f"c{key_c}"
                           + B + f"i{1 if st.get('key_italic') else 0}" + B + f"b{1 if st.get('key_bold', True) else 0}}}")
                    volta = ("{" + B + f"fn{st['_font_ass']}" + B + f"fs{size}" + B + f"c{text_c}"
                             + B + f"i{base_i}" + B + f"b{base_b}}}")
                    peca = f"{tag}{anim}{t}{volta}"
                    if st.get("key_line"):
                        peca = (NL if parts else "") + peca + (NL if j < shown - 1 else "")
                        parts.append(("", peca))
                        continue
                    parts.append((" ", peca))
                else:
                    t = _esc(t.upper() if st.get("uppercase") else t)
                    parts.append((" ", f"{anim}{t}"))
            txt = ""
            for k, (sep, p) in enumerate(parts):
                if k and sep and not txt.endswith(NL):
                    txt += sep
                txt += p
            out.append(f"Dialogue: 0,{_ass_time(start)},{_ass_time(end)},Cap,,0,0,0,,"
                       + "{" + B + "an5" + B + f"pos({x},{y})" + B + f"i{base_i}" + B + f"fs{size}}}" + txt)
    return out
