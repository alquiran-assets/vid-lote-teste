"""Análise completa de vídeo longo (podcast, aula, entrevista): roteiro, etapas, pontos-chave e títulos por Short.

Duas camadas:
1. Local (sempre, grátis): divide a fala em etapas pela troca de assunto (TextTiling: compara o vocabulário
   de blocos vizinhos e corta onde ele muda mais), tira as palavras-chave de cada etapa (TF-IDF), escolhe as
   frases mais fortes como pontos-chave e monta títulos a partir das frases de gancho de cada corte.
2. IA (só se o dono ligar): manda a transcrição com tempos para o Claude Code instalado no PC (`claude -p`),
   que devolve resumo, etapas, pontos-chave e cortes com 5 títulos virais cada. Os tempos voltam presos às
   frases reais da transcrição.
"""
import json
import math
import re
import shutil
import subprocess
from collections import Counter

from .media import CREATE_NO_WINDOW, MediaError
from .shorts import HOOK_WORDS, _hook_score

STOP = set("""
a o e é de do da dos das que em no na nos nas um uma uns umas por para pra pro com sem se sua seu suas seus
mais mas como quando onde porque então isso esse essa este esta isto aquilo aquele aquela ele ela eles elas
eu tu você vocês nós a gente gente ali aqui lá já não sim muito muita muitos muitas pouco tudo todo toda todos
todas também ainda depois antes agora assim mesmo mesma bem tá tô né aí ser ter estar fazer foi era são tem
tinha está estou estava vai vou vamos ia isso aí cara tipo coisa coisas sabe falar fala falou disse dizer
acho acredito realmente gente então porque qual quais quem dele dela deles delas meu minha meus minhas nosso
nossa teu tua lhe lhes me te nos vos ao aos à às pelo pela pelos pelas num numa entre sobre até desde
sempre nunca hoje ontem amanhã outro outra outros outras cada qualquer algum alguma nenhum nenhuma
fica ficar ficou pode podem poder posso deve dever vez vezes ano anos dia dias hora horas
""".split())


def _tokens(text: str) -> list[str]:
    return [w for w in re.findall(r"[a-záéíóúâêôãõçà]{4,}", text.lower()) if w not in STOP]


def _fmt(t: float) -> str:
    t = int(max(0, t))
    return f"{t // 3600}:{t % 3600 // 60:02d}:{t % 60:02d}" if t >= 3600 else f"{t // 60}:{t % 60:02d}"


def frases(transcript: dict) -> list[dict]:
    """Frases com tempo: segmentos do Whisper, juntando os muito curtos ao seguinte."""
    out, buf = [], None
    for s in transcript.get("segments", []):
        txt = s["text"].strip()
        if not txt:
            continue
        if buf is None:
            buf = {"ini": s["start"], "fim": s["end"], "texto": txt}
        else:
            buf["fim"], buf["texto"] = s["end"], buf["texto"] + " " + txt
        if len(buf["texto"].split()) >= 5 or buf["texto"].rstrip()[-1:] in ".!?":
            out.append(buf)
            buf = None
    if buf:
        out.append(buf)
    return out


def _cos(a: Counter, b: Counter) -> float:
    if not a or not b:
        return 0.0
    num = sum(a[k] * b[k] for k in a.keys() & b.keys())
    return num / (math.sqrt(sum(v * v for v in a.values())) * math.sqrt(sum(v * v for v in b.values())) or 1)


def etapas(fr: list[dict], dur: float, bloco: float = 45.0) -> list[dict]:
    """TextTiling: blocos de ~45 s, similaridade entre janelas vizinhas, corte nos vales mais fundos."""
    if not fr:
        return []
    blocos, atual, ini = [], [], fr[0]["ini"]
    for f in fr:
        atual.append(f)
        if f["fim"] - ini >= bloco:
            blocos.append(atual)
            atual, ini = [], f["fim"]
    if atual:
        blocos.append(atual)
    vec = [Counter(t for f in b for t in _tokens(f["texto"])) for b in blocos]
    n = len(blocos)
    alvo = max(1, min(12, round(dur / 240)))  # ~1 etapa a cada 4 min
    if n < 4 or alvo == 1:
        cortes = []
    else:
        k = 3
        sims = []
        for i in range(1, n):
            esq = sum(vec[max(0, i - k):i], Counter())
            dir_ = sum(vec[i:i + k], Counter())
            sims.append(_cos(esq, dir_))
        prof = []
        for i, s in enumerate(sims):
            l = max(sims[:i + 1])
            r = max(sims[i:])
            prof.append((l - s) + (r - s))
        ordem = sorted(range(len(prof)), key=lambda i: -prof[i])
        cortes = []
        min_blocos = max(2, int(120 / bloco))  # etapa com no mínimo ~2 min
        for i in ordem:
            b = i + 1
            if all(abs(b - c) >= min_blocos for c in cortes) and b >= min_blocos and n - b >= min_blocos:
                cortes.append(b)
            if len(cortes) >= alvo - 1:
                break
        cortes.sort()
    grupos, ant = [], 0
    for c in cortes + [n]:
        grupos.append([f for b in blocos[ant:c] for f in b])
        ant = c
    df = Counter()
    tfs = []
    for g in grupos:
        tf = Counter(t for f in g for t in _tokens(f["texto"]))
        tfs.append(tf)
        df.update(set(tf))
    out = []
    for i, (g, tf) in enumerate(zip(grupos, tfs)):
        peso = {t: c * math.log((len(grupos) + 1) / df[t]) for t, c in tf.items() if c >= 2}
        kws = [t for t, _ in sorted(peso.items(), key=lambda x: -x[1])[:6]]
        kset = set(kws)

        def nota(f):
            tk = _tokens(f["texto"])
            return (sum(1 for t in tk if t in kset) / (len(tk) ** 0.5 or 1)) + 0.6 * _hook_score(f["texto"])

        boas = [f for f in g if 6 <= len(f["texto"].split()) <= 40]
        top = sorted(boas or g, key=nota, reverse=True)[:4]
        titulo_f = max([f for f in g if 5 <= len(f["texto"].split()) <= 16] or g[:1], key=nota)
        out.append({
            "n": i + 1, "ini": round(g[0]["ini"], 2), "fim": round(g[-1]["fim"], 2),
            "titulo": " · ".join(k.capitalize() for k in kws[:3]) or _curto(titulo_f["texto"], 80),
            "palavras": kws,
            "pontos": [{"t": round(f["ini"], 2), "texto": _curto(f["texto"], 160)} for f in sorted(top, key=lambda f: f["ini"])],
        })
    return out


def _curto(t: str, n: int) -> str:
    t = re.sub(r"\s+", " ", t).strip()
    if len(t) > n:
        t = t[: n - 3].rsplit(" ", 1)[0] + "..."
    return t[:1].upper() + t[1:]


def titulos_locais(texto: str, kws: list[str]) -> list[str]:
    """Até 4 títulos tirados da própria fala do corte (gancho, pergunta, número, palavra-chave)."""
    fs = [f.strip() for f in re.split(r"(?<=[.!?])\s", texto) if 4 <= len(f.split()) <= 22]
    if not fs:
        return [_curto(texto, 70)]
    esc = []
    esc.append(max(fs[:6], key=_hook_score))
    esc += [f for f in fs if f.endswith("?")][:1]
    esc += [f for f in fs if re.search(r"\d", f)][:1]
    esc += [f for f in fs if set(_tokens(f)) & set(kws[:3])][:1]
    esc += [f for f in fs if set(re.findall(r"\w+", f.lower())) & HOOK_WORDS][:1]
    vistos, out = set(), []
    for f in esc:
        t = _curto(f, 90)
        if t.lower() not in vistos:
            vistos.add(t.lower())
            out.append(t)
    return out[:4]


def analisar_local(transcript: dict, dur: float, cands: list[dict]) -> dict:
    fr = frases(transcript)
    et = etapas(fr, dur)
    for c in cands:
        e = next((e for e in et if e["ini"] <= c["start"] < e["fim"] + 0.5), et[-1] if et else None)
        c["etapa"] = e["n"] if e else None
        c["titulos"] = titulos_locais(c.get("text", ""), e["palavras"] if e else [])
        c["title"] = c["titulos"][0] if c["titulos"] else c.get("title", "")
    resumo = " → ".join(e["titulo"] for e in et)
    return {"origem": "local", "duracao": round(dur, 2), "resumo": resumo, "etapas": et, "shorts": cands}


# ---------------------------------------------------------------- IA (Claude Code do PC, só com o dono ligando)

def claude_disponivel() -> bool:
    return bool(shutil.which("claude"))


PROMPT = """Você é editor-chefe de cortes virais (Shorts, Reels, TikTok) em português do Brasil.
Abaixo está a transcrição com tempos (em segundos) de um vídeo longo ({dur} min). Leia TUDO com calma.

Devolva SOMENTE um JSON válido, sem texto antes ou depois, neste formato:
{{"resumo": "3 a 5 frases sobre o vídeo",
  "etapas": [{{"ini": 0, "fim": 300, "titulo": "assunto da etapa", "pontos": ["ponto-chave 1", "ponto-chave 2", "ponto-chave 3"]}}],
  "shorts": [{{"ini": 123.4, "fim": 170.2, "gancho": "frase de abertura que prende", "por_que": "por que esse trecho prende",
              "titulos": ["5 títulos virais diferentes"]}}]}}

Regras:
- Etapas: a estrutura real do roteiro (abertura, cada assunto, encerramento), em ordem, cobrindo o vídeo todo.
- Shorts: de 6 a 10 cortes de 30 a 60 segundos. Cada corte começa numa frase que já prende sozinha (sem depender
  do que veio antes) e termina num pensamento completo. Prefira histórias, opiniões fortes, números, erros comuns,
  conselhos práticos e frases de impacto. Não repita trechos.
- Títulos: 5 por corte, até 70 caracteres, curiosidade e benefício claro, fiéis ao que é dito (nada inventado),
  sem clickbait mentiroso, estilos diferentes (pergunta, número, segredo/erro, frase forte dita no corte, promessa).
- Tempos sempre em segundos, usando os tempos da transcrição.

TRANSCRIÇÃO:
{texto}
"""


def _texto_ia(fr: list[dict]) -> str:
    return "\n".join(f"[{f['ini']:.1f}-{f['fim']:.1f}] {f['texto']}" for f in fr)


def _json_da_resposta(txt: str) -> dict:
    m = re.search(r"\{.*\}", txt, re.S)
    if not m:
        raise MediaError("A IA não devolveu a análise no formato esperado.")
    return json.loads(m.group(0))


def _prender(t: float, fr: list[dict], campo: str) -> float:
    return min((f[campo] for f in fr), key=lambda x: abs(x - t)) if fr else t


def analisar_ia(transcript: dict, dur: float, local: dict, score_fn, *, cancel_event=None, log_path=None,
                timeout: int = 900) -> dict:
    """Chama `claude -p` com a transcrição. score_fn(start, end) -> nota local do trecho."""
    exe = shutil.which("claude")
    if not exe:
        raise MediaError("Claude Code não encontrado neste PC.")
    fr = frases(transcript)
    prompt = PROMPT.format(dur=round(dur / 60), texto=_texto_ia(fr))
    proc = subprocess.Popen([exe, "-p", "--output-format", "json"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, creationflags=CREATE_NO_WINDOW, text=True, encoding="utf-8",
                            errors="replace")
    try:
        out, err = proc.communicate(prompt, timeout=timeout)
    except subprocess.TimeoutExpired:
        proc.kill()
        raise MediaError("A análise com IA demorou demais.")
    if log_path:
        with open(log_path, "a", encoding="utf-8") as fh:
            fh.write("[ia] " + (err or "")[-1500:] + "\n")
    if proc.returncode != 0:
        raise MediaError("A análise com IA falhou: " + (err or out or "")[-300:])
    try:
        bruto = json.loads(out).get("result", out)
    except json.JSONDecodeError:
        bruto = out
    data = _json_da_resposta(bruto)
    et = []
    for i, e in enumerate(data.get("etapas") or []):
        ini, fim = _prender(float(e.get("ini", 0)), fr, "ini"), _prender(float(e.get("fim", 0)), fr, "fim")
        et.append({"n": i + 1, "ini": round(ini, 2), "fim": round(fim, 2), "titulo": str(e.get("titulo", ""))[:120],
                   "palavras": [], "pontos": [{"t": None, "texto": str(p)[:200]} for p in (e.get("pontos") or [])][:6]})
    shorts = []
    for s in data.get("shorts") or []:
        ini, fim = _prender(float(s.get("ini", 0)), fr, "ini"), _prender(float(s.get("fim", 0)), fr, "fim")
        if fim - ini < 10 or fim - ini > 95:
            continue
        txt = " ".join(f["texto"] for f in fr if f["ini"] >= ini - 0.05 and f["fim"] <= fim + 0.05)
        tit = [str(t)[:90] for t in (s.get("titulos") or []) if str(t).strip()][:6]
        e = next((e for e in et if e["ini"] <= ini < e["fim"] + 0.5), None)
        shorts.append({"start": round(ini, 2), "end": round(fim, 2), "duration": round(fim - ini, 1),
                       "score": int(score_fn(ini, fim)), "title": tit[0] if tit else _curto(txt, 70), "titulos": tit,
                       "gancho": str(s.get("gancho", ""))[:200], "por_que": str(s.get("por_que", ""))[:300],
                       "text": txt[:400], "etapa": e["n"] if e else None})
    if not shorts:
        raise MediaError("A IA não sugeriu nenhum corte válido.")
    shorts.sort(key=lambda c: c["start"])
    for k, c in enumerate(shorts):
        c["id"] = f"c{k + 1}"
    return {"origem": "ia", "duracao": round(dur, 2), "resumo": str(data.get("resumo", ""))[:1500],
            "etapas": et or local["etapas"], "shorts": shorts}


def texto_legivel(an: dict, nome: str) -> str:
    """Relatório em txt (para a pasta do dono)."""
    ls = [f"ANÁLISE DO VÍDEO: {nome}", f"Origem da análise: {'IA (Claude)' if an['origem'] == 'ia' else 'local (regras)'}", ""]
    if an.get("resumo"):
        ls += ["RESUMO", an["resumo"], ""]
    ls.append("ROTEIRO (ETAPAS E PONTOS-CHAVE)")
    for e in an["etapas"]:
        ls.append(f"{e['n']}. [{_fmt(e['ini'])} - {_fmt(e['fim'])}] {e['titulo']}")
        for p in e["pontos"]:
            ls.append(f"   - {('[' + _fmt(p['t']) + '] ') if p.get('t') is not None else ''}{p['texto']}")
    ls += ["", "CORTES PARA SHORTS"]
    for i, c in enumerate(an["shorts"], 1):
        ls.append(f"CORTE {i} [{_fmt(c['start'])} - {_fmt(c['end'])}] ({c['end'] - c['start']:.0f} s, nota {c['score']})")
        if c.get("gancho"):
            ls.append(f"   Gancho: {c['gancho']}")
        if c.get("por_que"):
            ls.append(f"   Por que prende: {c['por_que']}")
        for t in c.get("titulos") or [c.get("title", "")]:
            ls.append(f"   * {t}")
        ls.append("")
    return "\n".join(ls)
