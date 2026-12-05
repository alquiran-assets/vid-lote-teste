"""Pipeline de edição automática."""
import shutil
import subprocess
import wave
from pathlib import Path

import numpy as np

from . import captions, faces, media, phrases, settings, store
from . import color as color_mod
from .config import CACHE, MUSIC, PYTHON, UPLOADS
from .media import Canceled, MediaError

SILENCE_LEVELS = {
    #          silêncio mínimo, folga em volta da fala
    "leve": (1.0, 0.25),
    "media": (0.55, 0.15),
    "forte": (0.32, 0.08),
}
FRAME = 0.02  # 20 ms por quadro de energia
QUALITY = {"alta": ("medium", 19), "media": ("veryfast", 21), "leve": ("veryfast", 25)}


# ---------------------------------------------------------------- análise de áudio

def audio_wav(upload_id: str, src: Path, cancel_event=None) -> Path:
    """Extrai (uma vez) o áudio mono 16 kHz do arquivo original."""
    d = CACHE / upload_id
    d.mkdir(parents=True, exist_ok=True)
    wav = d / "audio16k.wav"
    if wav.exists() and wav.stat().st_size > 44:
        return wav
    tmp = d / "audio16k.tmp.wav"
    dur = media.probe(src)["duration"]
    media.run_ffmpeg(["-i", src, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-f", "wav", tmp],
                     duration=dur, cancel_event=cancel_event)
    tmp.replace(wav)
    return wav


def energy_db(wav: Path) -> np.ndarray:
    with wave.open(str(wav), "rb") as w:
        sr = w.getframerate()
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    hop = int(sr * FRAME)
    n = len(data) // hop
    if n == 0:
        return np.full(1, -90.0)
    frames = data[: n * hop].reshape(n, hop)
    rms = np.sqrt(np.mean(frames ** 2, axis=1))
    return 20 * np.log10(rms + 1e-9)


def _runs(mask: np.ndarray):
    """Sequências contínuas [(início, fim)] de True em índices de quadro."""
    if mask.size == 0:
        return []
    m = np.concatenate([[False], mask, [False]]).astype(np.int8)
    d = np.diff(m)
    return list(zip(np.where(d == 1)[0], np.where(d == -1)[0]))


def speech_segments(db: np.ndarray, start: float, end: float, level: str) -> tuple[list, bool]:
    """Trechos com fala dentro de [start, end]. Devolve (trechos, encontrou_silencio)."""
    min_sil, pad = SILENCE_LEVELS.get(level, SILENCE_LEVELS["media"])
    a, b = int(start / FRAME), min(int(np.ceil(end / FRAME)), len(db))
    seg = db[a:b]
    if seg.size < 10:
        return [(start, end)], False
    noise, loud = np.percentile(seg, 10), np.percentile(seg, 95)
    if loud - noise < 8 or loud < -50:
        return [(start, end)], False
    thr = max(noise + 0.3 * (loud - noise), noise + 4)
    active = seg > thr
    # pausas curtas fazem parte da fala
    for s, e in _runs(~active):
        if (e - s) * FRAME < min_sil and s > 0 and e < active.size:
            active[s:e] = True
    # estalos isolados não são fala
    for s, e in _runs(active):
        if (e - s) * FRAME < 0.1:
            active[s:e] = False
    out = []
    for s, e in _runs(active):
        ts = max(start, start + s * FRAME - pad)
        te = min(end, start + e * FRAME + pad)
        if out and ts - out[-1][1] < 0.05:
            out[-1] = (out[-1][0], te)
        else:
            out.append((ts, te))
    out = [(s, e) for s, e in out if e - s >= 0.15]
    if sum(e - s for s, e in out) < 0.5:
        return [(start, end)], False
    return out, True


MAX_SEGMENTS = 600  # acima disso o filtro do ffmpeg fica pesado demais


def limit_segments(segs: list, limit: int) -> list:
    """Se houver trechos demais, mantém só os `limit-1` maiores cortes (junta as menores pausas)."""
    if len(segs) <= limit:
        return segs
    gaps = sorted(range(len(segs) - 1), key=lambda i: segs[i + 1][0] - segs[i][1], reverse=True)
    cut_after = set(gaps[: limit - 1])
    out = [list(segs[0])]
    for i in range(1, len(segs)):
        if i - 1 in cut_after:
            out.append(list(segs[i]))
        else:
            out[-1][1] = segs[i][1]
    return [tuple(s) for s in out]


def split_for_zoom(segs: list, words: list, max_len: float = 5.5) -> list:
    """Quebra trechos longos em pedaços (nas pausas entre palavras) para alternar o zoom."""
    gaps = sorted((words[i]["e"] + words[i + 1]["s"]) / 2 for i in range(len(words) - 1)) if words else []
    out = []
    for s, e in segs:
        cur = s
        while e - cur > max_len * 1.4:
            target = cur + max_len
            cands = [g for g in gaps if cur + 2.5 < g < e - 1.5]
            cut = min(cands, key=lambda g: abs(g - target)) if cands else target
            if abs(cut - target) > 2.5:
                cut = target
            out.append((cur, cut))
            cur = cut
        out.append((cur, e))
    return out


# ---------------------------------------------------------------- transcrição

def transcribe(upload_id: str, wav: Path, model: str, lang: str, on_progress, cancel_event, threads=None) -> dict:
    """Transcreve com Whisper (em cache por vídeo, modelo e idioma)."""
    cache = CACHE / upload_id / f"transcript_{model}_{lang}.json"
    data = store.read_json(cache)
    if data:
        on_progress(1.0)
        from . import correcoes
        orig = store.read_json(cache.with_name(cache.stem + "_original.json"))   # antes do ajuste do dono
        return correcoes.corrigir(data, orig)   # palavras que o Whisper erra sempre + CAIXA ALTA = destaque
    tmp = cache.with_suffix(".tmp.json")
    worker = Path(__file__).with_name("transcribe_worker.py")
    proc = subprocess.Popen([PYTHON, str(worker), str(wav), str(tmp), model, lang, str(threads or 0)], stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, creationflags=media.CREATE_NO_WINDOW)
    err = []
    import threading

    def _drain():
        for line in proc.stderr:
            err.append(line.decode("utf-8", "replace").rstrip())
            del err[:-60]

    t = threading.Thread(target=_drain, daemon=True)
    t.start()
    # O cancelamento também precisa responder enquanto o Whisper carrega o modelo
    # ou processa um trecho sem escrever novas linhas de progresso.
    from queue import Empty, Queue
    output = Queue()

    def _read_output():
        try:
            for line in proc.stdout:
                output.put(line)
        finally:
            output.put(None)

    reader = threading.Thread(target=_read_output, daemon=True)
    reader.start()
    try:
        while True:
            if cancel_event.is_set():
                proc.kill()
                raise Canceled()
            try:
                raw = output.get(timeout=0.2)
            except Empty:
                continue
            if raw is None:
                break
            line = raw.decode("utf-8", "replace").strip()
            if line.startswith("PROGRESS "):
                on_progress(float(line.split()[1]))
        proc.wait()
    finally:
        if proc.poll() is None:
            proc.kill()
        proc.wait()
        reader.join(timeout=5)
        t.join(timeout=5)
    if cancel_event.is_set():
        raise Canceled()
    if proc.returncode != 0 or not tmp.exists():
        raise MediaError("A transcrição falhou.\n" + "\n".join(err[-8:]))
    data = store.read_json(tmp)
    tmp.replace(cache)
    from . import correcoes
    return correcoes.corrigir(data)


def words_in(transcript: dict, start: float, end: float) -> list:
    return [w for s in transcript.get("segments", []) for w in s["words"] if start <= w["s"] < end]


# ---------------------------------------------------------------- geometria

def _even(x: float) -> int:
    return max(2, int(round(x / 2)) * 2)


def output_size(aspect: str, src_w: int, src_h: int, resolution: str) -> tuple[int, int]:
    res = int(resolution or 1080)
    short_src = min(src_w, src_h)
    res = min(res, max(short_src, 1080)) if aspect != "original" else min(res, short_src)
    if aspect == "9:16":
        return _even(res), _even(res * 16 / 9)
    if aspect in ("cinema", "fundo"):  # faixa 16:9 dentro do 9:16 (o pad/fundo vem no render)
        return _even(res), _even(res * 9 / 16)
    if aspect == "1:1":
        return _even(res), _even(res)
    if aspect == "16:9":
        return _even(res * 16 / 9), _even(res)
    if src_w >= src_h:
        return _even(src_w * res / src_h), _even(res)
    return _even(res), _even(src_h * res / src_w)


def crop_box(src_w, src_h, out_w, out_h, zoom, center):
    ra = out_w / out_h
    if src_w / src_h > ra:
        ch, cw = src_h, src_h * ra
    else:
        cw, ch = src_w, src_w / ra
    cw, ch = cw / zoom, ch / zoom
    fx, fy = center
    x = min(max(fx * src_w - cw / 2, 0), src_w - cw)
    y = min(max(fy * src_h - ch * 0.42, 0), src_h - ch)
    cw, ch = _even(cw), _even(ch)
    cw, ch = min(cw, src_w - src_w % 2), min(ch, src_h - src_h % 2)
    return cw, ch, int(x) // 2 * 2, int(y) // 2 * 2


# ---------------------------------------------------------------- render

def _music_path(music_id):
    if not music_id:
        return None
    for p in MUSIC.glob(f"{music_id}.*"):
        if p.suffix != ".json":
            return p
    return None


def music_mix(f: list, a: str, music_idx: int, has_audio: bool, total: float, music_volume: float) -> str:
    """Acrescenta em `f` a mixagem da trilha (volume, fade, abaixa na fala) com o áudio `a`. Devolve o rótulo da saída."""
    mv = min(max(float(music_volume), 0.0), 1.0)
    fade_st = max(total - 2.0, 0)
    f.append(f"[{music_idx}:a]atrim=0:{total:.3f},asetpts=PTS-STARTPTS,aformat=channel_layouts=stereo,"
             f"volume={mv:.3f},afade=t=out:st={fade_st:.3f}:d=2[mu]")
    if has_audio:
        f.append(f"[{a}]aformat=channel_layouts=stereo,asplit=2[vx][sc]")
        f.append("[mu][sc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[md]")
        f.append("[vx][md]amix=inputs=2:duration=first:normalize=0[am]")
    else:
        f.append(f"[{a}][mu]amix=inputs=2:duration=first:normalize=0[am]")
    return "am"


def render(job_dir: Path, src: Path, info: dict, segs: list, out_w: int, out_h: int, fps: float, *,
           centers: list, zooms: list, ass: Path | None, logo: Path | None, brand: dict, music: Path | None,
           music_volume: float, denoise: bool, quality: str, range_start: float, out_path: Path,
           on_progress, cancel_event, log_path: Path, color: dict | None = None,
           sound_effect: dict | None = None, music_ducking: bool = True, movimento: bool = False,
           neg_ass: Path | None = None, moldura: tuple | None = None, trocas: set | None = None,
           fundo: bool = False, apoio: tuple | None = None) -> float:
    """Monta o filtro do ffmpeg e renderiza. Devolve a duração final."""
    n = len(segs)
    total = sum(e - s for s, e in segs)
    has_audio = info.get("has_audio")
    W, H = info["width"], info["height"]
    inputs = []
    if range_start > 0:
        inputs += ["-ss", f"{range_start:.3f}"]
    inputs += ["-i", src.name if src.parent == job_dir else str(src)]
    idx = 1
    logo_idx = music_idx = silent_idx = sfx_idx = None
    if logo:
        inputs += ["-i", str(logo)]
        logo_idx, idx = idx, idx + 1
    if music:
        inputs += ["-stream_loop", "-1", "-i", str(music)]
        music_idx, idx = idx, idx + 1
    if sound_effect and sound_effect.get('events'):
        inputs += ['-i', str(sound_effect['path'])]
        sfx_idx, idx = idx, idx + 1
    if not has_audio:
        inputs += ["-f", "lavfi", "-t", f"{total + 1:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
        silent_idx, idx = idx, idx + 1

    f = []
    vl = [f"[v{i}]" for i in range(n)]
    al = [f"[a{i}]" for i in range(n)]
    f.append(f"[0:v]split={n}{''.join(vl)}" if n > 1 else "[0:v]null[v0]")
    if has_audio:
        f.append(f"[0:a]asplit={n}{''.join(al)}" if n > 1 else "[0:a]anull[a0]")
    pairs = []
    for i, (s, e) in enumerate(segs):
        s0, e0 = s - range_start, e - range_start
        cw, ch, cx, cy = crop_box(W, H, out_w, out_h, zooms[i], centers[i])
        crop = "" if (cw, ch) == (W - W % 2, H - H % 2) and W % 2 == 0 and H % 2 == 0 else f"crop={cw}:{ch}:{cx}:{cy},"
        mov = ""
        if movimento:
            # câmera viva bem suave (2% a 4%), pelo tempo do vídeo final: não pula entre pedaços nem vai e volta
            t0 = sum(b - a for a, b in segs[:i])
            z = f"1.03+0.012*sin(2*PI*({t0:.3f}+on/{fps:g})/14)"
            mov = (f",scale={out_w * 2}:{out_h * 2}:flags=bicubic,zoompan=z='{z}':x='iw/2-(iw/zoom/2)'"
                   f":y='ih/2-(ih/zoom/2)':d=1:s={out_w}x{out_h}:fps={fps:g},setsar=1")
        f.append(f"[v{i}]trim=start={s0:.3f}:end={e0:.3f},setpts=PTS-STARTPTS,{crop}"
                 f"scale={out_w}:{out_h}:flags=lanczos,setsar=1{mov}[vo{i}]")
        pairs.append(f"[vo{i}]")
        if has_audio:
            d = e - s
            fade = min(0.012, d / 4)
            f.append(f"[a{i}]atrim=start={s0:.3f}:end={e0:.3f},asetpts=PTS-STARTPTS,"
                     f"afade=t=in:d={fade:.3f},afade=t=out:st={d - fade:.3f}:d={fade:.3f}[ao{i}]")
            pairs.append(f"[ao{i}]")
    if has_audio:
        f.append(f"{''.join(pairs)}concat=n={n}:v=1:a=1[vc][ac]")
    else:
        f.append(f"{''.join(pairs)}concat=n={n}:v=1:a=0[vc]")
        f.append(f"[{silent_idx}:a]atrim=0:{total:.3f}[ac]")
    v = "vc"
    f.append(f"[{v}]fps={fps:g}[vf]")
    v = "vf"
    cor = color_mod.build_filter(color)
    if cor:
        f.append(f"[{v}]{cor}[vcor]")
        v = "vcor"
    if logo_idx is not None:
        lw = _even(out_w * float(brand.get("logo_size", 0.14)))
        op = min(max(float(brand.get("logo_opacity", 0.85)), 0.05), 1.0)
        m = int(min(out_w, out_h) * 0.04)
        pos = {"top-left": (f"{m}", f"{m}"), "top-right": (f"W-w-{m}", f"{m}"),
               "bottom-left": (f"{m}", f"H-h-{m}"), "bottom-right": (f"W-w-{m}", f"H-h-{m}")}
        x, y = pos.get(brand.get("logo_position"), pos["top-right"])
        f.append(f"[{logo_idx}:v]scale={lw}:-1,format=rgba,colorchannelmixer=aa={op:.2f}[lg]")
        f.append(f"[{v}][lg]overlay={x}:{y}:eof_action=repeat[vl]")
        v = "vl"
    if moldura and fundo:  # Shorts com fundo: o vídeo deitado inteiro no meio do 9:16, fundo desfocado (aprovado 04/12/26)
        fw, fh = moldura
        f.append(f"[{v}]split[vfa][vfb]")
        f.append(f"[vfa]scale={fw}:{fh}:force_original_aspect_ratio=increase,crop={fw}:{fh},boxblur=30:5[vbg]")
        f.append(f"[vbg][vfb]overlay=0:{(fh - out_h) // 2}[vpad]")
        v = "vpad"
    elif moldura:  # cinema: cor mais fechada e faixa 16:9 no meio do 9:16 preto
        fw, fh = moldura
        f.append(f"[{v}]eq=contrast=1.08:saturation=0.88:brightness=-0.02,vignette=PI/5,"
                 f"pad={fw}:{fh}:0:{(fh - out_h) // 2}:black[vpad]")
        v = "vpad"
    if apoio:   # imagens/vídeos de apoio por cima da imagem e por baixo da legenda
        from . import apoio as apoio_mod
        evs, up_id, pb = apoio
        v, idx = apoio_mod.aplicar(f, inputs, idx, v, evs, up_id, *(moldura or (out_w, out_h)), fps, pb)
    fdir = ":fontsdir=fontes" if (job_dir / "fontes").is_dir() else ""
    if neg_ass is not None:  # efeito negativo: texto branco no preto + mistura diferença
        fw, fh = moldura or (out_w, out_h)
        f.append(f"color=black:s={fw}x{fh}:r={fps:g}:d={total + 0.5:.3f},format=rgba,ass={neg_ass.name}{fdir},format=gbrp[negt]")
        f.append(f"[{v}]format=gbrp[vneg0]")
        f.append(f"[vneg0][negt]blend=all_mode=difference:shortest=1[vneg]")
        v = "vneg"
    if ass is not None:
        f.append(f"[{v}]ass={ass.name}{fdir}[vs]")
        v = "vs"
    f.append(f"[{v}]format=yuv420p[vout]")

    a = "ac"
    if denoise and has_audio:
        f.append(f"[{a}]highpass=f=80,afftdn=nf=-25[adn]")
        a = "adn"
    if music_idx is not None:
        if music_ducking:
            a = music_mix(f, a, music_idx, has_audio, total, music_volume)
        else:
            f.append(f'[{music_idx}:a]atrim=0:{total:.3f},asetpts=PTS-STARTPTS,volume={music_volume:.4f}[musicbed]')
            f.append(f'[{a}][musicbed]amix=inputs=2:duration=first:normalize=0[amusic]')
            a = 'amusic'
    if sfx_idx is not None:
        events = sound_effect['events']
        f.append(f'[{sfx_idx}:a]asplit={len(events)}' + ''.join(f'[sx{i}]' for i in range(len(events))))
        for i, event in enumerate(events):
            f.append(f'[sx{i}]atrim=0:{event["duration"]:.3f},asetpts=PTS-STARTPTS,volume={sound_effect["volume"]:.4f},adelay={round(event["start"] * 1000)}:all=1[se{i}]')
        f.append(f'[{a}]' + ''.join(f'[se{i}]' for i in range(len(events))) + f'amix=inputs={len(events)+1}:duration=first:normalize=0[asfx]')
        a = 'asfx'
    if has_audio or music_idx is not None:
        f.append(f"[{a}]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,aformat=channel_layouts=stereo,asetpts=N/SR/TB[aout]")  # loudnorm quebra os tempos no começo (buraco de som)
    else:
        f.append(f"[{a}]aresample=48000,aformat=channel_layouts=stereo[aout]")

    script = job_dir / "filtro.txt"
    script.write_text(";\n".join(f), encoding="utf-8")
    preset, crf = QUALITY.get(quality, QUALITY["alta"])
    args = inputs + ["-/filter_complex", script.name, "-map", "[vout]", "-map", "[aout]",
                     "-c:v", "libx264", "-preset", preset, "-crf", str(crf), "-profile:v", "high",
                     "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                     "-map_metadata", "-1", "-map_chapters", "-1", "-movflags", "+faststart",
                     "-t", f"{total:.3f}", out_path.name]
    media.run_ffmpeg(args, duration=total, on_progress=on_progress, cancel_event=cancel_event, cwd=job_dir,
                     log_path=log_path)
    return total


def normalize_clip(src: Path, dst: Path, out_w: int, out_h: int, fps: float, quality: str, cancel_event,
                   log_path: Path) -> float:
    """Converte abertura/encerramento para o mesmo formato do vídeo principal."""
    info = media.probe(src)
    dur = info["duration"]
    preset, crf = QUALITY.get(quality, QUALITY["alta"])
    args = ["-i", src]
    if not info.get("has_audio"):
        args += ["-f", "lavfi", "-t", f"{dur:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
    vf = (f"scale={out_w}:{out_h}:force_original_aspect_ratio=decrease,pad={out_w}:{out_h}:(ow-iw)/2:(oh-ih)/2:color=black,"
          f"setsar=1,fps={fps:g},format=yuv420p")
    args += ["-map", "0:v:0", "-map", "0:a:0" if info.get("has_audio") else "1:a:0", "-vf", vf,
             "-c:v", "libx264", "-preset", preset, "-crf", str(crf), "-profile:v", "high", "-pix_fmt", "yuv420p",
             "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-t", f"{dur:.3f}", dst]
    media.run_ffmpeg(args, duration=dur, cancel_event=cancel_event, log_path=log_path)
    return dur


def concat_copy(parts: list[Path], dst: Path, job_dir: Path, log_path: Path, cancel_event) -> None:
    lst = job_dir / "partes.txt"
    lst.write_text("".join(f"file '{p.name}'\n" for p in parts), encoding="utf-8")
    dur = sum(media.probe(p)["duration"] for p in parts)
    media.run_ffmpeg(["-f", "concat", "-safe", "0", "-i", lst.name, "-c", "copy", "-movflags", "+faststart", dst.name],
                     duration=dur, cancel_event=cancel_event, cwd=job_dir, log_path=log_path)


# ---------------------------------------------------------------- jobs

def plan_steps(kind: str, opts: dict, has_brand_clips: bool) -> list[tuple[str, str, float]]:
    if kind == "analyze":
        return [("analise", "Analisando áudio", 6), ("legendas", "Transcrevendo a fala", 70),
                ("sugestoes", "Encontrando os melhores trechos", 4),
                ("roteiro", "Entendendo o roteiro e as etapas", 4),
                ("ia", "Analisando com IA (títulos e cortes)", 16)]
    if kind == "phrase":
        return [("render", "Aplicando a frase e a trilha", 95), ("final", "Finalizando", 1)]
    steps = [("analise", "Analisando áudio", 6)]
    if opts["captions"] or opts["auto_zoom"] or opts.get("apoio"):
        steps.append(("legendas", "Gerando legendas" if opts["captions"] else "Transcrevendo a fala", 34))
    if opts["cut_silence"]:
        steps.append(("cortes", "Cortando silêncios", 2))
    if opts["aspect"] != "original" or opts["auto_zoom"] or opts.get("foco_falante"):
        steps.append(("formato", "Encontrando quem fala" if opts.get("foco_falante") else "Ajustando formato", 8))
    steps.append(("render", "Exportando vídeo", 46))
    if opts.get("motion") and kind != "capcut":
        steps.append(("motion", "Aplicando o Motion", 60))
    if has_brand_clips:
        steps.append(("marca", "Abertura e encerramento", 6))
    steps.append(("final", "Finalizando", 1))
    return steps


def run_edit(job: dict, job_dir: Path, ctx) -> dict:
    """Executa um job de edição. ctx: step(key), progress(key, frac), cancel_event."""
    up_dir = UPLOADS / job["upload_id"]
    upload = store.read_json(up_dir / "upload.json")
    if not upload:
        raise MediaError("O vídeo original não existe mais.")
    src = up_dir / upload["file"]
    if not src.exists():
        raise MediaError("O arquivo do vídeo original sumiu da pasta do app.")
    opts = job["options"]
    cfg = {**settings.get_settings(), **job.get('render_config', {})}
    brand = settings.get_brand()
    cancel = ctx.cancel_event
    log = job_dir / "log.txt"

    info = media.probe(src)
    if not info.get("has_video"):
        raise MediaError("Esse arquivo não tem imagem de vídeo.")
    r0, r1 = 0.0, info["duration"]
    if job.get("range"):
        r0 = max(0.0, float(job["range"][0]))
        r1 = min(info["duration"], float(job["range"][1]))
    if r1 - r0 < 0.3:
        raise MediaError("O trecho escolhido é curto demais.")

    # 1. análise do áudio
    ctx.step("analise")
    db = None
    if info.get("has_audio"):
        wav = audio_wav(job["upload_id"], src, cancel)
        db = energy_db(wav)
    ctx.progress("analise", 1)

    # 2. transcrição
    words = []
    tr_todo = None
    if (opts["captions"] or opts["auto_zoom"] or opts.get("apoio")) and info.get("has_audio"):
        ctx.step("legendas")
        precisa = opts["captions"] and opts.get("legenda_precisa")
        part = 0.7 if precisa else 1.0  # com a legenda precisa, o alinhamento ocupa o fim da etapa
        tr = transcribe(job["upload_id"], wav, cfg["whisper_model"], cfg["language"],
                        lambda p: ctx.progress("legendas", p * part), cancel, threads=cfg.get('whisper_threads'))
        if precisa:
            from . import ferramentas
            tr = ferramentas.precise_transcript(job["upload_id"], wav, tr, cfg["whisper_model"], cfg["language"],
                                                log, cancel, lambda p: ctx.progress("legendas", part + p * (1 - part)))
        from . import correcoes
        tr = correcoes.corrigir(tr)   # palavras que o Whisper erra sempre (lista do dono)
        words = words_in(tr, r0, r1)
        tr_todo = tr
    elif opts["captions"] or opts["auto_zoom"] or opts.get("apoio"):
        ctx.skip("legendas")

    # 3. cortes
    found_silence = False
    if opts["cut_silence"]:
        ctx.step("cortes")
        if db is not None:
            got = None
            if opts.get("cut_engine") == "auto-editor":
                from . import ferramentas
                got = ferramentas.auto_editor_segments(src, r0, r1, opts["silence_level"], opts.get("cut_motion"),
                                                       job_dir, log, cancel)
            segs, found_silence = got or speech_segments(db, r0, r1, opts["silence_level"])
        else:
            segs = [(r0, r1)]
        ctx.progress("cortes", 1)
    else:
        segs = [(r0, r1)]
    keep = limit_segments(list(segs), MAX_SEGMENTS)
    cuts_made = len(keep) - 1 if found_silence else 0
    if found_silence:
        if keep[0][0] - r0 > 0.05:
            cuts_made += 1
        if r1 - keep[-1][1] > 0.05:
            cuts_made += 1
    out_w, out_h = output_size(opts["aspect"], info["width"], info["height"], cfg["resolution"])
    moldura = (out_w, _even(out_w * 16 / 9)) if opts["aspect"] in ("cinema", "fundo") else None  # quadro final 9:16
    needs_crop = opts["aspect"] != "original" and abs(info["width"] / info["height"] - out_w / out_h) > 0.02
    # vertical de vídeo deitado: pedaços curtos para a câmera poder trocar de quem fala
    seguir = needs_crop or opts.get("foco_falante")  # câmera segue quem fala
    render_segs = split_for_zoom(keep, words) if (opts["auto_zoom"] or seguir) else keep
    if len(render_segs) > MAX_SEGMENTS:
        render_segs = keep
    # momentos cruciais (legenda especial + zoom) escolhidos pelo roteiro inteiro
    from . import destaque, estilos_ref
    cap_style = job.get('caption_style') or settings.get_caption_style()
    janelas = []
    if opts["captions"] and words and cap_style.get("formato") in estilos_ref.FORMATOS and tr_todo:
        janelas = destaque.marcar(words, [sg["text"] for sg in tr_todo.get("segments", [])],
                                  **destaque.params(cap_style.get("formato")))
        novo = []
        for s0, e0 in render_segs:   # o zoom do destaque começa e termina junto com a frase
            cur = s0
            for c in sorted(x for j in janelas for x in (j[0] - 0.05, j[1] + 0.15)):
                if cur + 0.3 < c < e0 - 0.3:
                    novo.append((cur, c))
                    cur = c
            novo.append((cur, e0))
        if len(novo) <= MAX_SEGMENTS:
            render_segs = novo

    # 4. formato (rosto)
    track = []
    if seguir or opts["auto_zoom"]:
        ctx.step("formato")
        if seguir:  # vertical ou foco: segue quem está falando (podcast com duas pessoas)
            cortes_cam = []
            track = faces.speaker_track(src, info["width"], info["height"], r0, r1, cancel_event=cancel,
                                        cortes=cortes_cam)
            # o enquadramento troca junto com o corte de câmera (sem misturar dois planos num pedaço)
            novo = []
            for s0, e0 in render_segs:
                cur = s0
                for c in sorted(cortes_cam):
                    if cur + 0.4 < c < e0 - 0.4:
                        novo.append((cur, c))
                        cur = c
                novo.append((cur, e0))
            if len(novo) <= MAX_SEGMENTS:
                render_segs = novo
        else:
            track = faces.face_track(src, info["width"], info["height"], r0, r1, step=0.5, cancel_event=cancel)
        if cancel.is_set():
            raise Canceled()
        ctx.progress("formato", 1)
    quem = None
    if seguir and track and db is not None:
        try:  # voz -> pessoa (podcast com 2 pessoas); sem isso usa só o movimento da boca
            from . import falantes
            fcache = CACHE / job["upload_id"] / "falantes_v2.json"   # v2: voz por modelo (WeSpeaker) + pessoas conhecidas
            fd = store.read_json(fcache)
            if not fd:
                diar = falantes.diarizar(wav)
                fd = {"diar": diar, "protos": falantes.protos_com_memoria(wav, src, info["width"], info["height"], diar, cancel)}
                if not cancel.is_set():
                    store.write_json(fcache, fd)
            quem = ([tuple(x) for x in fd["diar"]], fd["protos"])
        except Exception as e:
            with open(log, "a", encoding="utf-8") as fh:
                fh.write(f"falantes: {e}\n")
    centers, zooms = [], []
    bases = []
    for i, (s, e) in enumerate(render_segs):
        zb = (1.14 if i % 2 else 1.0) if (opts["auto_zoom"] and not janelas) else 1.0
        if seguir:
            cx, cy, fw = faces.speaker_center(track, s, e, quem=quem, tamanho=True)
            # nunca cortar a cabeça: sobe o centro ~0,7 da altura do rosto (espaço acima da cabeça)
            c = (cx, max(0.0, cy - 0.7 * fw * info["width"] / info["height"])) if fw > 0 else (cx, cy)
            if fw <= 0 and centers:   # nenhum rosto inteiro neste pedaço: mantém o enquadramento anterior
                c = centers[-1]
            if opts.get("foco_falante") and not needs_crop and fw > 0:
                # fecha em quem fala: rosto com ~20% da largura da tela (o outro sai do quadro)
                zb = min(1.4 if opts["aspect"] == "fundo" else 1.85, max(1.0, 0.20 / fw))   # Shorts com fundo: faixa pequena, zoom leve
        else:
            c = faces.center_for(track, s, e) if opts["auto_zoom"] else (0.5, 0.5)
        # mesma pessoa no mesmo lugar: mesmo enquadramento (nada de zoom mudando sozinho)
        if centers and abs(c[0] - centers[-1][0]) < 0.15 and abs(c[1] - centers[-1][1]) < 0.15:
            c = centers[-1]
            zb = bases[-1]
        meio = (s + e) / 2
        punch = any(a - 0.06 <= meio <= b + 0.16 for a, b in janelas) and opts["aspect"] != "cinema"
        centers.append(c)
        bases.append(zb)
        zooms.append(min(1.5 if opts["aspect"] == "fundo" else 1.95, zb * ((1.18 if needs_crop else 1.12) if punch else 1.0)))   # zoom só no momento crucial da fala
    if seguir:
        with open(log, "a", encoding="utf-8") as fh:
            fh.write("enquadramento: " + " ".join(f"{c[0]:.2f}/{z:.2f}" for c, z in zip(centers, zooms)) + "\n")

    # 5. legendas no tempo novo
    mapped = captions.remap_words([{"words": words}], keep) if words else []
    ass = None
    caption_blocks = 0
    neg_ass, clicks = None, []
    fw_final, fh_final = moldura or (out_w, out_h)
    y_faixa = (fh_final - out_h) // 2 if moldura else 0
    # tempo de saída de cada pedaço e troca de quem fala (para whoosh, transição e legenda ao lado do rosto)
    cur_t, saidas, trocas, trocas_idx = 0.0, [], [], set()
    for i, (s0, e0) in enumerate(render_segs):
        saidas.append((cur_t, cur_t + (e0 - s0)))
        if seguir and i and abs(centers[i][0] - centers[i - 1][0]) > 0.15:
            trocas.append(cur_t)
            trocas_idx.add(i)
        cur_t += e0 - s0

    def rosto(t):
        """Posição do rosto de quem fala no quadro final (px) no instante t da saída."""
        i = next((k for k, (a0, a1) in enumerate(saidas) if a0 <= t < a1), len(saidas) - 1)
        cw, ch, cx0, cy0 = crop_box(info["width"], info["height"], out_w, out_h, zooms[i], centers[i])
        fx = (centers[i][0] * info["width"] - cx0) / cw * out_w
        fy = (centers[i][1] * info["height"] - cy0) / ch * out_h + y_faixa
        return fx, fy, out_w * 0.16 * zooms[i]

    if opts["captions"] and mapped and not opts.get("motion") and cap_style.get("formato") in estilos_ref.FORMATOS:
        r = estilos_ref.gerar(cap_style["formato"], mapped, fw_final, fh_final, job_dir, rosto=rosto,
                              faixa=(y_faixa, y_faixa + out_h), estilo=cap_style,
                              escala=0.7 if opts["aspect"] == "fundo" else 1.0)
        ass, neg_ass, clicks, caption_blocks = r["ass"], r["neg"], r["clicks"], r["blocos"]
    elif opts["captions"] and mapped and not opts.get("motion"):  # o motion faz a legenda dele
        ass = job_dir / "legenda.ass"
        st_leg = {**cap_style, "size": int(cap_style.get("size", 78) * 0.75)} if opts["aspect"] == "fundo" else cap_style
        caption_blocks = captions.build_ass(mapped, st_leg, fw_final, fh_final, ass)
        # fonte instalada no PC (inclusive só para o usuário): vai junto para o libass achar
        try:
            from . import fontes
            fontes.copiar_para(cap_style.get('font', ''), job_dir / 'fontes')
            if cap_style.get('key_mode') and cap_style.get('key_font'):
                fontes.copiar_para(cap_style['key_font'], job_dir / 'fontes')
        except Exception as e:  # sem a cópia, o libass usa a fonte do sistema ou uma parecida
            with open(job_dir / 'log.txt', 'a', encoding='utf-8') as fh:
                fh.write(f"fonte da legenda não copiada: {e}\n")

    # biblioteca de apoio: imagens/vídeos do dono entram quando a fala cita a etiqueta
    apoio = None
    if opts.get("apoio") and mapped and not opts.get("motion") and job.get("kind") != "capcut":
        from . import apoio as apoio_mod
        assets = apoio_mod.listar(job["upload_id"])
        evs = apoio_mod.encaixar(mapped, assets, cur_t) if assets else []
        with open(log, "a", encoding="utf-8") as fh:
            fh.write(f"apoio: {len(evs)} encaixes de {len(assets)} assets: "
                     + "; ".join(f"{e['t0']:.1f}s {e['palavra']}->{e['asset']['nome']}" for e in evs) + "\n")
        if evs:
            apoio = (evs, job["upload_id"], bool(opts.get("apoio_pb")))
            if cap_style.get("formato") in estilos_ref.FORMATOS:   # os formatos de referência têm clique em cada entrada
                clicks = list(clicks) + [e["t0"] for e in evs]

    sound_effect = None
    if opts.get("sem_efeitos"):   # o dono põe os efeitos sonoros no CapCut: o vídeo sai só com a voz
        clicks = []
    sons_final = estilos_ref.sons(clicks, cur_t, job_dir / "sons.wav")
    if sons_final:  # faixa única já montada (cliques nas palavras e whoosh na troca de câmera)
        sound_effect = {"path": str(sons_final), "events": [{"start": 0.0, "duration": cur_t + 0.5}], "volume": 0.9}
    if job.get('kind') == 'capcut':
        from . import capcut
        sound_effect = capcut.sound_events(job, render_segs)
        store.write_json(job_dir / 'capcut_timeline.json', {
            'segments': render_segs, 'centers': centers, 'zooms': zooms,
            'words': mapped if opts['captions'] else [], 'width': out_w, 'height': out_h,
            'fps': round(min(info.get('fps', 30), 60), 3), 'source_info': info,
            'sound_effect': sound_effect, 'style': job.get('caption_style'),
            'music_volume': cfg['music_volume'],
        })

    # 6. render
    ctx.step("render")
    fps = round(min(info.get("fps", 30), 60), 3)
    logo = settings.brand_logo_path() if opts["brand"] else None
    music = _music_path(opts.get("music_id")) if opts["music"] else None
    if opts["music"] and not music:
        raise MediaError("A música escolhida não foi encontrada na biblioteca.")
    intro = brand["intro"] and opts["brand"]
    outro = brand["outro"] and opts["brand"]
    main = job_dir / ("principal.mp4" if (intro or outro) else "video.mp4")
    for old in (job_dir / "video.mp4", main):
        if old.exists():
            old.unlink()
    final_dur = render(job_dir, src, info, render_segs, out_w, out_h, fps, centers=centers, zooms=zooms, ass=ass,
                       logo=logo, brand=brand, music=music, music_volume=cfg["music_volume"],
                       denoise=opts["denoise"], quality=cfg["quality"], range_start=r0, out_path=main,
                       on_progress=lambda p: ctx.progress("render", p), cancel_event=cancel, log_path=log,
                       color=opts.get("color"), sound_effect=sound_effect, movimento=opts.get("movimento"),
                       neg_ass=neg_ass, moldura=moldura, trocas=trocas_idx, fundo=opts["aspect"] == "fundo",
                       music_ducking=job.get('kind') != 'capcut', apoio=apoio)

    # 6b. motion de influencer sobre o vídeo cortado
    if opts.get("motion") and job.get('kind') != 'capcut':
        from . import motion
        ctx.step("motion")
        cortado = job_dir / "cortado_sem_motion.mp4"
        cortado.unlink(missing_ok=True)
        main.rename(cortado)
        motion.apply(cortado, main, job_dir / "motion", on_progress=lambda p: ctx.progress("motion", p),
                     cancel_event=cancel, log_path=log, whisper=cfg.get("whisper_model") or "small")
        final_dur = media.probe(main)["duration"]
        out_w, out_h = 1080, 1920
        ctx.progress("motion", 1)

    # 7. abertura e encerramento
    intro_dur = 0.0
    if intro or outro:
        ctx.step("marca")
        from .config import BRAND
        parts = []
        if intro:
            intro_dur = normalize_clip(BRAND / "intro.mp4", job_dir / "abertura.mp4", out_w, out_h, fps,
                                       cfg["quality"], cancel, log)
            parts.append(job_dir / "abertura.mp4")
            ctx.progress("marca", 0.4)
        parts.append(main)
        if outro:
            normalize_clip(BRAND / "outro.mp4", job_dir / "encerramento.mp4", out_w, out_h, fps, cfg["quality"],
                           cancel, log)
            parts.append(job_dir / "encerramento.mp4")
        concat_copy(parts, job_dir / "video.mp4", job_dir, log, cancel)
        for p in parts:
            p.unlink(missing_ok=True)
        ctx.progress("marca", 1)

    # 8. finalização
    ctx.step("final")
    out = job_dir / "video.mp4"
    out_info = media.probe(out)
    media.thumbnail(out, job_dir / "thumb.jpg", at=min(1.5, out_info["duration"] / 2))
    srt_blocks = 0
    if mapped:
        srt_blocks = captions.build_srt(mapped, job_dir / "legenda.srt", offset=intro_dur)
    copied_to = copy_to_output(out, job["name"], cfg)
    ctx.progress("final", 1)
    return {
        "duration_before": round(r1 - r0, 2),
        "duration_after": round(out_info["duration"], 2),
        "cuts": cuts_made,
        "captions": caption_blocks,
        "srt": srt_blocks > 0,
        "width": (moldura or (out_w, out_h))[0],
        "height": (moldura or (out_w, out_h))[1],
        "size": out.stat().st_size,
        "copied_to": copied_to,
        "silence_found": found_silence,
    }


def copy_to_output(out: Path, name: str, cfg: dict) -> str:
    """Copia o vídeo pronto para a pasta de destino das configurações. Devolve o caminho (ou o aviso de erro)."""
    if not cfg.get("output_dir"):
        return ""
    try:
        dest_dir = Path(cfg["output_dir"])
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / f"{safe_name(name)}.mp4"
        shutil.copy2(out, dest)
        return str(dest)
    except OSError as e:
        return f"Não foi possível copiar para a pasta de destino: {e}"


def phrase_filter(info: dict, out_w: int, out_h: int, fps: float, layer_x: int, layer_y: int, music_idx: int | None,
                  total: float, music_volume: float) -> list[str]:
    """Filtro da cópia com frase: vídeo no padrão Reels + camada de texto + trilha (se houver)."""
    f = [f"[0:v]scale={out_w}:{out_h}:flags=lanczos:out_range=tv,setsar=1,fps={fps:g}[vb]",
         f"[1:v]format=rgba[tx]",
         f"[vb][tx]overlay={layer_x}:{layer_y}:eof_action=repeat,format=yuv420p[vout]"]
    has_audio = info.get("has_audio")
    if music_idx is None:
        if has_audio:
            f.append("[0:a]aresample=48000,aformat=channel_layouts=stereo[aout]")
        return f
    a = "0:a" if has_audio else None
    if a is None:
        f.append(f"anullsrc=r=48000:cl=stereo,atrim=0:{total:.3f}[sil]")
        a = "sil"
    mixed = music_mix(f, a, music_idx, bool(has_audio), total, music_volume)
    f.append(f"[{mixed}]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,aformat=channel_layouts=stereo,asetpts=N/SR/TB[aout]")  # loudnorm quebra os tempos no começo (buraco de som)
    return f


def run_phrase(job: dict, job_dir: Path, ctx) -> dict:
    """Cópia do vídeo com uma frase sobreposta (e trilha opcional), já no formato Reels."""
    up_dir = UPLOADS / job["upload_id"]
    upload = store.read_json(up_dir / "upload.json")
    if not upload:
        raise MediaError("O vídeo original não existe mais.")
    src = up_dir / upload["file"]
    if not src.exists():
        raise MediaError("O arquivo do vídeo original sumiu da pasta do app.")
    cfg = settings.get_settings()
    info = media.probe(src)
    if not info.get("has_video"):
        raise MediaError("Esse arquivo não tem imagem de vídeo.")
    music = None
    if job.get("music_id"):
        music = _music_path(job["music_id"])
        if not music:
            raise MediaError("A música escolhida não foi encontrada na biblioteca.")

    ctx.step("render")
    out_w, out_h = phrases.target_size(info["width"], info["height"])
    fps = phrases.target_fps(info.get("fps"))
    look = {k: job.get(k) for k in ("x", "y", "size", "contorno", "sombra", "cor")}
    layer, layer_x, layer_y = phrases.render_layer(job["text"], job["style"], out_w, out_h, look)
    layer.save(job_dir / "texto.png")
    total = info["duration"]
    inputs = ["-i", src, "-i", "texto.png"]
    if music:
        inputs += ["-stream_loop", "-1", "-i", music]
    f = phrase_filter(info, out_w, out_h, fps, layer_x, layer_y, 2 if music else None, total, cfg["music_volume"])
    (job_dir / "filtro.txt").write_text(";\n".join(f), encoding="utf-8")
    preset, crf = QUALITY.get(cfg["quality"], QUALITY["alta"])
    audio = ["-map", "[aout]"] if (music or info.get("has_audio")) else []
    args = inputs + ["-/filter_complex", "filtro.txt", "-map", "[vout]"] + audio + [
        "-c:v", "libx264", "-preset", preset, "-crf", str(crf), "-profile:v", "high", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
        "-map_metadata", "-1", "-map_chapters", "-1", "-movflags", "+faststart", "-t", f"{total:.3f}", "video.mp4"]
    out = job_dir / "video.mp4"
    out.unlink(missing_ok=True)
    media.run_ffmpeg(args, duration=total, on_progress=lambda p: ctx.progress("render", p),
                     cancel_event=ctx.cancel_event, cwd=job_dir, log_path=job_dir / "log.txt")

    ctx.step("final")
    out_info = media.probe(out)
    media.thumbnail(out, job_dir / "thumb.jpg", at=min(1.5, out_info["duration"] / 2))
    copied_to = copy_to_output(out, job["name"], cfg)
    ctx.progress("final", 1)
    return {"duration_before": round(total, 2), "duration_after": round(out_info["duration"], 2), "cuts": 0,
            "captions": 0, "srt": False, "width": out_w, "height": out_h, "size": out.stat().st_size,
            "copied_to": copied_to, "silence_found": False}


def safe_name(name: str) -> str:
    bad = '<>:"/\\|?*'
    clean = "".join("_" if c in bad or ord(c) < 32 else c for c in name).strip(" .")
    return clean[:120] or "video"


def run_analyze(job: dict, job_dir: Path, ctx) -> dict:
    """Analisa um vídeo longo e sugere trechos para Shorts."""
    from . import shorts
    up_dir = UPLOADS / job["upload_id"]
    upload = store.read_json(up_dir / "upload.json")
    src = up_dir / upload["file"]
    info = media.probe(src)
    cfg = settings.get_settings()
    if not info.get("has_audio"):
        raise MediaError("Esse vídeo não tem áudio, então não dá para encontrar trechos de fala.")
    ctx.step("analise")
    wav = audio_wav(job["upload_id"], src, ctx.cancel_event)
    db = energy_db(wav)
    ctx.progress("analise", 1)
    ctx.step("legendas")
    tr = transcribe(job["upload_id"], wav, cfg["whisper_model"], cfg["language"],
                    lambda p: ctx.progress("legendas", p), ctx.cancel_event)
    from . import correcoes
    tr = correcoes.corrigir(tr)
    ctx.step("sugestoes")
    cands = shorts.suggest(tr, db, FRAME, info["duration"])
    ctx.progress("sugestoes", 1)
    ctx.step("roteiro")
    from . import analise
    an = analise.analisar_local(tr, info["duration"], cands)
    ctx.progress("roteiro", 1)
    aviso_ia = None
    if job.get("ia"):
        ctx.step("ia")
        try:
            an = analise.analisar_ia(tr, info["duration"], an,
                                     lambda s, e: shorts.score_range(tr, db, FRAME, s, e),
                                     cancel_event=ctx.cancel_event, log_path=job_dir / "log.txt")
        except MediaError as e:  # sem a IA, fica a análise local
            aviso_ia = str(e)
        ctx.progress("ia", 1)
    else:
        ctx.skip("ia")
    an["aviso_ia"] = aviso_ia
    store.write_json(up_dir / "analise.json", an)
    (up_dir / "ANALISE.txt").write_text(analise.texto_legivel(an, upload.get("name", "")), encoding="utf-8")
    store.write_json(up_dir / "shorts.json", {"job_id": job["id"], "candidates": an["shorts"]})
    return {"candidates": an["shorts"], "duration_before": round(info["duration"], 2)}
