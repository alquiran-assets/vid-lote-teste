"""Configurações, predefinições, estilo de legenda e marca (arquivos JSON em data/)."""
from . import color, store
from .captions import BASE_STYLES, DEFAULT_STYLE
from .config import BRAND, DATA

SETTINGS_FILE = DATA / "settings.json"
PRESETS_FILE = DATA / "presets.json"
STYLE_FILE = DATA / "caption_style.json"
BRAND_FILE = BRAND / "brand.json"

DEFAULT_SETTINGS = {
    "name": "",
    "email": "",
    "password_hash": "",
    "avatar": False,
    "resolution": "1080",        # 720 | 1080 | 2160
    "quality": "alta",           # alta | media | leve
    "output_dir": "",            # pasta extra para copiar os vídeos prontos ("" = só no app)
    "language": "pt",            # pt | en | es | auto
    "whisper_model": "medium",   # tiny | base | small | medium (medium: o dono cobrou palavras erradas com o small, 04/12/26)
    "music_volume": 0.18,        # volume da música em relação à voz (0..1)
}

DEFAULT_OPTIONS = {
    "cut_silence": True,
    "silence_level": "media",    # leve | media | forte
    "captions": True,
    "aspect": "original",        # original | 9:16 | 1:1 | 16:9
    "music": False,
    "music_id": None,
    "denoise": False,
    "auto_zoom": False,
    "brand": False,              # logo + abertura/encerramento de "Minha marca"
    "color": None,               # ajustes de cor manuais (app/color.py)
    "cut_engine": "vidlote",     # vidlote | auto-editor (app/ferramentas.py)
    "cut_motion": False,         # com Auto-Editor: corta também trecho parado
    "jcut": False,               # Plugin CapCut: próxima fala começa antes da troca de imagem
    "legenda_precisa": False,    # alinha as palavras com WhisperX
    "motion": False,
    "foco_falante": False,       # câmera fecha em quem está falando (podcast com 2 pessoas), troca quando o outro fala
    "movimento": False,          # câmera viva: aproxima/afasta devagar dentro de cada plano             # Motion de influencer (app/motion.py): vertical, recorte, efeitos e legenda própria
    "apoio": False,              # biblioteca de apoio: imagens/vídeos do dono encaixados quando a fala cita a etiqueta (app/apoio.py)
    "apoio_pb": False,           # apoio em preto e branco
    "sem_efeitos": False,        # sem cliques/efeitos sonoros (o dono põe os sons no CapCut)
}

DEFAULT_PRESETS = [
    {"id": "shorts-youtube", "name": "Shorts YouTube", "icon": "smart_display",
     "options": {**DEFAULT_OPTIONS, "aspect": "9:16", "auto_zoom": True, "silence_level": "forte"}},
    {"id": "reels-instagram", "name": "Reels Instagram", "icon": "photo_camera",
     "options": {**DEFAULT_OPTIONS, "aspect": "9:16", "auto_zoom": True, "music": True}},
    {"id": "video-longo", "name": "Vídeo longo", "icon": "movie",
     "options": {**DEFAULT_OPTIONS, "captions": False, "silence_level": "leve", "denoise": True}},
    {"id": "podcast-horizontal", "name": "Podcast horizontal", "icon": "podcasts",
     "options": {**DEFAULT_OPTIONS, "silence_level": "leve", "foco_falante": True, "movimento": True}},
    {"id": "podcast-vertical", "name": "Podcast vertical (Shorts)", "icon": "podcasts",
     "options": {**DEFAULT_OPTIONS, "aspect": "9:16", "silence_level": "leve", "movimento": True}},
]
NOVOS_PRESETS = ("podcast-horizontal", "podcast-vertical")  # entram também em quem já tem presets.json

DEFAULT_BRAND = {
    "logo": False,
    "logo_position": "top-right",   # top-left | top-right | bottom-left | bottom-right
    "logo_opacity": 0.85,
    "logo_size": 0.14,              # fração da largura do vídeo
    "intro": False,
    "outro": False,
    "colors": ["#7C5CFF", "#FF5CA8", "#FFFFFF"],
}


def get_settings() -> dict:
    return {**DEFAULT_SETTINGS, **(store.read_json(SETTINGS_FILE, {}) or {})}


def save_settings(patch: dict) -> dict:
    allowed = set(DEFAULT_SETTINGS) - {"password_hash"}
    return store.update_json(SETTINGS_FILE, lambda d: {**DEFAULT_SETTINGS, **(d or {}),
                                                       **{k: v for k, v in patch.items() if k in allowed}}, {})


def set_password_hash(h: str) -> None:
    store.update_json(SETTINGS_FILE, lambda d: {**DEFAULT_SETTINGS, **(d or {}), "password_hash": h}, {})


def get_presets() -> list:
    data = store.read_json(PRESETS_FILE)
    if data is None:
        store.write_json(PRESETS_FILE, DEFAULT_PRESETS)
        data = DEFAULT_PRESETS
    marca = DATA / "presets_podcast_ok"
    if not marca.exists():  # só uma vez: se o dono apagar depois, não volta
        faltam = [p for p in DEFAULT_PRESETS if p["id"] in NOVOS_PRESETS and all(x.get("id") != p["id"] for x in data)]
        if faltam:  # só acrescenta; nada do que o dono já tem é mexido
            data = data + faltam
            store.write_json(PRESETS_FILE, data)
        marca.write_text("ok", encoding="utf-8")
    return data


def save_presets(presets: list) -> None:
    store.write_json(PRESETS_FILE, presets)


def get_caption_style() -> dict:
    return {**DEFAULT_STYLE, **(store.read_json(STYLE_FILE, {}) or {})}


def clean_caption_style(style: dict) -> dict:
    """Estilo de legenda validado (usado no estilo salvo e no estilo escolhido no lote)."""
    import re
    clean = {k: style[k] for k in DEFAULT_STYLE if k in (style or {})}
    merged = {**DEFAULT_STYLE, **clean}
    for k in ("text_color", "highlight_color", "outline_color"):
        if not isinstance(merged.get(k), str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", merged[k]):
            merged[k] = DEFAULT_STYLE[k]
    for k, lo, hi in (("size", 24, 700), ("outline", 0, 12), ("shadow", 0, 10), ("words_per_line", 1, 8)):
        try:
            merged[k] = max(lo, min(hi, int(merged[k])))
        except (TypeError, ValueError):
            merged[k] = DEFAULT_STYLE[k]
    if merged.get("animation") not in ("none", "pop", "fade"):
        merged["animation"] = DEFAULT_STYLE["animation"]
    merged["uppercase"] = bool(merged.get("uppercase"))
    for k in ("bold", "emphasis", "emphasis_italic"):
        merged[k] = bool(merged.get(k, DEFAULT_STYLE[k]))
    if not isinstance(merged.get("emphasis_color"), str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", merged["emphasis_color"]):
        merged["emphasis_color"] = DEFAULT_STYLE["emphasis_color"]
    if not isinstance(merged.get("key_color"), str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", merged["key_color"]):
        merged["key_color"] = DEFAULT_STYLE["key_color"]
    try:
        merged["key_scale"] = round(max(0.5, min(4.0, float(merged.get("key_scale", 1.0)))), 3)
    except (TypeError, ValueError):
        merged["key_scale"] = 1.0
    for k in ("key_mode", "key_italic", "key_bold", "key_uppercase", "key_line", "italic", "reveal"):
        merged[k] = bool(merged.get(k, DEFAULT_STYLE[k]))
    merged["key_font"] = str(merged.get("key_font") or merged.get("font") or "Inter")[:80]
    if merged.get("formato") not in ("", "fernando", "cinema", "tipografico", "finch", "flavio"):
        merged["formato"] = ""
    merged["font"] = str(merged.get("font") or DEFAULT_STYLE["font"])[:80]
    merged["name"] = str(merged.get("name") or "Personalizado")[:80]
    if merged.get("position") not in ("top", "middle", "bottom", "custom"):
        merged["position"] = "bottom"
    for k, d in (("pos_x", 0.5), ("pos_y", 0.8)):
        try:
            merged[k] = round(min(0.95, max(0.05, float(merged.get(k, d)))), 4)
        except (TypeError, ValueError):
            merged[k] = d
    return merged


def save_caption_style(style: dict) -> dict:
    merged = clean_caption_style(style)
    store.write_json(STYLE_FILE, merged)
    return merged


def base_styles() -> list:
    return BASE_STYLES


def get_brand() -> dict:
    data = {**DEFAULT_BRAND, **(store.read_json(BRAND_FILE, {}) or {})}
    data["logo"] = any((BRAND / f"logo{e}").exists() for e in (".png", ".jpg", ".jpeg", ".webp"))
    data["intro"] = (BRAND / "intro.mp4").exists()
    data["outro"] = (BRAND / "outro.mp4").exists()
    return data


def save_brand(patch: dict) -> dict:
    allowed = {"logo_position", "logo_opacity", "logo_size", "colors"}
    store.update_json(BRAND_FILE, lambda d: {**(d or {}), **{k: v for k, v in patch.items() if k in allowed}}, {})
    return get_brand()


def brand_logo_path():
    for e in (".png", ".jpg", ".jpeg", ".webp"):
        p = BRAND / f"logo{e}"
        if p.exists():
            return p
    return None


def normalize_options(opts: dict | None) -> dict:
    o = {**DEFAULT_OPTIONS, **{k: v for k, v in (opts or {}).items() if k in DEFAULT_OPTIONS}}
    if o["aspect"] not in ("original", "9:16", "1:1", "16:9", "cinema", "fundo"):
        o["aspect"] = "original"
    if o["silence_level"] not in ("leve", "media", "forte"):
        o["silence_level"] = "media"
    if o["cut_engine"] not in ("vidlote", "auto-editor"):
        o["cut_engine"] = "vidlote"
    for k in ("cut_silence", "captions", "music", "denoise", "auto_zoom", "brand", "cut_motion", "legenda_precisa", "jcut", "motion", "foco_falante", "movimento", "apoio", "apoio_pb", "sem_efeitos"):
        o[k] = bool(o[k])
    if o["motion"]:
        o["aspect"] = "9:16"  # o motion é só para vídeo vertical
    o["color"] = color.normalize(o.get("color"))
    return o
