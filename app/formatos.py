"""Formatos de edição: cada referência que o dono manda vira um formato (opções + legenda + prévia).

Ao arrastar o vídeo, o dono escolhe o formato na tela de edição (com o vídeo de prévia) e clica em gerar.
Estudo de cada referência: skill edicao-vidlote. Prévias em web/previews/<id>.mp4.
"""
from .config import WEB

BASE = {"cut_silence": True, "silence_level": "leve", "captions": True}

FORMATOS = [
    {"id": "podcast-horizontal", "nome": "Podcast horizontal", "ref": "Câmera em quem fala",
     "desc": "Fecha em quem fala, troca quando o outro fala, legenda limpa e zoom só nos momentos fortes.",
     "legenda": "Ref. Fernando Luz",
     "options": {**BASE, "aspect": "original", "foco_falante": True, "movimento": True}},
    {"id": "ref-fernando", "nome": "Fernando Luz (Shorts)", "ref": "REFERENCIA\\AQOZ... (Base Captions)",
     "desc": "Vertical, legenda limpa e, nos momentos fortes, palavra-chave grande em serif com zoom.",
     "legenda": "Ref. Fernando Luz",
     "options": {**BASE, "aspect": "9:16", "movimento": True}},
    {"id": "ref-cinema", "nome": "Cinema lateral", "ref": "REFERENCIA\\quase morro sim...",
     "desc": "Faixa de cinema no vertical, palavras ao lado do rosto entrando com desfoque, câmera em quem fala.",
     "legenda": "Ref. Cinema lateral",
     "options": {**BASE, "aspect": "cinema", "foco_falante": True, "movimento": True}},
    {"id": "ref-tipografico", "nome": "Tipográfico", "ref": "REFERENCIA\\legenda tipografica e click",
     "desc": "Legenda limpa e, nos momentos fortes, bloco de fontes misturadas com clique.",
     "legenda": "Ref. Tipográfico",
     "options": {**BASE, "aspect": "9:16", "movimento": True}},
    {"id": "ref-finch", "nome": "Thiago Finch", "ref": "REFERENCIA\\Todo bem-sucedido tem seus segredos.",
     "desc": "Vertical, legenda branca pequena no peito e destaque em serif itálica dourada (Apple Garamond) com clique.",
     "legenda": "Ref. Thiago Finch",
     "options": {**BASE, "aspect": "9:16", "movimento": True}},
    {"id": "ref-flavio", "nome": "Flávio Augusto", "ref": "REFERENCIA\\Flavio Augusto - cortes de podcast que vendem.mp4",
     "desc": "Legenda branca pequena no peito e, nos momentos fortes, palavra grande azul-lavanda escrita letra a letra.",
     "legenda": "Ref. Flávio Augusto",
     "options": {**BASE, "aspect": "9:16", "movimento": True}},
    {"id": "motion-influencer", "nome": "Motion influencer", "ref": "REFERENCIA\\motion influencer",
     "desc": "Para quem fala sozinho na câmera: recorte da pessoa, fundo de estúdio, círculo, cartões e sons.",
     "legenda": None,
     "options": {**BASE, "aspect": "9:16", "motion": True}},
]


REMOVIDOS = {"ref-cinema"}   # o dono mandou tirar o Cinema lateral da ferramenta (04/12/26)


def listar() -> list[dict]:
    from .captions import BASE_STYLES
    out = []
    for f in FORMATOS:
        if f["id"] in REMOVIDOS:
            continue
        est = next((s for s in BASE_STYLES if s["name"] == f["legenda"]), None) if f["legenda"] else None
        previa = WEB / "previews" / f"{f['id']}.mp4"
        out.append({**f, "caption_style": est, "previa": f"/static/previews/{f['id']}.mp4" if previa.exists() else None})
    return out
