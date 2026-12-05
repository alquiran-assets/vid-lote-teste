"""Momentos cruciais da fala: quais frases merecem destaque (legenda especial, zoom e clique).

Lê o roteiro inteiro (transcrição do vídeo todo) para saber o que é assunto central e escolhe, no trecho
editado, poucas frases fortes: palavra rara no vídeo mas repetida no trecho (tema), palavras de impacto
(dor, sonho, erro, preço...), números, perguntas e frases que fecham um raciocínio. No máximo uma a cada
~6 s, para não virar efeito aleatório. Marca nas palavras: "d" (id da frase em destaque) e "k" (palavra-chave).
"""
import math
import re
from collections import Counter

from .captions import STOPWORDS

IMPACTO = set("""
sofrimento dor tortura segredo erro erros nunca sempre sonho sonhos objetivo objetivos preço dinheiro sucesso
motivação motivo propósito medo verdade ninguém vida amor paixão problema resultado resultados crescer
crescimento excelência liderança líder família importante maior melhor pior primeiro único desmotivados
desmotivado oportunidade marca futuro passado prateleira delegar confiança harmonia reconhecer
aposentadoria disciplina milhão mil fofoca escutar coração vencer vitória sacrifício trabalho
""".split())


def _limpa(w: str) -> str:
    return re.sub(r"[^\wáéíóúâêôãõçà]", "", w.lower())


def _frases(words: list[dict], maximo: int = 7, pausa: float = 0.45) -> list[list[int]]:
    out, cur = [], []
    for i, w in enumerate(words):
        if cur and (len(cur) >= maximo or w["s"] - words[cur[-1]]["e"] > pausa or words[cur[-1]]["w"][-1:] in ".?!"):
            out.append(cur)
            cur = []
        cur.append(i)
    if cur:
        out.append(cur)
    return out


def params(formato: str | None) -> dict:
    """Frequência do destaque por formato. Flávio Augusto: mais dinâmico (dono 04/12/26): 1 a cada ~3 s e mais
    frases entram (os 55% mais fortes), em vez de 1 a cada ~6 s e os 30% mais fortes."""
    return {"intervalo": 3.0, "quantil": 0.45} if formato == "flavio" else {}


def marcar(words: list[dict], roteiro: list[str], intervalo: float = 6.0, quantil: float = 0.7) -> list[tuple[float, float]]:
    """words: palavras do trecho (tempo do arquivo). roteiro: textos de todas as frases do vídeo.
    Marca as palavras e devolve as janelas [(início, fim)] das frases em destaque."""
    if not words:
        return []
    df = Counter()
    for t in roteiro:
        df.update(set(_limpa(x) for x in t.split()))
    n_docs = max(1, len(roteiro))
    no_trecho = Counter(_limpa(w["w"]) for w in words)

    def peso(w):
        c = _limpa(w["w"])
        if len(c) < 3 or c in STOPWORDS:
            return 0.0
        p = math.log((n_docs + 1) / (df[c] + 1)) * 0.35            # raro no vídeo = assunto específico
        p += 0.6 * min(no_trecho[c] - 1, 2)                          # repetido no trecho = tema da fala
        p += 1.6 if c in IMPACTO else 0.0
        p += 1.2 if c.isdigit() or "%" in w["w"] else 0.0
        p += min(len(c), 10) * 0.05
        return p

    frases = _frases(words)
    notas = []
    for fi, idx in enumerate(frases):
        ps = [peso(words[i]) for i in idx]
        final = words[idx[-1]]["w"][-1:]
        nota = max(ps) + 0.25 * sum(ps) / len(ps) + (0.8 if final == "?" else 0) + (0.4 if final in ".!" else 0)
        if len(idx) < 2:
            nota -= 1.0
        notas.append((nota, fi, idx[ps.index(max(ps))]))
    corte = sorted(n for n, _, _ in notas)[int(len(notas) * quantil)] if notas else 0   # só os mais fortes (padrão 30%)
    janelas, escolhidas = [], []
    for nota, fi, ki in sorted(notas, reverse=True):
        if nota < corte or nota <= 1.5:
            continue
        ini, fim = words[frases[fi][0]]["s"], words[frases[fi][-1]]["e"]
        if any(abs(ini - a) < intervalo for a, _ in janelas):
            continue
        janelas.append((ini, fim))
        escolhidas.append((fi, ki))
    # pares fortes primeiro (modelo do dono, 04/12/26, Vídeo 1): "instrumento / romano", "instrumento de tortura",
    # "sofrimento e dor" -> 1ª palavra grande, conector pequeno, 2ª palavra grande na outra fonte, empilhadas
    pares = _pares(words, df)
    jan_par, ok = [], []
    for i, j in pares:   # pares em sequência podem (instrumento de tortura / sofrimento e dor), sem se encostar
        if jan_par and words[i]["s"] < jan_par[-1][1] - 0.02:
            continue
        jan_par.append((words[i]["s"], words[j]["e"]))
        ok.append((i, j))
    pares = ok
    # frases comuns só onde não há par perto (nada poluído: no máx. 1 a cada ~6 s)
    janelas2, escolhidas2 = [], []
    for (ini, fim), (fi, ki) in zip(janelas, escolhidas):
        if any(abs(ini - a) < intervalo * 0.6 or (a <= ini <= b) for a, b in jan_par):
            continue
        janelas2.append((ini, fim))
        escolhidas2.append((fi, ki))
    for fi, ki in escolhidas2:
        for i in frases[fi]:
            words[i]["d"] = fi
        words[ki]["k"] = True
    usados = set()
    for n, (i, j) in enumerate(pares):
        if i in usados:
            continue
        fi = next(f for f, idx in enumerate(frases) if i in idx)
        ini_f = max(frases[fi][0], i - 3, max(usados, default=-1) + 1)   # até 3 palavras pequenas em cima ("que era um"), sem pegar o par anterior
        for x in range(ini_f, j + 1):
            words[x]["d"] = 1000 + n
            usados.add(x)
        words[i]["k"] = True
        words[j]["k2"] = True
    return sorted(janelas2 + jan_par + _forcadas(words, frases))


def _forcadas(words: list[dict], frases: list[list[int]]) -> list[tuple[float, float]]:
    """Palavras que o dono escreveu em CAIXA ALTA na tela "Ajustar legenda" (w["forcar"]) viram destaque, mesmo que a
    escolha automática tenha passado por elas (dono 04/12/26). Valem mais que o automático e não contam no intervalo.
    Sem limite: cada palavra marcada vira o seu destaque, mesmo várias na mesma frase (dono 04/12/26).
    Duas forçadas coladas ("instrumento de TORTURA") viram par."""
    jan = []
    for fi, idx in enumerate(frases):
        fz = [i for i in idx if words[i].get("forcar")]
        if not fz:
            continue
        for i in idx:   # a escolha do dono substitui o destaque automático desta frase
            for k in ("d", "k", "k2"):
                words[i].pop(k, None)
        unidades, n = [], 0   # (chave, 2ª do par ou None)
        while n < len(fz):
            a = fz[n]
            b = fz[n + 1] if n + 1 < len(fz) else None
            if b is not None and (b - a == 1 or (b - a == 2 and _limpa(words[a + 1]["w"]) in LIGA)):
                unidades.append((a, b))
                n += 2
            else:
                unidades.append((a, None))
                n += 1
        ini = idx[0]
        for u, (a, b) in enumerate(unidades):   # cada destaque leva as palavras desde o anterior até ele
            fim = (b or a) if u < len(unidades) - 1 else idx[-1]
            gid = 6000 + fi * 50 + u
            for x in range(ini, fim + 1):
                words[x]["d"] = gid
            words[a]["k"] = True
            if b is not None:
                words[b]["k2"] = True
            jan.append((words[ini]["s"], words[fim]["e"]))
            ini = fim + 1
    return jan


LIGA = {"de", "do", "da", "dos", "das", "e"}


# palavras comuns demais para virar par de destaque
COMUNS = set("""
muito muita muitos muitas pessoa pessoas gente coisa coisas realmente vezes vez sempre agora hoje ainda assim
então porque quando depois antes aqui outro outra outros outras mesmo mesma tudo todos todas nada cada dizer
falar fazer ficar passar saber sabem disse olha legal tem temos ter tinha palavra exemplo forma jeito parte
estamos estou somos vamos está estão foram fosse seria pode podem
""".split())


def _pares(words: list[dict], df: Counter) -> list[tuple[int, int]]:
    """Pares de palavras fortes ditas juntas, fechando a frase: "X de Y" / "X e Y" (alguma é de impacto) ou
    "X Y" seguidas e específicas do assunto (ex.: "instrumento romano,")."""
    def forte(c):
        return len(c) >= 3 and c not in STOPWORDS and c not in COMUNS

    def especifica(c):   # rara no vídeo inteiro (assunto) e não curta
        return len(c) >= 5 and df[c] <= 2

    def fecha(k):        # a 2ª palavra fecha a frase: pontuação ou pausa depois dela
        if words[k]["w"][-1:] in ",.?!;:":
            return True
        return k + 1 >= len(words) or words[k + 1]["s"] - words[k]["e"] > 0.25

    out = []
    n = len(words)
    for i in range(n - 1):
        a = _limpa(words[i]["w"])
        if not forte(a) or words[i]["w"][-1:] in ",.?!" or words[i + 1]["w"].startswith("-"):
            continue
        nome = lambda k: k > 0 and words[k]["w"][:1].isupper() and words[k - 1]["w"][-1:] not in ".?!"   # nome próprio
        if nome(i) or nome(i + 1):
            continue
        b1 = _limpa(words[i + 1]["w"])
        if i + 2 < n and b1 in LIGA:
            b = _limpa(words[i + 2]["w"])
            perto = words[i + 2]["s"] - words[i]["e"] < 0.9
            if forte(b) and perto and fecha(i + 2) and (a in IMPACTO or b in IMPACTO):
                out.append((i, i + 2))
            continue
        if forte(b1) and words[i + 1]["s"] - words[i]["e"] < 0.5 and fecha(i + 1) and especifica(a) and especifica(b1):
            out.append((i, i + 1))
    return out
