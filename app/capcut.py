"""Fluxo local de edição e exportação de rascunhos CapCut, sem serviços externos."""
import copy
import json
import os
import platform
import re
import shutil
import subprocess
import threading
import time
import uuid
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import FileResponse
from starlette.concurrency import run_in_threadpool

from . import captions, engine, media, music_lib, settings, store, uploads, worker
from .config import DATA, FFMPEG, JOBS, UPLOADS

router = APIRouter(prefix='/api/capcut')
CONFIG = DATA / 'capcut' / 'config.json'
_export_lock = threading.Lock()
_dialog_lock = threading.Lock()
_preview_lock = threading.Lock()
PROFILES = {'economico': ('tiny', '720', 'leve', 2),
            'equilibrado': ('base', '1080', 'media', 4),
            'maximo': ('small', '1080', 'alta', 8)}
GREEN = {**captions.DEFAULT_STYLE, 'name': 'Destaque verde', 'highlight_color': '#43E879', 'size': 66,
         # Palavra-chave com fonte/cor/tamanho próprios (estilos modelados no Base Captions, 01/12/26)
         'key_mode': False, 'key_font': 'Inter', 'key_color': '#FFFFFF', 'key_scale': 1.0,
         'key_italic': False, 'key_bold': True, 'key_uppercase': False, 'key_line': False, 'italic': False,
         'reveal': False}   # reveal: as palavras do bloco aparecem uma a uma
# Estilos do Base Captions: agora em captions.DYNAMIC_STYLES (também queimados no vídeo pelo app).
BASE_CAPTIONS = captions.DYNAMIC_STYLES
# Catálogo extraído do VectCutAPI (Apache-2.0); ver capcut_catalogo/NOTICE.txt.
CATALOGO = Path(__file__).with_name('capcut_catalogo') / 'catalogo.json'
_catalogo = None
EFEITOS = {'transicao': None, 'transicao_duracao': .3, 'animacao_legenda': None, 'animacao_legenda_duracao': .3}
LIMITES = {'transicao_duracao': (.1, 2.), 'animacao_legenda_duracao': (.1, 1.)}


def catalogo():
    global _catalogo
    if _catalogo is None:
        _catalogo = json.loads(CATALOGO.read_text(encoding='utf-8'))
    return _catalogo


def item_catalogo(tipo, chave):
    """Só devolve itens gratuitos: os pagos ficam fora da edição gerada."""
    return next((x for x in catalogo()[tipo] if x['chave'] == chave and not x['pago']), None) if chave else None


@router.get('/catalogo')
def get_catalogo():
    c = catalogo()
    lista = lambda tipo: [{'chave': x['chave'], 'nome': x['nome'], 'duracao_padrao': x['duracao_padrao_us'] / 1e6}
                          for x in c[tipo] if not x['pago']]
    return {'transicoes': lista('transicoes'), 'texto_entrada': lista('texto_entrada'),
            'escondidos_pagos': sum(x['pago'] for t in ('transicoes', 'texto_entrada') for x in c[t])}


def default_root():
    return Path(os.environ.get('LOCALAPPDATA', str(Path.home() / 'AppData/Local'))) / 'CapCut/User Data/Projects/com.lveditor.draft'


def config():
    return {'profile': 'equilibrado', 'folder': str(default_root()), 'style': GREEN,
            'options': {'cut_silence': True, 'silence_level': 'media', 'captions': True,
                        'aspect': 'original', 'auto_zoom': True, 'music': False},
            'music_volume': .18, 'sfx_id': None, 'sfx_volume': .3, 'remember': False, **EFEITOS,
            **(store.read_json(CONFIG, {}) or {})}


def clean_style(raw):
    if raw is not None and not isinstance(raw, dict):
        raise ValueError('O estilo de legenda precisa ser um objeto de configurações.')
    s = {**GREEN, **{k: v for k, v in (raw or {}).items() if k in GREEN}}
    from . import fontes
    if s['font'] not in captions.SAFE_FONTS and not fontes.existe(s['font']):
        raise ValueError('Fonte não disponível. Escolha uma fonte da lista.')
    if s['key_font'] not in captions.SAFE_FONTS and not fontes.existe(s['key_font']):
        s['key_font'] = s['font']
    for k in ('text_color', 'highlight_color', 'outline_color', 'key_color'):
        if not isinstance(s[k], str) or not re.fullmatch(r'#[0-9a-fA-F]{6}', s[k]):
            raise ValueError('Cor de legenda inválida.')
    try:
        s['key_scale'] = min(4., max(.5, float(s['key_scale'])))
    except (TypeError, ValueError):
        s['key_scale'] = 1.
    for k in ('key_mode', 'key_italic', 'key_bold', 'key_uppercase', 'key_line', 'italic', 'reveal', 'bold'):
        s[k] = bool(s[k])
    for k, low, high in [('size', 24, 700), ('outline', 0, 12), ('shadow', 0, 10), ('words_per_line', 1, 8)]:
        s[k] = max(low, min(high, int(s[k])))
    if s['position'] == 'custom':
        for k, d in (('pos_x', .5), ('pos_y', .8)):
            try:
                s[k] = min(.95, max(.05, float(s.get(k, d))))
            except (TypeError, ValueError):
                s[k] = d
    if s['position'] not in ('top', 'middle', 'bottom', 'custom') or s['animation'] not in ('none', 'pop', 'fade'):
        raise ValueError('Posição ou animação inválida.')
    s['uppercase'] = bool(s['uppercase'])
    s['name'] = str(s['name'])[:80]
    return s


def running():
    import psutil
    return any((p.info.get('name') or '').lower() == 'capcut.exe'
               for p in psutil.process_iter(['name']))


def validate_folder(raw):
    p = Path(str(raw or '').strip().strip('"')).expanduser()
    if not p.is_absolute() or not p.is_dir() or p.is_symlink():
        raise ValueError('Selecione a pasta de projetos local do CapCut.')
    index = store.read_json(p / 'root_meta_info.json')
    if not isinstance(index, dict) or not isinstance(index.get('all_draft_store'), list):
        raise ValueError('Essa pasta não contém um cadastro de projetos válido do CapCut.')
    return p.resolve(), index


@router.get('/system')
def system():
    import psutil
    cpu = platform.processor() or 'Processador local'
    gpu = []
    if os.name == 'nt':
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r'HARDWARE\DESCRIPTION\System\CentralProcessor\0') as key:
                cpu = winreg.QueryValueEx(key, 'ProcessorNameString')[0].strip()
        except OSError:
            pass
        try:
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r'SYSTEM\CurrentControlSet\Control\Video') as root:
                for i in range(winreg.QueryInfoKey(root)[0]):
                    sub = winreg.EnumKey(root, i)
                    try:
                        with winreg.OpenKey(root, sub + r'\0000') as card:
                            name = winreg.QueryValueEx(card, 'DriverDesc')[0]
                            if name not in gpu:
                                gpu.append(name)
                    except OSError:
                        pass
        except OSError:
            pass
    mem = psutil.virtual_memory()
    gb = mem.total / 1024 ** 3
    return {'cpu': cpu, 'threads': os.cpu_count() or 1, 'ram_gb': round(gb, 1),
            'available_gb': round(mem.available / 1024 ** 3, 1), 'gpus': gpu,
            'recommended': 'economico' if gb < 10 else 'equilibrado',
            'ffmpeg': bool(shutil.which(FFMPEG)), 'capcut_running': running(),
            'models': [p.stem for p in (Path.home() / '.cache/whisper').glob('*.pt')]}


@router.get('/config')
def get_config():
    return {**config(), 'default_folder': str(default_root()),
            'default_options': settings.normalize_options({'auto_zoom': True}),
            'fonts': _todas_fontes(), 'styles': [GREEN, *captions.BASE_STYLES],
            'saved_styles': store.read_json(DATA / 'capcut/styles.json', [])}


def clean_config(body):
    if not isinstance(body, dict) or not isinstance(body.get('options', {}), dict):
        raise ValueError('Configurações de edição inválidas.')
    c = config()
    for k in ('profile', 'folder', 'options', 'music_volume', 'sfx_id', 'sfx_volume', 'remember', *EFEITOS):
        if k in body:
            c[k] = body[k]
    for k, tipo in (('transicao', 'transicoes'), ('animacao_legenda', 'texto_entrada')):
        c[k] = c[k] or None
        if c[k] is not None and not item_catalogo(tipo, c[k]):
            raise ValueError('Efeito do CapCut não encontrado no catálogo.')
    for k, (low, high) in LIMITES.items():
        c[k] = round(max(low, min(high, float(c[k]))), 2)
    if c['profile'] not in PROFILES:
        raise ValueError('Perfil de processamento inválido.')
    c['style'] = clean_style(body.get('style') or c['style'])
    c['options'] = settings.normalize_options(c['options'])
    # O projeto mantém as mídias separadas e todos os ajustes disponíveis editáveis.
    c['options'].update(denoise=False, brand=False, color=None)
    for k in ('music_volume', 'sfx_volume'):
        c[k] = max(0., min(1., float(c[k])))
    c['folder'] = str(c['folder'])[:2000]
    if c['sfx_id'] and not music_lib.get(c['sfx_id']):
        raise ValueError('O efeito sonoro escolhido não foi encontrado.')
    if c['options']['music'] and not music_lib.get(c['options'].get('music_id')):
        raise ValueError('Escolha uma trilha da biblioteca ou importe um áudio.')
    for mid in (c.get('sfx_id'), c['options'].get('music_id') if c['options']['music'] else None):
        if mid and float(music_lib.get(mid).get('duration') or 0) <= 0:
            raise ValueError('O arquivo de áudio selecionado está vazio.')
    return c


@router.put('/config')
async def put_config(request: Request):
    try:
        c = clean_config(await request.json())
    except (TypeError, ValueError) as e:
        raise HTTPException(400, str(e))
    store.write_json(CONFIG, c)
    return c


@router.post('/styles')
async def save_style(request: Request):
    try:
        style = clean_style(await request.json())
    except (TypeError, ValueError) as e:
        raise HTTPException(400, str(e))
    store.update_json(DATA / 'capcut/styles.json', lambda styles: [style] + styles[:29], [])
    return style


@router.post('/validate-folder')
async def check_folder(request: Request):
    try:
        p, index = validate_folder((await request.json()).get('path'))
    except (ValueError, OSError) as e:
        raise HTTPException(400, str(e))
    return {'path': str(p), 'projects': len(index['all_draft_store']),
            'free_gb': round(shutil.disk_usage(p).free / 1024 ** 3, 1), 'capcut_running': running()}


@router.post('/select-folder')
def select_folder():
    import tkinter as tk
    from tkinter import filedialog
    with _dialog_lock:
        root = tk.Tk()
        root.withdraw()
        root.attributes('-topmost', True)
        try:
            path = filedialog.askdirectory(parent=root, title='Selecione a pasta com.lveditor.draft do CapCut',
                                          initialdir=str(default_root()))
        finally:
            root.destroy()
    return {'path': path or None}


@router.get('/preview/{uid}')
def browser_preview(uid: str):
    """Entrega uma copia H.264/AAC que toca mesmo quando o original e HEVC/MOV."""
    up = uploads.get(uid)
    if not up:
        raise HTTPException(404, 'Video nao encontrado.')
    src = uploads.file_path(up)
    dst = DATA / 'cache' / uid / 'capcut_preview.mp4'
    with _preview_lock:
        if not dst.exists() or dst.stat().st_size < 1024:
            dst.parent.mkdir(parents=True, exist_ok=True)
            tmp = dst.with_suffix('.tmp.mp4')
            tmp.unlink(missing_ok=True)
            try:
                media.run_ffmpeg([
                    '-i', src, '-map', '0:v:0', '-map', '0:a:0?',
                    '-vf', 'scale=min(720\\,iw):-2', '-c:v', 'libx264', '-preset', 'veryfast',
                    '-crf', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k',
                    '-movflags', '+faststart', tmp,
                ], duration=float(up['duration']))
                tmp.replace(dst)
            finally:
                tmp.unlink(missing_ok=True)
    return FileResponse(dst, media_type='video/mp4', headers={'Cache-Control': 'public, max-age=31536000, immutable'})


@router.post('/analyze/{uid}')
async def analyze_speech(uid: str, request: Request):
    """Transcreve a fala para a previa e devolve cada palavra com seu tempo real."""
    up = uploads.get(uid)
    if not up:
        raise HTTPException(404, 'Video nao encontrado.')
    if not up.get('has_audio'):
        return {'words': [], 'has_audio': False}
    try:
        body = await request.json()
    except Exception:
        body = {}
    profile = body.get('profile', 'equilibrado') if isinstance(body, dict) else 'equilibrado'
    model, _, _, threads = PROFILES.get(profile, PROFILES['equilibrado'])

    def work():
        cancel = threading.Event()
        wav = engine.audio_wav(uid, uploads.file_path(up), cancel)
        transcript = engine.transcribe(uid, wav, model, 'pt', lambda _p: None, cancel, threads=threads)
        words = engine.words_in(transcript, 0., float(up['duration']))
        return {'words': words, 'has_audio': True, 'model': model}

    try:
        return await run_in_threadpool(work)
    except media.MediaError as e:
        raise HTTPException(500, str(e))


@router.post('/prepare')
async def prepare(request: Request):
    body = await request.json()
    if not isinstance(body, dict):
        raise HTTPException(400, 'Configurações de edição inválidas.')
    uid = body.get('upload_id')
    if not isinstance(uid, str) or not re.fullmatch('[a-f0-9]{12}', uid) or not uploads.get(uid):
        raise HTTPException(400, 'Selecione um vídeo antes de preparar o projeto.')
    try:
        c = clean_config(body)
    except (TypeError, ValueError) as e:
        raise HTTPException(400, str(e))
    model, resolution, quality, threads = PROFILES[c['profile']]
    name = str(body.get('name') or Path(uploads.get(uid)['name']).stem).strip()[:100]
    # Um duplo clique não cria duas edições idênticas em paralelo.
    for existing in worker.all_jobs():
        if existing['kind'] == 'capcut' and existing['upload_id'] == uid and existing['status'] in ('queued', 'processing'):
            return existing
    store.write_json(CONFIG, c)
    return worker.create_job(kind='capcut', upload_id=uid, name=name or 'Projeto CapCut', options=c['options'],
        extra={'caption_style': c['style'], 'capcut_config': c,
               'render_config': {'whisper_model': model, 'resolution': resolution, 'quality': quality,
                                 'music_volume': c['music_volume'], 'output_dir': '', 'whisper_threads': threads}})


def sound_events(job, segments):
    c = job.get('capcut_config', {})
    item = music_lib.get(c.get('sfx_id')) if c.get('sfx_id') else None
    if not item:
        return None
    cursor, events = 0., []
    for i, (s, e) in enumerate(segments):
        if i and len(events) < 32:
            events.append({'start': cursor, 'duration': min(float(item['duration']), 1.2, e-s)})
        cursor += e - s
    return {'path': str(music_lib.path(item)), 'volume': c.get('sfx_volume', .3), 'events': events}


def _id():
    return str(uuid.uuid4()).upper()


def _us(t):
    return round(t * 1_000_000)


def _templates(root, index):
    """Usa esquemas da versão instalada, sem copiar mídias ou conteúdo de outros projetos."""
    templates = {}
    for entry in index['all_draft_store']:
        folder = root / Path(entry.get('draft_fold_path', '')).name
        try:
            draft = store.read_json(folder / 'draft_content.json')
        except (UnicodeError, OSError):
            continue
        if not draft or not isinstance(draft.get('materials'), dict):
            continue
        templates.setdefault('draft', draft)
        templates.setdefault('meta', store.read_json(folder / 'draft_meta_info.json', {}) or {})
        for kind in ('video', 'text', 'audio'):
            track = next((t for t in draft.get('tracks', []) if t['type'] == kind and t.get('segments')), None)
            mats = draft['materials'].get({'video': 'videos', 'text': 'texts', 'audio': 'audios'}[kind], [])
            if track and mats and kind not in templates:
                seg = track['segments'][0]
                mat = next((m for m in mats if m['id'] == seg['material_id']), None)
                if mat:
                    templates[kind] = (mat, seg, track)
        if all(k in templates for k in ('video', 'text', 'audio')):
            break
    if not all(k in templates for k in ('draft', 'video', 'text', 'audio')):
        raise ValueError('É necessário ter no CapCut um projeto local com vídeo, texto e áudio para obter o esquema dessa versão.')
    return templates


def _todas_fontes():
    from . import fontes
    return sorted(set(captions.SAFE_FONTS) | set(fontes.listar()), key=str.lower)


def _font_file(name):
    from . import fontes
    achada = fontes.arquivo(name)
    if achada:
        return achada
    import winreg
    with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r'SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts') as key:
        candidates = []
        for i in range(winreg.QueryInfoKey(key)[1]):
            title, filename, _ = winreg.EnumValue(key, i)
            title = re.sub(r'\s*\([^)]*\)', '', title).strip()
            if title.lower() == name.lower() or title.lower() == (name + ' regular').lower():
                p = Path(filename)
                candidates.append(p if p.is_absolute() else Path(os.environ.get('WINDIR', 'C:/Windows')) / 'Fonts' / p)
    return next((p for p in candidates if p.is_file()), Path(os.environ.get('WINDIR', 'C:/Windows')) / 'Fonts/arial.ttf')


def _keyframes(prop, points):
    return {'id': _id(), 'material_id': '', 'property_type': prop,
            'keyframe_list': [{'id': _id(), 'curveType': 'Line', 'graphID': '', 'time_offset': _us(t),
                'values': [v], 'left_control': {'x': 0., 'y': 0.}, 'right_control': {'x': 0., 'y': 0.}}
                for t, v in points]}


def _transicao(meta, duration):
    """Mesmo JSON de pyJianYingDraft.video_segment.Transition.export_json (VectCutAPI)."""
    return {'category_id': '', 'category_name': '', 'duration': duration, 'effect_id': meta['effect_id'],
            'id': uuid.uuid4().hex, 'is_overlap': meta['is_overlap'], 'name': meta['nome_original'],
            'platform': 'all', 'resource_id': meta['resource_id'], 'type': 'transition'}


def _animacao_texto(meta, duration, kind='in'):
    """Mesmo JSON de pyJianYingDraft.animation.Segment_animations com um Text_animation."""
    return {'id': uuid.uuid4().hex, 'type': 'sticker_animation', 'multi_language_current': 'none',
            'animations': [{'anim_adjust_params': None, 'platform': 'all', 'panel': '', 'material_type': 'sticker',
                            'name': meta['nome_original'], 'id': meta['effect_id'], 'type': kind,
                            'resource_id': meta['resource_id'], 'start': 0, 'duration': duration}]}


def build_draft(job, manifest, destination, root, templates):
    """Cria uma timeline nativa, mantendo fontes e mídias dentro do novo projeto."""
    tid, project_id = _id(), _id()
    total = sum(e-s for s, e in manifest['segments'])
    now = time.time_ns() // 1000
    final = destination
    resources = final / 'Resources'
    resources.mkdir(parents=True)
    # As cópias tornam o projeto independente do histórico/cache do Vid Lote.
    up = uploads.get(job['upload_id'])
    source = uploads.file_path(up)
    video_file = resources / ('video' + source.suffix.lower())
    shutil.copy2(source, video_file)
    font = _font_file(manifest['style']['font'])
    font_file = resources / font.name
    shutil.copy2(font, font_file)
    key_file = font_file
    if manifest['style'].get('key_mode'):
        kf = _font_file(manifest['style'].get('key_font') or manifest['style']['font'])
        key_file = resources / kf.name
        if not key_file.exists():
            shutil.copy2(kf, key_file)
    draft = copy.deepcopy(templates['draft'])
    draft.update(id=tid, name=job['name'], duration=_us(total), create_time=now, update_time=now,
                 fps=manifest['fps'], tracks=[], materials={k: [] for k in draft['materials']},
                 keyframes={k: [] for k in draft.get('keyframes', {})}, keyframe_graph_list=[],
                 relationships=[], group_container=None, cover=None, retouch_cover=None,
                 static_cover_image_path='', path=str(final), extra_info=None)
    draft['canvas_config'] = {'ratio': job['options']['aspect'], 'width': manifest['width'],
                              'height': manifest['height'], 'background': None}
    caption_task_id = _id() if manifest.get('words') else ''
    draft['config'].update(subtitle_taskinfo=([{'id': caption_task_id, 'type': 10, 'language': 'pt-BR',
                           'content': '', 'remove_invalid_task_id': '', 'ai_accurate_recognize_enable': False,
                           'supplies_commit_id': '', 'is_local_asr': True}] if caption_task_id else []),
                           subtitle_recognition_id='', lyrics_taskinfo=[],
                           lyrics_recognition_id='', attachment_info=[], system_font_list=[])
    if 'subtitle_sync' in draft['config']:
        draft['config']['subtitle_sync'] = True
    for k in ('time_marks', 'lyrics_effects', 'uneven_animation_template_info', 'smart_ads_info', 'function_assistant_info'):
        if k in draft:
            draft[k] = None

    def track(kind, name, index):
        t = copy.deepcopy(templates[kind][2])
        t.update(id=_id(), name=name, is_default_name=False, segments=[], attribute=0, flag=0)
        draft['tracks'].append(t)
        return t

    def segment(kind, material, start, duration, source_start=None, index=0):
        s = copy.deepcopy(templates[kind][1])
        s.update(id=_id(), material_id=material['id'], extra_material_refs=[], keyframe_refs=[],
                 common_keyframes=[], source_timerange=None if source_start is None else
                 {'start': _us(source_start), 'duration': _us(duration)},
                 target_timerange={'start': _us(start), 'duration': _us(duration)},
                 render_timerange={'start': 0, 'duration': 0}, speed=1., volume=1.,
                 last_nonzero_volume=1., visible=True, group_id='', reverse=False,
                 render_index=index*10000, track_render_index=index, caption_info=None,
                 hdr_settings=None, raw_segment_id='', is_placeholder=False)
        for key in list(s):
            if key.startswith('enable_'):
                s[key] = False
        if kind != 'audio':
            s['clip'] = {'scale': {'x': 1., 'y': 1.}, 'rotation': 0., 'transform': {'x': 0., 'y': 0.},
                         'flip': {'horizontal': False, 'vertical': False}, 'alpha': 1.}
            s['uniform_scale'] = {'on': True, 'value': 1.}
        return s

    video_track = track('video', 'Vídeo e voz', 0)
    source_local_id = _id()
    cursor = 0.
    info = manifest['source_info']
    segs_src = manifest['segments']
    # J-Cut: a imagem do trecho anterior segue por J s enquanto a próxima fala já começa.
    # O áudio vai numa faixa separada com os cortes normais (fica sempre sincronizado);
    # o vídeo fica mudo e cada corte de imagem é atrasado em J s (usa a pausa que foi cortada).
    jcut = bool(job['options'].get('jcut')) and info.get('has_audio') and len(segs_src) > 1
    J = .25
    shifts = [0.] * len(segs_src)
    if jcut:
        for i in range(1, len(segs_src)):
            gap = segs_src[i][0] - segs_src[i-1][1]
            shifts[i] = max(0., min(J, gap, (segs_src[i][1] - segs_src[i][0]) / 3))
    for i, (start, end) in enumerate(segs_src):
        nxt = shifts[i+1] if i+1 < len(segs_src) else 0.
        v_start, v_len = start + shifts[i], (end - start) - shifts[i] + nxt
        v_cursor = cursor + shifts[i]
        v = copy.deepcopy(templates['video'][0])
        v.update(id=_id(), unique_id=_id(), local_material_id=source_local_id, path=video_file.as_posix(),
                 duration=_us(info['duration']), width=info['width'], height=info['height'],
                 has_audio=info['has_audio'], material_name=up['name'], material_id='', local_id='',
                 media_path='', reverse_path='', intensifies_path='', has_sound_separated=False)
        cw, ch, x, y = engine.crop_box(info['width'], info['height'], manifest['width'], manifest['height'],
                                      manifest['zooms'][i], manifest['centers'][i])
        v['crop'] = {'upper_left_x': x/info['width'], 'upper_left_y': y/info['height'],
                     'upper_right_x': (x+cw)/info['width'], 'upper_right_y': y/info['height'],
                     'lower_left_x': x/info['width'], 'lower_left_y': (y+ch)/info['height'],
                     'lower_right_x': (x+cw)/info['width'], 'lower_right_y': (y+ch)/info['height']}
        v.update(crop_ratio='free', crop_scale=1.)
        draft['materials']['videos'].append(v)
        vs = segment('video', v, v_cursor, v_len, v_start)
        if jcut:
            vs.update(volume=0., last_nonzero_volume=1.)
        video_track['segments'].append(vs)
        cursor += end-start

    efeitos = job.get('capcut_config') or {}
    trans = item_catalogo('transicoes', efeitos.get('transicao'))
    if trans:
        # Como no VectCutAPI, a transição fica no clipe ANTERIOR ao corte; o último não recebe.
        segs = video_track['segments']
        for a, b in zip(segs, segs[1:]):
            length = min(_us(float(efeitos.get('transicao_duracao') or .3)),
                         a['target_timerange']['duration'] // 2, b['target_timerange']['duration'] // 2)
            if length < 100_000:
                continue
            mat = _transicao(trans, length)
            draft['materials'].setdefault('transitions', []).append(mat)
            a['extra_material_refs'].append(mat['id'])
    anim = item_catalogo('texto_entrada', efeitos.get('animacao_legenda'))

    style = manifest['style']
    groups = captions.group_words(manifest['words'], style['words_per_line'])
    text_track = track('text', 'Legendas editáveis', 1) if groups else None
    rgb = lambda h: [int(h[i:i+2], 16)/255 for i in (1, 3, 5)]
    key_mode = bool(style.get('key_mode'))
    for gi, group in enumerate(groups):
        texts = [w['w'].upper() if style['uppercase'] else w['w'] for w in group]
        ki = captions.key_index([w['w'] for w in group]) if key_mode else -1
        if ki >= 0 and style.get('key_uppercase'):
            texts[ki] = texts[ki].upper()
        next_start = groups[gi+1][0]['s'] if gi+1 < len(groups) else total
        group_end = min(group[-1]['e']+.35, next_start, total)
        for wi, word in enumerate(group):
            start = word['s']
            end = group[wi+1]['s'] if wi+1 < len(group) else group_end
            if end-start < .02:
                continue
            mat = copy.deepcopy(templates['text'][0])
            # reveal: só as palavras já faladas; key_line: palavra-chave sozinha na linha do meio
            shown = list(range(wi+1)) if style.get('reveal') else list(range(len(texts)))
            parts = []
            for j in shown:
                sep = ''
                if parts:
                    sep = '\n' if style.get('key_line') and ki >= 0 and (j == ki or shown[shown.index(j)-1] == ki) else ' '
                parts.append((j, sep))
            text = ''.join(sep + texts[j] for j, sep in parts)
            ranges, offset = [], 0
            for j, sep in parts:
                offset += len(sep)
                length = len(texts[j].encode('utf-16-le'))//2
                is_key = j == ki
                color = (style['key_color'] if is_key else style['text_color']) if key_mode else \
                    (style['highlight_color'] if j == wi else style['text_color'])
                rng = {'range': [offset, offset + length],
                    'size': style['size']/7 * (style.get('key_scale', 1.) if is_key else 1.),
                    'bold': bool(style.get('key_bold', True)) if is_key else bool(style.get('bold', True)),
                    'italic': bool(style.get('key_italic') if is_key else style.get('italic')),
                    'fill': {'content': {'render_type': 'solid', 'solid': {'color': rgb(color)}}},
                    'font': {'path': (key_file if is_key else font_file).as_posix(), 'id': ''},
                    'strokes': [] if not style['outline'] else [{'content': {'render_type': 'solid',
                        'solid': {'color': rgb(style['outline_color'])}}, 'width': style['outline']/100, 'mode': 0}]}
                ranges.append(rng)
                offset += length
            relative_words = {'start_time': [], 'end_time': [], 'text': []}
            group_start = group[0]['s']
            for j, item in enumerate(group[:len(shown)] if style.get('reveal') else group):
                if j:
                    gap_start = round((group[j-1]['e'] - group_start) * 1000)
                    gap_end = round((item['s'] - group_start) * 1000)
                    relative_words['start_time'].append(gap_start)
                    relative_words['end_time'].append(max(gap_start, gap_end))
                    relative_words['text'].append(' ')
                relative_words['start_time'].append(round((item['s'] - group_start) * 1000))
                relative_words['end_time'].append(round((item['e'] - group_start) * 1000))
                relative_words['text'].append(texts[j])
            mat.update(id=_id(), type='text', name='', content=json.dumps({'text': text, 'styles': ranges}, ensure_ascii=False),
                base_content='', font_path=font_file.as_posix(), font_id='', font_resource_id='', font_name=style['font'],
                font_title=style['font'], font_size=style['size']/7, text_color=style['text_color'],
                border_color=style['outline_color'], border_width=style['outline']/100,
                has_shadow=style['shadow'] > 0, shadow_distance=style['shadow'], shadow_alpha=.8,
                shadow_color='#000000', alignment=1, global_alpha=1., text_alpha=1.,
                words=relative_words,
                current_words={'start_time': [], 'end_time': [], 'text': []},
                recognize_text=text, recognize_task_id=caption_task_id, recognize_type=0, language='pt-BR',
                add_type=1, operation_type=0, group_id=('pt-BR_' + caption_task_id),
                preset_id='', text_preset_resource_id='',
                background_alpha=0., fonts=[], style_name='', sub_template_id=-1, subtitle_keywords=None,
                caption_template_info={'resource_id': '', 'path': ''}, combo_info={'text_templates': []})
            draft['materials']['texts'].append(mat)
            seg = segment('text', mat, start, end-start, index=1)
            if style['position'] == 'custom':
                # posição arrastada na prévia: centro da legenda em fração da tela -> transform do CapCut (-1 a 1)
                seg['clip']['transform']['x'] = round((float(style.get('pos_x', .5)) - .5) * 2, 4)
                seg['clip']['transform']['y'] = round((.5 - float(style.get('pos_y', .8))) * 2, 4)
            else:
                seg['clip']['transform']['y'] = {'top': .68, 'middle': 0., 'bottom': -.58}[style['position']]
            if wi == 0 and anim:
                # Entrada só quando a frase aparece; as trocas de palavra destacada não reanimam.
                mat_anim = _animacao_texto(anim, min(_us(float(efeitos.get('animacao_legenda_duracao') or .3)),
                                                     seg['target_timerange']['duration']))
                draft['materials'].setdefault('material_animations', []).append(mat_anim)
                seg['extra_material_refs'].append(mat_anim['id'])
            elif wi == 0 and style['animation'] != 'none':
                prop = 'KFTypeAlpha' if style['animation'] == 'fade' else 'UNIFORM_SCALE'
                seg['common_keyframes'] = [_keyframes(prop, [(0., 0. if prop == 'KFTypeAlpha' else .8),
                                                           (min(.11, (end-start)/2), 1.)])]
            text_track['segments'].append(seg)

    def audio_track(src, name, events, volume, index):
        filename = resources / (name + src.suffix.lower())
        shutil.copy2(src, filename)
        duration = media.probe(src)['duration']
        mat = copy.deepcopy(templates['audio'][0])
        mat.update(id=_id(), unique_id=_id(), local_material_id=_id(), path=filename.as_posix(),
                   name=name, type='extract_music', duration=_us(duration), music_id='', resource_id='',
                   effect_id='', text_id='', video_id='', wave_points=[])
        draft['materials']['audios'].append(mat)
        t = track('audio', name, index)
        for start, length in events:
            s = segment('audio', mat, start, length, 0., index)
            s.update(volume=volume, last_nonzero_volume=volume)
            t['segments'].append(s)

    if jcut:
        # Voz extraída do vídeo, com os mesmos cortes da edição normal.
        voz = JOBS / job['id'] / 'voz_jcut.m4a'
        subprocess.run([str(FFMPEG), '-v', 'error', '-y', '-i', str(source), '-vn', '-c:a', 'aac', '-b:a', '192k',
                        str(voz)], check=True, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        filename = resources / 'voz.m4a'
        shutil.copy2(voz, filename)
        mat = copy.deepcopy(templates['audio'][0])
        mat.update(id=_id(), unique_id=_id(), local_material_id=_id(), path=filename.as_posix(),
                   name='Voz', type='extract_music', duration=_us(media.probe(voz)['duration']), music_id='',
                   resource_id='', effect_id='', text_id='', video_id='', wave_points=[])
        draft['materials']['audios'].append(mat)
        t = track('audio', 'Voz (J-Cut)', 4)
        acur = 0.
        for start, end in segs_src:
            t['segments'].append(segment('audio', mat, acur, end-start, start, 4))
            acur += end-start

    if job['options']['music']:
        item = music_lib.get(job['options']['music_id'])
        src = music_lib.path(item)
        duration = media.probe(src)['duration']
        events, cursor = [], 0.
        while cursor < total-.001:
            length = min(duration, total-cursor)
            events.append((cursor, length))
            cursor += length
        audio_track(src, 'Trilha sonora', events, manifest['music_volume'], 2)
    fx = manifest.get('sound_effect')
    if fx and fx['events']:
        audio_track(Path(fx['path']), 'Efeitos sonoros', [(e['start'], e['duration']) for e in fx['events']], fx['volume'], 3)

    # Duas cópias são usadas pela geração atual do CapCut Desktop.
    store.write_json(final / 'draft_content.json', draft)
    store.write_json(final / 'draft_content.json.bak', draft)
    timeline = final / 'Timelines' / tid
    store.write_json(timeline / 'draft_content.json', draft)
    store.write_json(timeline / 'draft_content.json.bak', draft)
    store.write_json(final / 'Timelines/project.json', {'version': 0, 'id': project_id,
        'main_timeline_id': tid, 'create_time': now, 'update_time': now,
        'config': {'color_space': -1, 'hdr_vivid': False, 'mixed_track_mode_on': False,
                   'render_index_track_mode_on': False, 'use_float_render': False},
        'timelines': [{'id': tid, 'name': 'Linha do tempo 01', 'is_marked_delete': False,
                       'create_time': now, 'update_time': now}]})
    cover = JOBS / job['id'] / 'thumb.jpg'
    if cover.exists():
        shutil.copy2(cover, final / 'draft_cover.jpg')
        shutil.copy2(cover, timeline / 'draft_cover.jpg')
    imported, seen = [], set()
    for kind, plural in [('video', 'videos'), ('music', 'audios')]:
        for material in draft['materials'][plural]:
            if material['path'] in seen:
                continue
            seen.add(material['path'])
            imported.append({'id': material['local_material_id'], 'file_Path': material['path'],
                'extra_info': material.get('material_name') or material.get('name'), 'type': 0,
                'metetype': kind, 'duration': material['duration'], 'width': material.get('width', 0),
                'height': material.get('height', 0), 'import_time': now//1_000_000, 'import_time_ms': now,
                'create_time': now//1_000_000, 'item_source': 1, 'md5': '', 'enter_from': 0,
                'roughcut_time_range': {'start': 0, 'duration': material['duration']},
                'sub_time_range': {'start': -1, 'duration': -1}})
    meta = copy.deepcopy(templates['meta'])
    meta.update(draft_id=project_id, draft_name=job['name'], draft_fold_path=str(final),
        draft_root_path=str(root), draft_cover=(final / 'draft_cover.jpg').as_posix(),
        draft_materials=[{'type': 0, 'value': imported}], draft_materials_copied_info=[], draft_segment_extra_info=[],
        tm_draft_create=now, tm_draft_modified=now, tm_draft_removed=0, tm_duration=_us(total),
        cloud_draft_sync=False, cloud_draft_cover=False, draft_is_invisible=False,
        draft_timeline_materials_size_=sum(p.stat().st_size for p in resources.iterdir()))
    store.write_json(final / 'draft_meta_info.json', meta)
    return meta, draft


def export_project(jid, folder):
    if not re.fullmatch('[a-f0-9]{12}', jid or ''):
        raise ValueError('Projeto inválido.')
    with _export_lock:
        job = worker.load_job(jid)
        if not job or job.get('kind') != 'capcut' or job['status'] != 'done':
            raise ValueError('Aguarde a preparação do projeto terminar.')
        root, index = validate_folder(folder)
        previous = job.get('capcut_export')
        if previous and Path(previous['path']).parent == root and Path(previous['path']).is_dir():
            return previous
        if running():
            raise ValueError('Feche o CapCut para gerar o projeto. O vídeo preparado continua salvo aqui.')
        templates = _templates(root, index)
        manifest = store.read_json(JOBS / jid / 'capcut_timeline.json')
        if not manifest:
            raise ValueError('Timeline ausente. Prepare o projeto novamente.')
        destination = root / (engine.safe_name(job['name'])[:65] + '-' + store.new_id())
        # Somente o projeto concluído entra no cadastro do CapCut.
        destination.mkdir()
        try:
            meta, draft = build_draft(job, manifest, destination, root, templates)
            if running():
                raise ValueError('O CapCut foi aberto durante a gravação. Feche e tente novamente.')
            current = store.read_json(root / 'root_meta_info.json')
            if current != index:
                raise ValueError('O cadastro de projetos mudou. Tente gerar novamente com o CapCut fechado.')
            backup = DATA / 'capcut/backups' / f'root_meta_info-{time.time_ns()}.json'
            backup.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(root / 'root_meta_info.json', backup)
            entry = copy.deepcopy(index['all_draft_store'][0]) if index['all_draft_store'] else {}
            entry.update({k: v for k, v in meta.items() if k != 'draft_materials'})
            entry.update(draft_json_file=str(destination / 'draft_content.json'),
                         draft_timeline_materials_size=meta['draft_timeline_materials_size_'])
            new_index = copy.deepcopy(index)
            new_index['all_draft_store'].insert(0, entry)
            if isinstance(new_index.get('draft_ids'), list):
                new_index['draft_ids'].append(meta['draft_id'])
            elif isinstance(new_index.get('draft_ids'), int):
                new_index['draft_ids'] += 1
            store.write_json(root / 'root_meta_info.json', new_index)
        except Exception:
            # Só remove a pasta criada por esta chamada, nunca projetos existentes.
            if destination.parent == root and destination.name.endswith(tuple('0123456789abcdef')):
                shutil.rmtree(destination, ignore_errors=True)
            raise
        result = {'path': str(destination), 'name': job['name'], 'id': meta['draft_id'],
                  'tracks': len(draft['tracks']), 'backup': str(backup)}
        job['capcut_export'] = result
        worker.save_job(job)
        return result


@router.post('/export/{jid}')
async def export_endpoint(jid: str, request: Request):
    body = await request.json()
    try:
        return await run_in_threadpool(export_project, jid, body.get('folder'))
    except (ValueError, OSError) as e:
        raise HTTPException(400, str(e))


@router.post('/open')
def open_capcut():
    apps = default_root().parents[2] / 'Apps'
    candidates = sorted(apps.glob('*/CapCut.exe'), key=lambda p: p.stat().st_mtime, reverse=True)
    if not candidates:
        raise HTTPException(404, 'Executável do CapCut não encontrado. Abra pelo atalho do Windows.')
    subprocess.Popen([str(candidates[0])], creationflags=media.CREATE_NO_WINDOW)
    return {'ok': True}
