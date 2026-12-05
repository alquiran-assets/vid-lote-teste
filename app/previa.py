"""Prévia rápida de um formato NO VÍDEO DO DONO: ~8 s do vídeo dele já no formato (vertical ou horizontal)
com a legenda do formato, para ele clicar nos cartões e ver como vai ficar antes de gerar.

Fica em cache em UPLOADS/<id>/previas/<formato>_<saida>_<versão>.mp4 (a versão muda quando o código da
legenda ou o estilo mudam). Um render de prévia por vez (PC nunca a 100%).
"""
import hashlib
import json
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path

from . import captions, correcoes, destaque, estilos_ref, faces, formatos, media, settings, store, uploads
from .config import CACHE, FFMPEG, PYTHON, UPLOADS

DUR = 8.0
SAIDAS = {"vertical": (720, 1280), "horizontal": (1280, 720), "fundo": (720, 1280)}   # fundo: deitado inteiro no 9:16 com fundo desfocado
_trava = threading.Lock()


def _versao(est: dict | None, saida: str) -> str:
    base = Path(estilos_ref.__file__)
    h = hashlib.sha1()
    for p in (base, Path(captions.__file__), Path(__file__), Path(destaque.__file__)):
        h.update(str(p.stat().st_mtime_ns).encode())
    h.update(json.dumps(est or {}, sort_keys=True).encode())
    h.update(saida.encode())
    return h.hexdigest()[:10]


def _trecho(up: dict) -> float:
    """Começo do trecho: um pouco depois do início (pula a abertura), sem passar do fim."""
    d = float(up["duration"])
    return 0.0 if d <= DUR + 2 else min(d * 0.2, d - DUR - 0.5)


def _palavras(up: dict, ini: float, pasta: Path, dur: float = DUR) -> list[dict]:
    """Palavras do trecho no tempo da prévia (0..DUR). Usa a transcrição do vídeo inteiro se já existir."""
    cfg = settings.get_settings() if hasattr(settings, "get_settings") else {}
    modelo = (cfg or {}).get("whisper_model") or "medium"
    for f in sorted((CACHE / up["id"]).glob(f"transcript_{modelo}_*.json")) if (CACHE / up["id"]).is_dir() else []:
        if f.stem.endswith(("_original", "_precisa", "_antes")):
            continue
        tr = store.read_json(f)
        if tr:
            tr = correcoes.corrigir(tr, store.read_json(f.with_name(f.stem + "_original.json")))
            return correcoes.corrigir_palavras([{"w": w["w"], "s": w["s"] - ini, "e": w["e"] - ini, **({"forcar": True} if w.get("forcar") else {})} for sg in tr.get("segments", [])
                                                for w in sg.get("words", []) if ini - 0.05 <= w["s"] and w["e"] <= ini + dur])
    guardada = UPLOADS / up["id"] / "previas" / f"palavras_{modelo}_{ini:.2f}_{dur:.1f}.json"   # mesmo trecho em todos os formatos
    if guardada.exists():
        return correcoes.corrigir_palavras(store.read_json(guardada) or [])
    wav = pasta / "a.wav"
    subprocess.run([FFMPEG, "-v", "error", "-nostdin", "-y", "-ss", f"{ini:.3f}", "-t", f"{dur:.3f}",
                    "-i", str(uploads.file_path(up)), "-vn", "-ac", "1", "-ar", "16000", str(wav)],
                   check=True, creationflags=media.CREATE_NO_WINDOW)
    out = pasta / "tr.json"
    worker = Path(__file__).with_name("transcribe_worker.py")
    lang = (cfg or {}).get("language") or "pt"
    subprocess.run([PYTHON, str(worker), str(wav), str(out), modelo, lang, "4"], check=True,
                   capture_output=True, creationflags=media.CREATE_NO_WINDOW)
    tr = json.loads(out.read_text(encoding="utf-8"))
    words = [{"w": w["w"], "s": w["s"], "e": w["e"]} for sg in tr.get("segments", []) for w in sg.get("words", [])]
    store.write_json(guardada, words)
    return correcoes.corrigir_palavras([dict(w) for w in words])


def _garante_destaque(words: list[dict]):
    """Em 8 s o destaque pode não aparecer: marca a frase com a palavra mais forte para o dono ver o estilo."""
    if not words or any(w.get("d") is not None and 0.8 <= w["s"] <= DUR - 3 for w in words):
        return
    for w in words:   # destaque fora da janela visível: troca por um no começo
        w.pop("d", None)
        w.pop("k", None)
    cand = [i for i, w in enumerate(words) if destaque._limpa(w["w"]) not in captions.STOPWORDS
            and len(destaque._limpa(w["w"])) >= 4 and 0.8 <= w["s"] <= DUR - 3]
    if not cand:
        return
    k = max(cand, key=lambda i: (destaque._limpa(words[i]["w"]) in destaque.IMPACTO, len(words[i]["w"])))
    for i in range(max(0, k - 3), k + 1):
        words[i]["d"] = 0
    words[k]["k"] = True


def _quem(up: dict):
    """Quem fala (voz + roupa), igual ao vídeo final; fica no mesmo cache do vídeo final (falantes.json)."""
    if not up.get("has_audio"):
        return None
    try:
        from . import engine, falantes
        fcache = CACHE / up["id"] / "falantes_v2.json"
        fd = store.read_json(fcache)
        if not fd:
            src = uploads.file_path(up)
            wav = engine.audio_wav(up["id"], src)
            diar = falantes.diarizar(wav)
            fd = {"diar": diar, "protos": falantes.protos_com_memoria(wav, src, up["width"], up["height"], diar, threading.Event())}
            store.write_json(fcache, fd)
        return ([tuple(x) for x in fd["diar"]], fd["protos"])
    except Exception:
        return None


def _marcas_do_video(up: dict, ini: float, words: list[dict], formato: str | None = None) -> bool:
    """Marca o destaque como no vídeo final: escolhido na fala INTEIRA (transcrição completa) e copiado
    para as palavras do trecho. Devolve False quando ainda não há transcrição completa."""
    cfg = settings.get_settings()
    f = CACHE / up["id"] / f"transcript_{cfg.get('whisper_model') or 'medium'}_{cfg.get('language') or 'pt'}.json"
    tr = correcoes.corrigir(store.read_json(f), store.read_json(f.with_name(f.stem + "_original.json"))) if f.exists() else None
    if not tr:
        return False
    todas = [dict(w) for sg in tr.get("segments", []) for w in sg.get("words", [])]
    destaque.marcar(todas, [sg["text"] for sg in tr.get("segments", [])], **destaque.params(formato))
    por_tempo = {round(w["s"] - ini, 2): w for w in todas}
    achou = False
    for w in words:
        o = por_tempo.get(round(w["s"], 2))
        if o:
            for k in ("d", "k", "k2"):
                if k in o:
                    w[k] = o[k]
                    achou = True
    return achou


def _filtro_video(up: dict, ini: float, saida: str, aspect: str) -> str:
    W, H = SAIDAS[saida]
    sw, sh = up["width"], up["height"]
    if saida == "fundo":   # vídeo inteiro no meio do 9:16, fundo desfocado
        return (f"split[a][b];[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=30:5[bg];"
                f"[b]scale={W}:-2[fg];[bg][fg]overlay=0:(H-h)/2")
    if aspect == "cinema":   # faixa 16:9 no meio do 9:16, cor fechada
        fh = int(W * 9 / 16) // 2 * 2
        return (f"scale={W}:{fh}:force_original_aspect_ratio=increase,crop={W}:{fh},"
                f"eq=contrast=1.08:saturation=0.88:brightness=-0.02,pad={W}:{H}:0:{(H - fh) // 2}:black")
    if (sw / sh > 1) == (W / H > 1):   # mesma orientação: só ajusta
        return f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}"
    if saida == "vertical":   # deitado -> em pé: recorta seguindo o rosto
        # mesmo rastreio do vídeo final (rosto de quem fala, inclusive de perfil)
        tr = faces.speaker_track(uploads.file_path(up), sw, sh, ini, ini + DUR)
        cx, _ = faces.speaker_center(tr, ini, ini + DUR, quem=_quem(up))
        cw = int(sh * W / H) // 2 * 2
        x = int(min(max(cx * sw - cw / 2, 0), sw - cw)) // 2 * 2
        return f"crop={cw}:{sh}:{x}:0,scale={W}:{H}"
    # em pé -> deitado: modelo "fundo desfocado" (aprovado pelo dono em 04/12/26)
    return (f"split[a][b];[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=30:5[bg];"
            f"[b]scale=-2:{H}[fg];[bg][fg]overlay=(W-w)/2:0")


def _legenda(fmt: dict | None, legenda: str | None) -> dict | None:
    """None = a legenda do próprio formato (sem formato: o estilo salvo); "" = sem legenda; nome = um estilo da lista."""
    if legenda is None:
        return fmt.get("caption_style") if fmt else settings.get_caption_style()
    if legenda == "":
        return None
    est = next((s for s in captions.BASE_STYLES if s["name"] == legenda), None)
    if est is None:
        raise ValueError("Legenda não encontrada.")
    return est


# opções da barra lateral que mudam a prévia (o resto vem do formato)
EXTRAS = ("cut_silence", "silence_level", "captions", "music", "music_id", "denoise", "movimento", "foco_falante",
          "brand", "color", "apoio", "apoio_pb", "sem_efeitos")


def _opcoes(fmt: dict | None, extra: dict | None) -> dict:
    o = dict((fmt or {}).get("options") or {})
    for k in EXTRAS:
        if extra and k in extra:
            o[k] = extra[k]
    o = settings.normalize_options(o)
    o["music_id"] = (extra or {}).get("music_id") if o["music"] else None
    if not isinstance(o["music_id"], str) or not o["music_id"].replace("-", "").replace("_", "").isalnum():
        o["music"], o["music_id"] = False, None
    return o


def _marca_arquivos(o: dict, uid: str) -> list:
    """Arquivos que a prévia lê além do vídeo (entram na assinatura do cache)."""
    from . import engine
    fs = []
    if o["music"]:
        fs.append(engine._music_path(o["music_id"]))
    if o["brand"]:
        fs.append(settings.brand_logo_path())
    marcas = [f"{f.name}:{f.stat().st_size}:{f.stat().st_mtime_ns}" for f in fs if f]
    if o.get("apoio"):   # a prévia refaz quando entra/sai asset ou muda etiqueta
        from . import apoio
        marcas.append(json.dumps(apoio.listar(uid), sort_keys=True))
        marcas.append(str(Path(apoio.__file__).stat().st_mtime_ns))
    return marcas


def _ini_apoio(up: dict, ini: float, assets: list) -> float:
    """Com a biblioteca ligada, a prévia começa um pouco antes da 1ª vez em que a fala cita um asset
    (usa a transcrição completa quando já existe), para o dono ver o encaixe."""
    from . import apoio
    cfg = settings.get_settings()
    f = CACHE / up["id"] / f"transcript_{cfg.get('whisper_model') or 'medium'}_{cfg.get('language') or 'pt'}.json"
    tr = correcoes.corrigir(store.read_json(f), store.read_json(f.with_name(f.stem + "_original.json"))) if f.exists() else None
    if not tr:
        return ini
    todas = [{"w": w["w"], "s": w["s"], "e": w["e"]} for sg in tr.get("segments", []) for w in sg.get("words", [])]
    evs = apoio.encaixar(todas, assets, float(up["duration"]))
    if not evs:
        return ini
    return max(0.0, min(evs[0]["t0"] - 2.5, float(up["duration"]) - DUR - 0.5))


def _segmentos(up: dict, ini: float, janela: float, nivel: str, pasta: Path) -> list[tuple[float, float]]:
    """Trechos com fala dentro da janela (tempo relativo ao início), cortados até somar DUR."""
    from . import engine
    wav = pasta / "e.wav"
    subprocess.run([FFMPEG, "-v", "error", "-nostdin", "-y", "-ss", f"{ini:.3f}", "-t", f"{janela:.3f}",
                    "-i", str(uploads.file_path(up)), "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(wav)],
                   check=True, creationflags=media.CREATE_NO_WINDOW)
    segs, _ = engine.speech_segments(engine.energy_db(wav), 0.0, janela, nivel)
    out, tot = [], 0.0
    for s, e in segs:
        if tot >= DUR - 0.05:
            break
        e = min(e, s + DUR - tot)
        out.append((s, e))
        tot += e - s
    return out or [(0.0, DUR)]


def gerar(uid: str, formato_id: str | None, saida: str, legenda: str | None = None, extra: dict | None = None,
          estilo: dict | None = None) -> Path:
    """Prévia de ~8 s. Sem `extra`: só formato + legenda (cartões). Com `extra`: também os ajustes da barra
    lateral (cortar silêncio, música, ruído, movimento, câmera em quem fala, marca e cor)."""
    if saida not in SAIDAS:
        raise ValueError("Escolha vertical ou horizontal.")
    up = uploads.get(uid)
    if not up:
        raise FileNotFoundError("Vídeo não encontrado.")
    fmt = None
    if formato_id:
        fmt = next((f for f in formatos.listar() if f["id"] == formato_id), None)
        if not fmt:
            raise ValueError("Formato não encontrado.")
    o = _opcoes(fmt, extra)
    aspect = (fmt or {}).get("options", {}).get("aspect", "9:16")
    if aspect == "cinema" and saida != "vertical":
        aspect = "9:16"
    if not extra:   # cartão: só formato e legenda
        o.update(cut_silence=False, music=False, denoise=False, movimento=False, foco_falante=False, brand=False,
                 color=None, captions=True, apoio=False)
    est = (estilo if estilo is not None else _legenda(fmt, legenda)) if o["captions"] else None
    dest_dir = UPLOADS / uid / "previas"
    ini = _trecho(up)
    if o.get("apoio") and up.get("has_audio"):
        from . import apoio
        assets = apoio.listar(uid)
        if assets:
            ini = _ini_apoio(up, ini, assets)
    assinatura = json.dumps({"o": o, "m": _marca_arquivos(o, uid), "ini": round(ini, 2),
                             "b": settings.get_brand() if o["brand"] else None}, sort_keys=True, default=str)
    from . import engine, color as color_mod
    h = hashlib.sha1((_versao(est, saida) + assinatura).encode())
    for p in (Path(engine.__file__), Path(color_mod.__file__)):
        h.update(str(p.stat().st_mtime_ns).encode())
    dest = dest_dir / f"{formato_id or 'livre'}_{saida}_{h.hexdigest()[:12]}.mp4"
    if dest.exists():
        return dest
    with _trava:
        if dest.exists():
            return dest
        dest_dir.mkdir(parents=True, exist_ok=True)
        velhas = sorted(dest_dir.glob("*.mp4"), key=lambda p: p.stat().st_mtime)
        for velho in velhas[:-60]:   # guarda as 60 prévias mais novas (são nossas, refazem em segundos)
            velho.unlink(missing_ok=True)
        pasta = Path(tempfile.mkdtemp(prefix="previa_"))
        try:
            _render(up, o, est, saida, aspect, pasta, ini)
            shutil.move(str(pasta / "out.mp4"), dest)
        finally:
            shutil.rmtree(pasta, ignore_errors=True)
    return dest


def _render(up: dict, o: dict, est: dict | None, saida: str, aspect: str, pasta: Path, ini: float | None = None):
    from . import engine, color as color_mod
    ini = _trecho(up) if ini is None else ini
    W, H = SAIDAS[saida]
    tem_audio = bool(up.get("has_audio"))
    janela = DUR
    if o["cut_silence"] and tem_audio:
        janela = min(DUR + 3.0, max(DUR, float(up["duration"]) - ini - 0.05))
        segs = _segmentos(up, ini, janela, o["silence_level"], pasta)
    else:
        segs = [(0.0, DUR)]
    total = sum(e - s for s, e in segs)
    vf = _filtro_video(up, ini, saida, aspect)
    sw, sh = up["width"], up["height"]
    f, n = [], len(segs)
    vl = "".join(f"[v{i}]" for i in range(n))
    f.append(f"[0:v]split={n}{vl}" if n > 1 else "[0:v]null[v0]")
    if tem_audio:
        al = "".join(f"[a{i}]" for i in range(n))
        f.append(f"[0:a]asplit={n}{al}" if n > 1 else "[0:a]anull[a0]")
    pares = []
    for i, (s, e) in enumerate(segs):
        f.append(f"[v{i}]trim=start={s:.3f}:end={e:.3f},setpts=PTS-STARTPTS[vt{i}]")
        pares.append(f"[vt{i}]")
        if tem_audio:
            fade = min(0.012, (e - s) / 4)
            f.append(f"[a{i}]atrim=start={s:.3f}:end={e:.3f},asetpts=PTS-STARTPTS,"
                     f"afade=t=in:d={fade:.3f},afade=t=out:st={e - s - fade:.3f}:d={fade:.3f}[at{i}]")
            pares.append(f"[at{i}]")
    f.append(f"{''.join(pares)}concat=n={n}:v=1:a={1 if tem_audio else 0}[vc]" + ("[ac]" if tem_audio else ""))
    f.append(f"[vc]{vf}[vb]")
    v = "vb"
    # câmera em quem fala na mesma orientação: fecha no rosto (~20% da largura), como no vídeo final
    if o["foco_falante"] and (sw / sh > 1) == (W / H > 1) and aspect != "cinema" and saida != "fundo":
        tr = faces.speaker_track(uploads.file_path(up), sw, sh, ini, ini + DUR)
        cx, cy, fw = faces.speaker_center(tr, ini, ini + DUR, quem=_quem(up), tamanho=True)
        z = min(1.85, max(1.0, 0.20 / fw)) if fw > 0 else 1.0
        cy = max(0.0, cy - 0.7 * fw * sw / sh) if fw > 0 else cy   # nunca cortar a cabeça
        if z > 1.01:
            cw, ch = int(W / z) // 2 * 2, int(H / z) // 2 * 2
            x = int(min(max(cx * W - cw / 2, 0), W - cw))
            y = int(min(max(cy * H - ch / 2, 0), H - ch))
            f.append(f"[{v}]crop={cw}:{ch}:{x}:{y},scale={W}:{H}:flags=lanczos,setsar=1[vff]")
            v = "vff"
    if o["movimento"]:   # câmera viva bem suave (igual ao vídeo final)
        z = "1.03+0.012*sin(2*PI*(on/30)/14)"
        f.append(f"[{v}]fps=30,scale={W * 2}:{H * 2}:flags=bicubic,zoompan=z='{z}':x='iw/2-(iw/zoom/2)'"
                 f":y='ih/2-(ih/zoom/2)':d=1:s={W}x{H}:fps=30,setsar=1[vm]")
        v = "vm"
    cor = color_mod.build_filter(o.get("color"))
    if cor:
        f.append(f"[{v}]{cor}[vcor]")
        v = "vcor"
    entradas = ["-ss", f"{ini:.3f}", "-t", f"{janela:.3f}", "-i", str(uploads.file_path(up))]
    idx = 1
    logo = settings.brand_logo_path() if o["brand"] else None
    if logo:
        b = settings.get_brand()
        entradas += ["-i", str(logo)]
        lw = int(W * float(b.get("logo_size", 0.14))) // 2 * 2
        op = min(max(float(b.get("logo_opacity", 0.85)), 0.05), 1.0)
        m = int(min(W, H) * 0.04)
        pos = {"top-left": (f"{m}", f"{m}"), "top-right": (f"W-w-{m}", f"{m}"),
               "bottom-left": (f"{m}", f"H-h-{m}"), "bottom-right": (f"W-w-{m}", f"H-h-{m}")}
        x, y = pos.get(b.get("logo_position"), pos["top-right"])
        f.append(f"[{idx}:v]scale={lw}:-1,format=rgba,colorchannelmixer=aa={op:.2f}[lg]")
        f.append(f"[{v}][lg]overlay={x}:{y}:eof_action=repeat[vl]")
        v, idx = "vl", idx + 1
    # biblioteca de apoio: encaixes pela fala (mesmas regras do vídeo final)
    apoio_evs = []
    if o.get("apoio") and tem_audio and not o.get("motion"):
        from . import apoio
        assets = apoio.listar(up["id"])
        if assets:
            palavras_a = captions.remap_words([{"words": _palavras(up, ini, pasta, janela)}], segs)
            apoio_evs = apoio.encaixar([w for w in palavras_a if w["e"] <= total + 0.05], assets, total)
            if apoio_evs:
                v, idx = apoio.aplicar(f, entradas, idx, v, apoio_evs, up["id"], W, H, 30.0, bool(o.get("apoio_pb")))
    # legenda no tempo já cortado
    ass, clicks = None, []
    if est and tem_audio and not o.get("motion"):
        brutas = _palavras(up, ini, pasta, janela)
        do_video = est.get("formato") in estilos_ref.FORMATOS and _marcas_do_video(up, ini, brutas, est.get("formato"))
        words = captions.remap_words([{"words": brutas}], segs) if brutas else []
        words = [w for w in words if w["e"] <= total + 0.05]
        if words:
            if est.get("formato") in estilos_ref.FORMATOS:
                if not do_video:
                    destaque.marcar(words, [" ".join(w["w"] for w in words)], intervalo=3.0)
                    _garante_destaque(words)
                kw = {"faixa": (0, H)}
                if aspect == "cinema":
                    fh = int(W * 9 / 16)
                    kw = {"faixa": ((H - fh) // 2, (H + fh) // 2)}
                r = estilos_ref.gerar(est["formato"], words, W, H, pasta, estilo=est,
                                      escala=0.7 if saida == "fundo" else 1.0, **kw)
                ass, clicks = r["ass"], r["clicks"]
            else:
                ass = pasta / "legenda.ass"
                st_leg = {**est, "size": int(est.get("size", 78) * 0.75)} if saida == "fundo" else est
                captions.build_ass([dict(w) for w in words], st_leg, W, H, ass)
    if apoio_evs and est and est.get("formato") in estilos_ref.FORMATOS:   # clique em cada entrada, como no final
        clicks = list(clicks) + [e["t0"] for e in apoio_evs]
    if ass:
        fdir = ":fontsdir=fontes" if (pasta / "fontes").is_dir() else ""
        f.append(f"[{v}]ass={ass.name}{fdir}[vs]")
        v = "vs"
    f.append(f"[{v}]format=yuv420p[vout]")
    a = "ac" if tem_audio else None
    if a and o["denoise"]:
        f.append(f"[{a}]highpass=f=80,afftdn=nf=-25[adn]")
        a = "adn"
    musica = engine._music_path(o["music_id"]) if o["music"] else None
    if musica:
        entradas += ["-stream_loop", "-1", "-i", str(musica)]
        cfg = settings.get_settings()
        if a is None:
            f.append(f"anullsrc=r=48000:cl=stereo,atrim=0:{total:.3f}[sil]")
            a = "sil"
        a = engine.music_mix(f, a, idx, tem_audio, total, cfg.get("music_volume", 0.18))
        idx += 1
    sons = estilos_ref.sons(clicks, total, pasta / "sons.wav") if clicks and not o.get("sem_efeitos") else None
    if sons and a:
        entradas += ["-i", sons.name]
        f.append(f"[{idx}:a]volume=0.9[s];[{a}][s]amix=inputs=2:normalize=0:duration=first[amx]")
        a, idx = "amx", idx + 1
    (pasta / "filtro.txt").write_text(";\n".join(f), encoding="utf-8")
    cmd = [FFMPEG, "-v", "error", "-nostdin", "-y", *entradas, "-/filter_complex", "filtro.txt", "-map", "[vout]"]
    if a:
        cmd += ["-map", f"[{a}]"]
    cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-c:a", "aac", "-b:a", "128k",
            "-movflags", "+faststart", "-threads", "4", "-t", f"{total:.3f}", "out.mp4"]
    r = subprocess.run(cmd, cwd=pasta, capture_output=True, creationflags=media.CREATE_NO_WINDOW)
    if r.returncode != 0:
        raise RuntimeError(r.stderr.decode("utf-8", "replace")[-400:])
