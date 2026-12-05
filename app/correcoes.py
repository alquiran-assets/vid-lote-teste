"""Correções de palavras que o Whisper erra sempre (lista do dono, cresce a cada erro que ele aponta).

Vale para a legenda do vídeo final e para a prévia. Mantém a pontuação e a maiúscula da palavra original.
Arquivo extra opcional: data/correcoes.json no formato {"errado": "certo"}.
"""
import unicodedata

from . import store
from .config import DATA

FIXAS = {
    # 04/12/26, Vídeo 1 (trabalho vem de tortura): palavra latina "tripalium"
    "tripalum": "tripálium",
    "tripálum": "tripálium",
    "tripalium": "tripálium",
    "tripalimão": "tripálium",
    "tripalimao": "tripálium",
    "tripalimon": "tripálium",
    "tripalimón": "tripálium",
    "tripalim": "tripálium",
}
PONT = ",.!?;:…\"'()"


def _tabela() -> dict:
    extra = store.read_json(DATA / "correcoes.json", {}) or {}
    t = dict(FIXAS)
    t.update({str(k).lower(): str(v) for k, v in extra.items() if k and v})
    return t


def _palavra(w: str, t: dict) -> str:
    ini = len(w) - len(w.lstrip(PONT))
    fim = len(w.rstrip(PONT))
    nucleo = w[ini:fim]
    certo = t.get(unicodedata.normalize("NFC", nucleo.lower()))
    if not certo:
        return w
    if nucleo[:1].isupper():
        certo = certo[:1].upper() + certo[1:]
    return w[:ini] + certo + w[fim:]


def _juntar_hifen(words: list) -> list:
    """O Whisper às vezes separa "segunda -feira" em duas palavras: a que começa com hífen cola na anterior."""
    out = []
    for w in words:
        if out and w["w"].startswith("-") and len(w["w"]) > 1:
            out[-1]["w"] += w["w"]
            out[-1]["e"] = w.get("e", out[-1]["e"])
        else:
            out.append(w)
    return out


def _caixa_alta(s: str) -> bool:
    letras = [c for c in s if c.isalpha()]
    return len(letras) >= 2 and all(c.isupper() for c in letras)


def _caixa_alta_vira_destaque(tr: dict, original: dict | None) -> None:
    """Palavra que o dono digitou em CAIXA ALTA no "Ajustar legenda" = destaque forçado (w["forcar"]), e no vídeo
    ela sai normal. Vale também para legenda ajustada antes da tela gravar a marca (04/12/26).
    Sigla que o Whisper já escreveu em caixa alta (está igual na transcrição original) não conta."""
    siglas = set()
    for sg in (original or {}).get("segments", []):
        for w in sg.get("words", []):
            if _caixa_alta(w["w"]):
                siglas.add(w["w"].strip(PONT))
    segs_o = (original or {}).get("segments", [])
    for si, sg in enumerate(tr.get("segments", [])):
        ws = sg.get("words", [])
        wo = segs_o[si].get("words", []) if si < len(segs_o) else []
        mesma = len(wo) == len(ws)
        for i, w in enumerate(ws):
            if w.get("forcar") or not _caixa_alta(w["w"]) or w["w"].strip(PONT) in siglas:
                continue
            o = wo[i]["w"] if mesma else ""
            if o and o.lower() == w["w"].lower():
                w["w"] = o          # a mesma palavra: volta exatamente como estava escrita (o texto não muda)
            else:                   # palavra que o dono corrigiu: escrita normal (maiúscula só em nome/início de frase)
                base = w["w"].lower()
                ini = i == 0 or ws[i - 1]["w"][-1:] in ".?!"
                w["w"] = base[:1].upper() + base[1:] if (ini or o[:1].isupper()) else base
            w["forcar"] = True


def corrigir(tr: dict, original: dict | None = None) -> dict:
    """Corrige as palavras da transcrição (no lugar) e devolve a mesma transcrição.
    original: a transcrição de antes do 1º ajuste do dono (para saber o que ele escreveu em caixa alta)."""
    if not tr:
        return tr
    t = _tabela()
    if original is not None:
        _caixa_alta_vira_destaque(tr, original)
    for sg in tr.get("segments", []):
        if sg.get("words"):
            sg["words"] = _juntar_hifen(sg["words"])
        for w in sg.get("words", []):
            w["w"] = _palavra(w["w"], t)
        sg["text"] = " ".join(w["w"] for w in sg.get("words", [])) or sg.get("text", "")
    return tr


def corrigir_palavras(words: list[dict]) -> list[dict]:
    t = _tabela()
    words = _juntar_hifen(words)
    for w in words:
        w["w"] = _palavra(w["w"], t)
    return words
