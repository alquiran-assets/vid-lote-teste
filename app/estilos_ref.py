"""Legendas modeladas nas referências do dono (estudo quadro a quadro em 01/12/26, ver skill edicao-vidlote).

Regra do dono (01/12/26): legenda TRADICIONAL dinâmica no vídeo todo (limpa, palavra por palavra, sempre no
mesmo lugar) e o estilo especial da referência SÓ nas frases de destaque (marcadas em app/destaque.py, com
um clique discreto na palavra-chave). Nada de efeito aleatório nem faixa escura atrás.

Cada linha é UM evento ASS com posição fixa; cada palavra tem a própria animação no tempo em que é falada
(o libass faz o espaçamento).
- fernando:    destaque = 1-2 palavras + palavra-chave grande numa linha própria (serif itálica colorida ou
               sans Black maiúscula vermelha), como o Base Captions / Fernando Luz.
- cinema:      destaque = palavras ao lado do rosto, na altura dos olhos, entrando com desfoque ("tu | aprende");
               o resto é legenda pequena embaixo da faixa de cinema, como na referência "quase morro".
- tipografico: destaque = bloco de fontes misturadas (Black grossa, fina, manuscrita dourada; às vezes a
               manuscrita em NEGATIVO), como na referência Agroboi.
"""
from pathlib import Path

from .captions import _ass_color, _ass_time, _esc, key_index

B = "\\"
FORMATOS = ("fernando", "cinema", "tipografico", "finch", "flavio")

# nome da família para o libass, peso (\b), itálico (\i)
FONTES = {
    "fl_base": ("HelveticaNowDisplay Bold", 700, 0),
    "fl_serif": ("Cormorant Garamond SemiBold", 600, 1),
    "fl_black": ("Helvetica Now Display XBlack", 900, 0),
    "cine": ("HelveticaNowDisplay Medium", 500, 0),
    "tp_black": ("Montserrat", 900, 0),
    "tp_bold": ("Montserrat", 700, 0),
    "tp_fina": ("Montserrat", 300, 0),
    "tp_script": ("Alex Brush", 400, 0),
    "tp_serif": ("Cormorant Garamond Medium", 500, 1),
    "fi_semi": ("Inter SemiBold", 600, 0),
    "fi_bold": ("Inter", 700, 0),
    "fi_serif": ("Apple Garamond", 400, 1),
    "fa_semi": ("Inter SemiBold", 600, 0),
    "fa_bold": ("Inter", 800, 0),
    "fa_serif": ("Instrument Serif", 400, 1),
}
FAMILIAS = ("Helvetica Now Display", "Cormorant Garamond", "Montserrat", "Alex Brush", "Inter", "Apple Garamond",
            "Instrument Serif")


# ajustes do dono por cima do estilo da referência (fonte, tamanho, cor do texto e do destaque), por render
import threading
_ajuste = threading.local()
FONTES_BASE = ("fl_base", "cine", "tp_bold", "fi_semi", "fi_bold", "fa_semi")
CORES_DESTAQUE = ("#E31414", "#F3E3C0", "#F2B705", "#E6C48F")


def ajustes_do_estilo(est: dict | None) -> dict:
    """Compara o estilo escolhido com o estilo Ref. original e devolve só o que o dono mudou."""
    if not est or est.get("formato") not in FORMATOS:
        return {}
    from .captions import REF_STYLES
    ref = next((r for r in REF_STYLES if r.get("formato") == est["formato"]), None) or {}
    out = {}
    if est.get("font") and est["font"] != ref.get("font"):
        out["fonte"] = str(est["font"])[:80]
    try:
        esc = float(est.get("size") or ref.get("size")) / float(ref.get("size") or 1)
        if abs(esc - 1) > 0.01:
            out["escala"] = max(0.4, min(2.5, esc))
    except (TypeError, ValueError):
        pass
    if str(est.get("text_color", "#FFFFFF")).upper() != "#FFFFFF":
        out["texto"] = est["text_color"]
    if est.get("key_color") and str(est["key_color"]).upper() != str(ref.get("key_color", "")).upper():
        out["destaque"] = est["key_color"]
    return out


def _escala() -> float:
    """Escala da legenda (ajuste do dono / Shorts com fundo). Entra nas MEDIDAS do gerador, não só na fonte:
    assim a frase pequena, o conector e a palavra grande continuam colados (dono 04/12/26: ficou desalinhado)."""
    return float((getattr(_ajuste, "v", None) or {}).get("escala", 1.0))


def _tag(fonte: str, size: int, cor: str, extra: str = "") -> str:
    fam, peso, it = FONTES[fonte]
    aj = getattr(_ajuste, "v", None) or {}
    if aj:
        if aj.get("fonte") and fonte in FONTES_BASE:
            fam = aj["fonte"]
        if aj.get("texto") and cor.upper() == "#FFFFFF":
            cor = aj["texto"]
        elif aj.get("destaque") and cor.upper() in CORES_DESTAQUE:
            cor = aj["destaque"]
    return "{" + B + f"fn{fam}" + B + f"b{peso}" + B + f"i{it}" + B + f"fs{size}" + B + f"1c{_ass_color(cor)}" + extra + "}"


def _blocos(words: list[dict], maximo: int = 4, pausa: float = 0.5) -> list[list[dict]]:
    out, cur = [], []
    for w in words:
        if cur and (len(cur) >= maximo or w["s"] - cur[-1]["e"] > pausa or cur[-1]["w"][-1:] in ".?!,"):
            out.append(cur)
            cur = []
        cur.append(w)
    if cur:
        out.append(cur)
    return out


def _grupos(words: list[dict], maximo: int) -> list[tuple[str, list[dict]]]:
    """Separa a fala em grupos na ordem: ("t", bloco tradicional) e ("d", frase em destaque)."""
    out, run, d_atual = [], [], None
    for w in words + [{"w": "", "s": 1e9, "e": 1e9, "_fim": True}]:
        d = w.get("d")
        if run and (d != d_atual or w.get("_fim")):
            if d_atual is None:
                out += [("t", b) for b in _blocos(run, maximo)]
            else:
                out.append(("d", run))
            run = []
        d_atual = d
        if not w.get("_fim"):
            run.append(w)
    return out


def _fim(frases, i, folga=0.35):
    prox = frases[i + 1][0]["s"] - 0.1 if i + 1 < len(frases) else frases[i][-1]["e"] + 0.8
    return max(frases[i][-1]["e"], min(frases[i][-1]["e"] + folga, prox - 0.02))


def _ini(frases, i, w, antes=0.1):
    """Entrada da palavra (um pouco antes de ser falada), nunca antes de o grupo anterior sair."""
    t = max(0.0, w["s"] - antes)
    return max(t, _fim(frases, i - 1)) if i > 0 else t


def _dlg(t0, t1, txt, layer=0):
    return f"Dialogue: {layer},{_ass_time(t0)},{_ass_time(t1)},Cap,,0,0,0,,{txt}"


def _linha(idx, ws, tempos, t_ev, entrada):
    partes = []
    for i in idx:
        ms = max(0, int((tempos[i] - t_ev) * 1000))
        partes.append("{" + B + "alpha&HFF&" + entrada(ms) + "}" + ws[i])
    return " ".join(partes)


def _chave(g: list[dict]) -> int:
    for i, w in enumerate(g):
        if w.get("k"):
            return i
    return key_index([w["w"] for w in g]) if len(g) > 1 else 0


def _aparece(ms):   # tradicional: a palavra aparece quando é falada, sem desfoque nem cor
    return B + f"t({ms},{ms + 80}," + B + "alpha&H00&)"


def _tradicional(ev, g, fi, frases, x, y, fonte, size, an=5, caixa=None, extra=""):
    fim = _fim(frases, fi)
    ws = [_esc(caixa(w["w"]) if caixa else w["w"]) for w in g]
    tempos = [_ini(frases, fi, w) for w in g]
    t_ev = tempos[0]
    txt = _linha(range(len(g)), ws, tempos, t_ev, _aparece)
    pos = "{" + B + f"an{an}" + B + f"pos({x:.0f},{y:.0f})}}"
    ev.append(_dlg(t_ev, fim, pos + _tag(fonte, size, "#FFFFFF", B + "bord0" + B + "shad2" + B + "4a&H80&" + extra) + txt))


# ------------------------------------------------------------------ A) Fernando Luz / Base Captions
def fernando(words, W, H, **_):
    ev, clicks = [], []
    u = (W if H >= W else H * 0.9) * _escala()   # medidas tiradas do 9:16; no horizontal usa a altura
    base = int(u * 0.115)
    trad = int(u * 0.085)
    track = -base * 0.03
    y_base = int(H * (0.60 if H >= W else 0.66))
    y_trad = int(H * (0.64 if H >= W else 0.84))
    grupos = _grupos(words, 4)
    # o destaque vira: palavras antes (tradicional) + até 2 palavras e a chave (estilo da referência) + depois
    seq = []
    for tipo, g in grupos:
        if tipo == "t":
            seq.append(("t", g, None))
            continue
        k = _chave(g)
        ini = max(0, k - 2)
        if ini:
            seq += [("t", b, None) for b in _blocos(g[:ini], 4)]
        seq.append(("d", g[ini:k + 1], k - ini))
        if k + 1 < len(g):
            seq += [("t", b, None) for b in _blocos(g[k + 1:], 4)]
    frases = [g for _, g, _ in seq]
    n_chave = 0

    def ent(ms):  # entra cinza translúcida e fica branca quando é falada (referência)
        return (B + f"t({ms},{ms + 90}," + B + "alpha&H70&)" + B + f"t({ms + 110},{ms + 220}," + B + "alpha&H00&)")

    for fi, (tipo, g, ki) in enumerate(seq):
        if tipo == "t":
            _tradicional(ev, g, fi, frases, W // 2, y_trad, "fl_base", trad, extra=B + f"fsp{-trad * 0.02:.1f}")
            continue
        fim = _fim(frases, fi)
        ws = [_esc(w["w"].strip()) for w in g]
        tempos = [_ini(frases, fi, w) for w in g]
        topo = [i for i in range(len(g)) if i != ki]
        if topo:
            t_ev = min(tempos[i] for i in topo)
            txt = _linha(topo, [w.lower() for w in ws], tempos, t_ev, ent)
            pos = "{" + B + "an5" + B + f"pos({W // 2},{y_base})}}"
            ev.append(_dlg(t_ev, fim, pos + _tag("fl_base", base, "#FFFFFF", B + f"fsp{track:.1f}" + B + "shad2"
                                                  + B + "4a&H90&" + B + "blur0.6") + txt))
        n_chave += 1
        palavra = ws[ki].strip(",.!?;:")
        if n_chave % 3 == 0 and len(palavra) <= 8:     # variação "PROMPT": sans Black maiúscula vermelha
            fonte, size, cor, txt = "fl_black", int(base * 1.2), "#E31414", palavra.upper()
        else:
            cor = ("#E31414", "#F3E3C0")[(n_chave - 1) % 2]
            fonte, size, txt = "fl_serif", int(base * 1.8), palavra.lower()
        y_k = y_base + int(base * (0.85 if topo else 0))
        t0 = _ini(frases, fi, g[ki], 0.05)
        anim = ("{" + B + "an5" + B + f"move({W // 2},{y_k + int(H * 0.02)},{W // 2},{y_k},0,260)"
                + B + "alpha&HFF&" + B + "blur3" + B + "t(0,220," + B + "alpha&H00&" + B + "blur0)}")
        ev.append(_dlg(t0, fim, anim + _tag(fonte, size, cor, B + "shad2" + B + "4a&H90&") + txt, 1))
        clicks.append(t0 + 0.03)
    return ev, clicks, []


# ------------------------------------------------------------------ B) Cinema lateral
def cinema(words, W, H, rosto=None, faixa=(0, 0), **_):
    """rosto(t) -> (x, y, largura_rosto) do falante no quadro final; faixa = (y0, y1) do vídeo dentro do 9:16."""
    ev, clicks = [], []
    size = int(W * 0.068)
    track = -size * 0.035
    sub = int(W * 0.036)          # legenda pequena embaixo da faixa (como na referência)
    grupos = _grupos(words, 6)
    seq = []
    for tipo, g in grupos:        # destaque: pedaços de até 2 palavras ao lado do rosto
        seq += [(tipo, b) for b in (_blocos(g, 2, 0.6) if tipo == "d" else [g])]
    frases = [g for _, g in seq]

    def ent(ms):  # desfoque forte que fica nítido
        return B + "blur14" + B + f"t({ms},{ms + 260}," + B + "alpha&H00&" + B + "blur0)"

    for fi, (tipo, g) in enumerate(seq):
        if tipo == "t":
            _tradicional(ev, g, fi, frases, W / 2, faixa[1] - (faixa[1] - faixa[0]) * 0.09, "cine", sub,
                         caixa=str.lower, extra=B + f"fsp{-sub * 0.02:.1f}")
            continue
        fim = _fim(frases, fi, 0.25)
        fx, fy, fw = rosto(g[0]["s"]) if rosto else (W / 2, (faixa[0] + faixa[1]) / 2, W * 0.15)
        y = min(max(fy - fw * 0.1, faixa[0] + size), faixa[1] - size)       # altura dos olhos
        gap = fw * 0.62
        ws = [_esc(w["w"].strip(",.").lower()) for w in g]
        tempos = [_ini(frases, fi, w, 0.08) for w in g]
        margem = W * 0.04
        sobra = {"esq": fx - gap - margem, "dir": W - margem - (fx + gap)}
        larg = lambda idx, sz=size: (sum(len(ws[i]) for i in idx) + len(idx) - 1) * sz * 0.5
        if len(g) == 2 and larg([0]) <= sobra["esq"] and larg([1]) <= sobra["dir"]:
            blocos = [("esq", [0]), ("dir", [1])]                                 # "tu | aprende"
        else:
            blocos = [("esq" if sobra["esq"] > sobra["dir"] else "dir", list(range(len(g))))]
        for lado, idx in blocos:
            sz = size if larg(idx) <= sobra[lado] else max(int(size * 0.55), int(size * sobra[lado] / larg(idx)))
            x, an = (fx - gap, 6) if lado == "esq" else (fx + gap, 4)       # sempre do lado, nunca no rosto
            t_ev = min(tempos[i] for i in idx)
            vida = int((fim - t_ev) * 1000)
            txt = _linha(idx, ws, tempos, t_ev, ent)
            saida = ("{" + B + f"an{an}" + B + f"pos({x:.0f},{y:.0f})" + B + f"t({vida - 200},{vida},"
                     + B + "alpha&HFF&" + B + "blur12)}")
            ev.append(_dlg(t_ev, fim, saida + _tag("cine", sz, "#FFFFFF", B + f"fsp{track:.1f}" + B + "shad0" + B + "bord0") + txt))
        if any(w.get("k") for w in g):
            clicks.append(tempos[next(i for i, w in enumerate(g) if w.get("k"))] + 0.03)
    return ev, clicks, []


# ------------------------------------------------------------------ C) Tipográfico (Agroboi)
def tipografico(words, W, H, **_):
    ev, neg, clicks = [], [], []
    u = (W if H >= W else H * 0.9) * _escala()   # tamanho e posições juntos (nada desalinhado)
    trad = int(u * 0.08)
    y_trad = int(H * (0.70 if H >= W else 0.84))
    y0 = int(H * (0.55 if H >= W else 0.35))
    grupos = _grupos(words, 4)
    seq = []
    for tipo, g in grupos:     # bloco com até 4 palavras terminando na chave
        if tipo == "t":
            seq.append(("t", g))
            continue
        k = _chave(g)
        ini = max(0, k - 3)
        if ini:
            seq += [("t", b) for b in _blocos(g[:ini], 4)]
        seq.append(("d", g[ini:k + 1]))
        if k + 1 < len(g):
            seq += [("t", b) for b in _blocos(g[k + 1:], 4)]
    frases = [g for _, g in seq]

    def ent(ms):  # desfoque + escala + opacidade em 0,2 s
        return (B + "blur18" + B + "fscx112" + B + "fscy112" + B + f"t({ms},{ms + 200}," + B + "alpha&H00&"
                + B + "blur0" + B + "fscx100" + B + "fscy100)")

    n_dest = 0
    for fi, (tipo, g) in enumerate(seq):
        if tipo == "t":
            _tradicional(ev, g, fi, frases, W // 2, y_trad, "tp_bold", trad)
            continue
        n_dest += 1
        fim = _fim(frases, fi, 0.3)
        ws = [_esc(w["w"].strip(",.!?;:")) for w in g]
        ki = _chave(g)
        resto = [i for i in range(len(g)) if i != ki]
        forte = max(resto, key=lambda i: len(ws[i])) if resto else None
        negativo = n_dest % 3 == 2           # 1 a cada 3 destaques: manuscrita em negativo (sem faixa escura)
        script = n_dest % 2 == 1
        tempos = [_ini(frases, fi, w, 0.05) for w in g]
        b_size, f_size, k_size = int(u * 0.15), int(u * 0.07), int(u * 0.24)
        papel = ["k" if i == ki else ("b" if i == forte else "f") for i in range(len(g))]
        linhas, y, i = [], y0, 0
        while i < len(g):          # linhas na ordem da fala: palavra forte e chave sozinhas, finas juntas
            j = i + 1
            if papel[i] == "f":
                while j < len(g) and papel[j] == "f":
                    j += 1
            idx = list(range(i, j))
            if papel[i] == "b":
                linhas.append((idx, "tp_black", b_size, "#FFFFFF", y, str.lower))
                y += int(b_size * 0.62)
            elif papel[i] == "f":
                linhas.append((idx, "tp_fina", f_size, "#FFFFFF", y, str.lower))
                y += int(f_size * 0.85)
            else:
                ks = k_size if script else int(k_size * 0.75)
                linhas.append((idx, "tp_script" if script else "tp_serif", ks, "#F2B705", y + int(ks * 0.05), str))
                y += int(ks * 0.5)
            i = j
        for idx, fonte, size, cor, ly, caixa_txt in linhas:
            t_ev = min(tempos[i] for i in idx)
            vida = int((fim - t_ev) * 1000)
            txt = _linha(idx, [caixa_txt(w) for w in ws], tempos, t_ev, ent)
            saida = "{" + B + "an5" + B + f"pos({W // 2},{ly})" + B + f"t({vida - 120},{vida}," + B + "alpha&HFF&" + B + "blur14)}"
            if negativo and idx == [ki]:   # branco no fundo preto -> a mistura diferença inverte o vídeo
                neg.append(_dlg(t_ev, fim, saida + _tag(fonte, size, "#FFFFFF", B + "bord0" + B + "shad0") + txt))
            else:
                sombra = B + "shad3" + B + "4a&H88&" if fonte != "tp_script" else B + "shad2" + B + "4a&HA0&"
                ev.append(_dlg(t_ev, fim, saida + _tag(fonte, size, cor, sombra + B + "bord0") + txt, 1))
        clicks.append(tempos[ki] + 0.03)     # clique só na palavra-chave do destaque
    return ev, clicks, neg


# ------------------------------------------------------------------ D) Thiago Finch ("Todo bem-sucedido tem seus segredos")
# Estudo 04/12/26 (REFERENCIA\Todo bem-sucedido tem seus segredos..mp4, 720x1280), medido nos quadros:
# - frase normal: sans SemiBold branca (~5% da largura), caixa como falada, no peito (y ~0,56); cada palavra
#   entra cinza translúcida e fica branca quando é falada;
# - destaque NA LINHA ("e até lógicas", "pra casa manifestar"): a palavra forte em serif itálica (Apple Garamond)
#   na mesma linha, ~1,3x maior, cor creme/dourada;
# - destaque GRANDE (encaixes da referência), frase pequena (~3,6%) colada na palavra grande (~19%):
#     "isso é um / traço"      frase alinhada à ESQUERDA da palavra, palavra sans Bold branca;
#     "entre / pessoas"        frase alinhada à DIREITA da palavra;
#     "qual lado da / moeda"   palavra em serif itálica colorida;
#     "pessoas / de / sucesso" duas palavras empilhadas: sans grande + "de" pequeno + serif grande sobrepondo;
#   a palavra grande entra com desfoque + fade (~0,25 s) e clique.
# - pedido do dono: serif de destaque em DOURADO SUAVE; o resto igual à referência.
FINCH_OURO = "#E6C48F"
_FONT_DIR = Path.home() / "AppData/Local/Microsoft/Windows/Fonts"
_FINCH_ARQ = {"fi_semi": "Inter-SemiBold.ttf", "fi_bold": "Inter-Bold.ttf", "fi_serif": "AppleGaramond-Italic.ttf",
              "fa_semi": "Inter-SemiBold.ttf", "fa_bold": "Inter-Bold.ttf",
              "fa_serif": str(Path(__file__).with_name("fonts") / "InstrumentSerif-Regular.ttf")}
_LIGA = {"de", "do", "da", "dos", "das", "e", "ou", "em", "no", "na"}


def _largura(texto: str, fonte: str, fs: float, fsp: float = 0.0) -> float:
    """Largura em px como o libass desenha (\\fs = altura da linha = ascendente + descendente)."""
    try:
        from PIL import ImageFont
        arq = _FONT_DIR / _FINCH_ARQ[fonte]
        f1 = ImageFont.truetype(str(arq), 1000)
        a, d = f1.getmetrics()
        em = fs * 1000 / (a + d)
        f = ImageFont.truetype(str(arq), max(1, int(round(em))))
        return float(f.getlength(texto)) + fsp * max(0, len(texto) - 1)
    except Exception:
        return fs * 0.5 * len(texto)


def finch(words, W, H, **_):
    from .destaque import IMPACTO, _limpa
    from .captions import STOPWORDS
    ev, clicks = [], []
    u = (W if H >= W else H * 0.9) * _escala()   # tamanho e posições juntos (nada desalinhado)
    norm = int(u * 0.062)          # frase normal (fs do libass)
    topo_sz = int(u * 0.046)       # frase pequena colada na palavra grande
    big = int(u * 0.235)           # palavra grande
    liga_sz = int(u * 0.068)       # "de"/"e" entre as duas palavras empilhadas (dono 04/12: estava pequeno demais)
    cx = W // 2
    y_norm = int(H * (0.585 if H >= W else 0.80))
    y_key = int(H * (0.575 if H >= W else 0.62))
    sombra = B + "bord0" + B + "shad1" + B + "4a&HA0&"

    forte = lambda w: _limpa(w["w"]) not in STOPWORDS and len(_limpa(w["w"])) >= 3
    grupos = _grupos(words, 4)
    seq = []   # ("t", bloco, None) | ("d", grupo, (k, k2)) k2 = 2ª palavra grande empilhada
    for tipo, g in grupos:
        if tipo == "t":
            seq.append(("t", g, None))
            continue
        k = _chave(g)
        ini = max(0, k - 4)
        if ini:
            seq += [("t", b, None) for b in _blocos(g[:ini], 4)]
        fim_d, k2 = k + 1, None
        marcado = next((i for i, w in enumerate(g) if w.get("k2")), None)   # par escolhido em app/destaque.py
        if marcado is not None and marcado > k:
            k2, fim_d = marcado, marcado + 1
        elif k + 2 < len(g) and _limpa(g[k + 1]["w"]) in _LIGA and forte(g[k + 2]):
            k2, fim_d = k + 2, k + 3            # "pessoas de sucesso"
        elif k + 1 < len(g) and forte(g[k + 1]) and g[k + 1]["s"] - g[k]["e"] < 0.35:
            k2, fim_d = k + 1, k + 2            # "qualquer coisa", "místico esotérico"
        seq.append(("d", g[ini:fim_d], (k - ini, None if k2 is None else k2 - ini)))
        if fim_d < len(g):
            seq += [("t", b, None) for b in _blocos(g[fim_d:], 4)]
    frases = [g for _, g, _ in seq]

    def ent(ms):   # entra cinza translúcida e fica branca quando é falada
        return (B + "blur1.5" + B + f"t({ms},{ms + 90}," + B + "alpha&H90&)"
                + B + f"t({ms + 100},{ms + 230}," + B + "alpha&H00&" + B + "blur0)")

    def grande(t0, fim, x, y, an, fonte, cor, txt, layer=1, sz=big):
        vida = int((fim - t0) * 1000)
        fsp = -sz * (0.035 if fonte == "fi_bold" else 0.01)
        anim = ("{" + B + f"an{an}" + B + f"move({x:.0f},{y + int(H * 0.01)},{x:.0f},{y},0,260)"
                + B + "alpha&HFF&" + B + "blur7" + B + "t(0,250," + B + "alpha&H00&" + B + "blur0)"
                + B + f"t({max(0, vida - 140)},{vida}," + B + "alpha&HFF&" + B + "blur4)}")
        ev.append(_dlg(t0, fim, anim + _tag(fonte, sz, cor, B + "bord0" + B + "shad2" + B + "4a&H90&"
                                             + B + f"fsp{fsp:.1f}") + txt, layer))
        return _largura(txt, fonte, sz, fsp)

    ult_inline, n_dest = -10.0, 0
    for fi, (tipo, g, ks) in enumerate(seq):
        fim = _fim(frases, fi)
        ws = [_esc(w["w"].strip()) for w in g]
        tempos = [_ini(frases, fi, w) for w in g]
        if tipo == "t":
            # palavra forte da frase normal em serif itálica dourada na mesma linha (no máx. 1 a cada ~4 s)
            cand = [i for i, w in enumerate(g) if _limpa(w["w"]) in IMPACTO
                    or (len(_limpa(w["w"])) >= 8 and _limpa(w["w"]) not in STOPWORDS)]
            inl = cand[-1] if cand and len(g) >= 2 and g[0]["s"] - ult_inline > 4.0 else None
            base = _tag("fi_semi", norm, "#FFFFFF", sombra + B + f"fsp{-norm * 0.01:.1f}")
            serif = _tag("fi_serif", int(norm * 1.3), FINCH_OURO, sombra)
            partes = []
            for i in range(len(g)):
                ms = max(0, int((tempos[i] - tempos[0]) * 1000))
                a = "{" + B + "alpha&HFF&" + ent(ms) + "}"
                partes.append(serif + a + ws[i].strip(",.!?;:") + base if i == inl else a + ws[i])
            if inl is not None:
                ult_inline = g[inl]["s"]
                clicks.append(tempos[inl] + 0.03)
            pos = "{" + B + "an5" + B + f"pos({cx},{y_norm})}}"
            ev.append(_dlg(tempos[0], fim, pos + base + " ".join(partes)))
            continue

        # ---- destaque grande com os encaixes da referência
        k, k2 = ks
        n_dest += 1
        # par empilhado: 1ª palavra sans grande e a 2ª na serif dourada (modelo do dono: sofrimento / e / dor)
        # PADRÃO fixo (dono 04/12/26: nada aleatório): palavra grande sempre sans branca; no par, a 2ª é a serif dourada
        serif_k = g[k].get("kf") == "serif"
        f_k, c_k = ("fi_serif", FINCH_OURO) if serif_k else ("fi_bold", "#FFFFFF")
        pk = ws[k].strip(",.!?;:").lower()
        t_k = _ini(frases, fi, g[k], 0.05)
        sz_k = big if len(pk) <= 8 else int(big * 8 / len(pk))
        lw = _largura(pk, f_k, sz_k, -sz_k * (0.035 if f_k == "fi_bold" else 0.01))
        if lw > W * 0.9:
            sz_k = int(sz_k * W * 0.9 / lw)
        y_k = y_key if k2 is None else y_key - int(sz_k * 0.28)
        largura_k = grande(t_k, fim, cx, y_k, 5, f_k, c_k, pk, sz=sz_k)
        esq, dir_ = cx - largura_k / 2, cx + largura_k / 2
        # 2ª palavra grande empilhada (sempre na outra fonte) + "de" pequeno
        if k2 is not None:
            f2, c2 = ("fi_bold", "#FFFFFF") if serif_k else ("fi_serif", FINCH_OURO)
            p2 = ws[k2].strip(",.!?;:").lower()
            sz2 = sz_k if len(p2) <= 8 else int(sz_k * 8 / len(p2))
            y2 = y_k + int(sz_k * 0.58)
            t2 = _ini(frases, fi, g[k2], 0.05)
            l2 = _largura(p2, f2, sz2)
            x2 = min(dir_ - l2 / 2 + sz_k * 0.06, W - l2 / 2 - W * 0.04)
            grande(t2, fim, x2, y2, 5, f2, c2, p2, layer=2, sz=sz2)
            clicks.append(t2 + 0.03)
            if k2 - k == 2:
                ms = 0
                ev.append(_dlg(tempos[k + 1], fim, "{" + B + "an6" + B + f"pos({x2 - l2 / 2 - liga_sz * 0.35:.0f},"
                               f"{y2 + sz2 * 0.06:.0f})" + B + "alpha&HFF&" + ent(ms) + "}"
                               + _tag("fi_semi", liga_sz, "#FFFFFF", sombra) + ws[k + 1].lower()))
        # frase pequena colada em cima, alinhada à esquerda ou à direita da palavra grande
        topo = list(range(0, k))
        if topo:
            t_ev = tempos[topo[0]]
            fsp = -topo_sz * 0.01
            txt = _linha(topo, ws, tempos, t_ev, ent)
            lt = _largura(" ".join(ws[i] for i in topo), "fi_semi", topo_sz, fsp)
            if lt > largura_k:            # frase maior que a palavra: centralizada
                x, an = cx, 2
            else:                         # padrão: sempre alinhada à esquerda da palavra grande ("isso é um / traço")
                x, an = esq + sz_k * 0.04, 1
            y = y_k - int(sz_k * (0.30 if f_k == "fi_bold" else 0.24))
            pos = "{" + B + f"an{an}" + B + f"pos({x:.0f},{y})}}"
            ev.append(_dlg(t_ev, fim, pos + _tag("fi_semi", topo_sz, "#FFFFFF", sombra + B + f"fsp{fsp:.1f}") + txt))
        clicks.append(t_k + 0.03)
    return ev, clicks, []


# ------------------------------------------------------------------ F) Flávio Augusto (04/12/26)
# Medido em REFERENCIA\Flavio Augusto - cortes de podcast que vendem.mp4 (corte dentro de um celular, 720x1280):
#   frase normal: Inter SemiBold branca pequena (~5% da largura), letras juntas, 1 a 3 palavras no peito,
#   cada palavra aparece quando é falada;
#   destaque: palavra GRANDE em azul-lavanda degradê (esquerda #7C88FF -> direita #D9DCFF), escrita LETRA A LETRA
#   (~0,05 s por letra, cada letra entra com desfoque), serif itálica ("banalizado", "mágico") ou sans pesada
#   ("abandonadas", "da mentira"); a frase pequena fica colada e cruzando a palavra grande: o começo em cima à
#   esquerda e o fim embaixo à direita ("como isso / banalizado / é muito", "mágico / nada de").
#   Saída: some de uma vez. Padrão fixo (dono: nada aleatório): a fonte da palavra grande segue o tipo da palavra.
FLAVIO_CORES = ("#7C88FF", "#D9DCFF")
_ADJ = ("ado", "ada", "ados", "adas", "ido", "ida", "ico", "ica", "icos", "icas", "ivo", "iva", "oso", "osa", "vel")


def _mistura(c1: str, c2: str, t: float) -> str:
    a = [int(c1[i:i + 2], 16) for i in (1, 3, 5)]
    b = [int(c2[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x + (y - x) * t):02X}" for x, y in zip(a, b))


def flavio(words, W, H, **_):
    from .destaque import _limpa
    ev, clicks = [], []
    u = (W if H >= W else H * 0.9) * _escala()
    norm = int(u * 0.052)          # frase normal
    peq = int(u * 0.050)           # frase pequena colada no destaque
    big = int(u * 0.20)            # palavra grande
    cx = W // 2
    y_norm = int(H * (0.60 if H >= W else 0.80))
    y_key = int(H * (0.60 if H >= W else 0.62))
    sombra = B + "bord0" + B + "shad1" + B + "4a&HA0&"
    grupos = _grupos(words, 3)
    seq = []
    for tipo, g in grupos:
        if tipo == "t":
            seq.append(("t", g, None))
            continue
        k = _chave(g)
        ini = max(0, k - 4)
        if ini:
            seq += [("t", b, None) for b in _blocos(g[:ini], 3)]
        seq.append(("d", g[ini:k + 1], k - ini))
        if k + 1 < len(g):
            seq += [("t", b, None) for b in _blocos(g[k + 1:], 3)]
    frases = [g for _, g, _ in seq]

    def aparece(ms):
        return B + f"t({ms},{ms + 90}," + B + "alpha&H00&)"

    for fi, (tipo, g, k) in enumerate(seq):
        fim = _fim(frases, fi)
        ws = [_esc(w["w"].strip()) for w in g]
        tempos = [_ini(frases, fi, w) for w in g]
        if tipo == "t":
            txt = _linha(range(len(g)), ws, tempos, tempos[0], aparece)
            pos = "{" + B + "an5" + B + f"pos({cx},{y_norm})}}"
            ev.append(_dlg(tempos[0], fim, pos + _tag("fa_semi", norm, "#FFFFFF", sombra + B + f"fsp{-norm * 0.03:.1f}") + txt))
            clicks.append((tempos[0] + 0.03, 0.45))   # tique baixinho a cada frase nova (legenda dinâmica, dono 04/12/26)
            continue
        # ---- destaque: palavra grande letra a letra, degradê azul-lavanda
        pk = ws[k].strip(",.!?;:")
        limpa = _limpa(pk)
        serif = limpa.endswith(_ADJ)
        fonte = "fa_serif" if serif else "fa_bold"
        txt_k = pk.lower() if serif else pk.lower()
        fsp = -big * (0.01 if serif else 0.05)
        sz = big
        lw = _largura(txt_k, fonte, sz, fsp)
        if lw > W * 0.86:
            sz = int(sz * W * 0.86 / lw)
            fsp = -sz * (0.01 if serif else 0.05)
            lw = _largura(txt_k, fonte, sz, fsp)
        t_k = _ini(frases, fi, g[k], 0.05)
        dur_letra = max(0.03, min(0.06, (g[k]["e"] - g[k]["s"]) / max(1, len(txt_k))))
        partes = []
        for i, ch in enumerate(txt_k):
            ms = int(i * dur_letra * 1000)
            cor = _ass_color(_mistura(*FLAVIO_CORES, i / max(1, len(txt_k) - 1)))
            partes.append("{" + B + f"1c{cor}" + B + "alpha&HFF&" + B + "blur6" + B + f"t({ms},{ms + 140},"
                          + B + "alpha&H00&" + B + "blur0)}" + _esc(ch))
        pos = "{" + B + "an5" + B + f"pos({cx},{y_key})}}"
        ev.append(_dlg(t_k, fim, pos + _tag(fonte, sz, "#FFFFFF", B + "bord0" + B + "shad2" + B + "4a&H80&"
                                             + B + f"fsp{fsp:.1f}") + "".join(partes), 1))
        clicks.append(t_k + 0.03)
        esq, dir_ = cx - lw / 2, cx + lw / 2
        # ---- frase pequena colada e cruzando: até 2 palavras embaixo à direita; mais que isso, o começo vai
        # em cima à esquerda e o resto embaixo à direita (sempre igual)
        antes = list(range(0, k))
        if antes:
            cima = antes[:len(antes) - 2] if len(antes) > 2 else []
            baixo = antes[len(cima):]
            fs_p = -peq * 0.03
            if cima:
                t0 = tempos[cima[0]]
                p_ = "{" + B + "an1" + B + f"pos({esq + sz * 0.10:.0f},{y_key - sz * 0.22:.0f})}}"
                ev.append(_dlg(t0, fim, p_ + _tag("fa_semi", peq, "#FFFFFF", sombra + B + f"fsp{fs_p:.1f}")
                               + _linha(cima, ws, tempos, t0, aparece), 2))
            if baixo:
                t0 = tempos[baixo[0]]
                p_ = "{" + B + "an9" + B + f"pos({dir_ - sz * 0.04:.0f},{y_key + sz * 0.12:.0f})}}"
                ev.append(_dlg(t0, fim, p_ + _tag("fa_semi", peq, "#FFFFFF", sombra + B + f"fsp{fs_p:.1f}")
                               + _linha(baixo, ws, tempos, t0, aparece), 2))
    return ev, clicks, []


def cabecalho(W: int, H: int) -> list[str]:
    return ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}", "WrapStyle: 2",
            "ScaledBorderAndShadow: yes", "", "[V4+ Styles]",
            "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, "
            "Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, "
            "MarginR, MarginV, Encoding",
            "Style: Cap,Arial,60,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1",
            "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]


def gerar(formato: str, words: list[dict], W: int, H: int, pasta: Path, **kw) -> dict:
    """Escreve legenda.ass (e legenda_neg.ass se houver negativo). Devolve {'ass', 'neg', 'clicks', 'blocos'}."""
    fn = {"fernando": fernando, "cinema": cinema, "tipografico": tipografico, "finch": finch, "flavio": flavio}[formato]
    aj = ajustes_do_estilo(kw.pop("estilo", None))
    esc_extra = float(kw.pop("escala", 1.0) or 1.0)   # Shorts com fundo: legenda menor (dono 04/12/26)
    if abs(esc_extra - 1) > 0.01:
        aj = {**aj, "escala": aj.get("escala", 1.0) * esc_extra}
    _ajuste.v = aj
    try:
        ev, clicks, neg = fn(words, W, H, **kw)
    finally:
        _ajuste.v = None
    ass = pasta / "legenda.ass"
    ass.write_text("\n".join(cabecalho(W, H) + ev) + "\n", encoding="utf-8")
    neg_path = None
    if neg:
        neg_path = pasta / "legenda_neg.ass"
        neg_path.write_text("\n".join(cabecalho(W, H) + neg) + "\n", encoding="utf-8")
    try:
        from . import fontes
        for fam in FAMILIAS + ((aj["fonte"],) if aj.get("fonte") else ()):
            fontes.copiar_para(fam, pasta / "fontes")
    except Exception:
        pass
    return {"ass": ass, "neg": neg_path, "clicks": clicks, "blocos": len(ev)}


def sons(clicks: list[float], total: float, destino: Path) -> Path | None:
    """Clique curto e discreto (no estilo do "click" do CapCut) só nas palavras-chave dos destaques.
    Sintetizado aqui (sem banco de sons de terceiros)."""
    import wave
    import numpy as np
    if not clicks:
        return None
    sr = 48000
    out = np.zeros(int((total + 1) * sr), dtype=np.float32)
    rng = np.random.default_rng(7)
    n = int(0.03 * sr)
    tt = np.arange(n) / sr
    click = (np.sin(2 * np.pi * 2600 * tt) * np.exp(-tt * 260) * 0.55
             + rng.normal(0, 1, n) * np.exp(-tt * 900) * 0.35).astype(np.float32)
    for c in clicks:   # float = clique normal; (tempo, ganho) = mais baixo ou mais alto
        t, ganho = c if isinstance(c, (tuple, list)) else (c, 1.0)
        i = int(t * sr)
        if 0 <= i < len(out) - n:
            out[i:i + n] += click * 0.35 * ganho
    out = np.clip(out, -1, 1)
    with wave.open(str(destino), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes((out * 32767).astype(np.int16).tobytes())
    return destino
