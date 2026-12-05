"""Sugestão de trechos para Shorts a partir da transcrição e da energia do áudio.

A nota (0 a 100) é uma estimativa por regras: ritmo da fala, energia da voz, gancho no começo
(pergunta, número, palavra forte) e pouco silêncio. Não é previsão de visualizações.
"""
import re

import numpy as np

HOOK_WORDS = {
    "segredo", "erro", "erros", "nunca", "ninguém", "ninguem", "dinheiro", "verdade", "pare", "cuidado",
    "importante", "melhor", "pior", "rápido", "rapido", "grátis", "gratis", "como", "porque", "por que",
    "atenção", "atencao", "dica", "dicas", "truque", "simples", "fácil", "facil", "resultado", "problema",
    "mentira", "incrível", "incrivel", "olha", "imagina", "sabia", "descobri", "aprendi",
}
MIN_LEN, MAX_LEN, IDEAL = 20.0, 60.0, 38.0


def _hook_score(text: str) -> float:
    t = text.lower()
    score = 0.0
    if "?" in text:
        score += 0.45
    if "!" in text:
        score += 0.15
    if re.search(r"\d", text):
        score += 0.2
    words = set(re.findall(r"[\wáéíóúâêôãõç]+", t))
    if words & HOOK_WORDS:
        score += 0.35
    return min(score, 1.0)


def _title(text: str) -> str:
    """Título do corte: a frase de gancho mais forte do trecho (pergunta, número, palavra forte), não só a primeira."""
    text = text.strip().strip("-–").strip()
    frases = [f.strip() for f in re.split(r"(?<=[.!?])\s", text) if len(f.split()) >= 3] or [text]
    # empate: fica a que aparece antes; frase longa demais perde um pouco
    first = max(frases[:6], key=lambda f: (_hook_score(f) - (0.15 if len(f) > 90 else 0), -frases.index(f)))
    if len(first) > 70:
        first = first[:67].rsplit(" ", 1)[0] + "..."
    return first[:1].upper() + first[1:]


def suggest(transcript: dict, db: np.ndarray, frame: float, duration: float, limit: int = 10) -> list:
    segs = transcript.get("segments", [])
    if duration < MIN_LEN + 5 or len(segs) < 2:
        return []
    global_db = float(np.percentile(db, 75)) if db.size else -30.0
    cands = []
    for i in range(len(segs)):
        start = segs[i]["start"]
        text_parts, n_words = [], 0
        for j in range(i, len(segs)):
            end = segs[j]["end"]
            text_parts.append(segs[j]["text"])
            n_words += len(segs[j]["words"])
            length = end - start
            if length > MAX_LEN:
                break
            if length < MIN_LEN:
                continue
            ends_sentence = segs[j]["text"].rstrip()[-1:] in ".!?"
            words = [w for k in range(i, j + 1) for w in segs[k]["words"]]
            spoken = sum(w["e"] - w["s"] for w in words)
            silence_ratio = max(0.0, 1 - spoken / length)
            pace = min(n_words / length / 3.2, 1.0)  # ~3 palavras/s já é fala bem dinâmica
            a, b = int(start / frame), int(end / frame)
            window = db[a:b] if b > a else db
            energy = float(np.clip((np.percentile(window, 75) - global_db + 6) / 12, 0, 1)) if window.size else 0.5
            hook = _hook_score(segs[i]["text"])
            fit = 1 - min(abs(length - IDEAL) / IDEAL, 1)
            score = 100 * (0.30 * pace + 0.20 * energy + 0.25 * hook + 0.15 * (1 - silence_ratio) + 0.10 * fit)
            if not ends_sentence:
                score -= 8
            cands.append({"start": round(start, 2), "end": round(end, 2), "score": int(max(0, min(score, 100))),
                          "title": _title(" ".join(text_parts)), "text": " ".join(text_parts).strip()[:400]})
    cands.sort(key=lambda c: -c["score"])
    chosen = []
    for c in cands:
        if all(c["end"] <= o["start"] or c["start"] >= o["end"] for o in chosen):
            chosen.append(c)
        if len(chosen) >= limit:
            break
    chosen.sort(key=lambda c: c["start"])
    for k, c in enumerate(chosen):
        c["id"] = f"c{k + 1}"
        c["duration"] = round(c["end"] - c["start"], 1)
    return chosen


def score_range(transcript: dict, db: np.ndarray, frame: float, start: float, end: float) -> int:
    """Mesma nota do suggest() para um trecho qualquer (usada nos cortes sugeridos pela IA)."""
    segs = [s for s in transcript.get("segments", []) if s["start"] >= start - 0.05 and s["end"] <= end + 0.05]
    length = max(0.1, end - start)
    if not segs:
        return 0
    words = [w for s in segs for w in s["words"]]
    spoken = sum(w["e"] - w["s"] for w in words)
    pace = min(len(words) / length / 3.2, 1.0)
    global_db = float(np.percentile(db, 75)) if db.size else -30.0
    a, b = int(start / frame), int(end / frame)
    window = db[a:b] if b > a else db
    energy = float(np.clip((np.percentile(window, 75) - global_db + 6) / 12, 0, 1)) if window.size else 0.5
    fit = 1 - min(abs(length - IDEAL) / IDEAL, 1)
    score = 100 * (0.30 * pace + 0.20 * energy + 0.25 * _hook_score(segs[0]["text"])
                   + 0.15 * (1 - max(0.0, 1 - spoken / length)) + 0.10 * fit)
    return int(max(0, min(score, 100)))


def suggest_texts(transcript: dict) -> dict:
    """Título e descrição sugeridos a partir da fala (para a tela Exportar)."""
    segs = transcript.get("segments", []) if transcript else []
    if not segs:
        return {"title": "", "description": "", "hashtags": []}
    full = " ".join(s["text"].strip() for s in segs)
    title = _title(segs[0]["text"])
    sentences = re.split(r"(?<=[.!?])\s", full)
    desc = " ".join(sentences[:3]).strip()
    stop = {"então", "porque", "quando", "assim", "também", "muito", "mesmo", "aqui", "agora", "isso", "esse",
            "essa", "você", "vocês", "gente", "coisa", "fazer", "sobre", "ainda", "depois", "antes", "tudo",
            "onde", "como", "para", "pra", "mais", "esta", "está", "estou", "tenho", "temos", "vamos", "aquele"}
    counts = {}
    for w in re.findall(r"[a-záéíóúâêôãõç]{5,}", full.lower()):
        if w not in stop:
            counts[w] = counts.get(w, 0) + 1
    tags = [f"#{w}" for w, c in sorted(counts.items(), key=lambda x: -x[1])[:5] if c >= 2]
    return {"title": title, "description": desc, "hashtags": tags}
