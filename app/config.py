"""Caminhos e constantes do Corte Automático."""
from pathlib import Path
import os
import shutil
import sys

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
FONTS = ROOT / "app" / "fonts"
DATA = Path(os.environ["CA_DATA"]) if os.environ.get("CA_DATA") else ROOT / "data"  # CA_DATA: pasta de teste
UPLOADS = DATA / "uploads"
JOBS = DATA / "jobs"
MUSIC = DATA / "music"
BRAND = DATA / "brand"
CACHE = DATA / "cache"

for _d in (DATA, UPLOADS, JOBS, MUSIC, BRAND, CACHE):
    _d.mkdir(parents=True, exist_ok=True)

FFMPEG = shutil.which("ffmpeg") or "ffmpeg"
FFPROBE = shutil.which("ffprobe") or "ffprobe"
PYTHON = sys.executable

VIDEO_EXT = {".mp4", ".mov", ".mkv", ".m4v", ".webm", ".avi"}
AUDIO_EXT = {".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"}
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp"}

HOST = "127.0.0.1"
PORT = int(os.environ.get("CA_PORT", "8765"))

REELS_MAX_FPS = int(os.environ.get("CA_REELS_FPS", "30"))  # Instagram: até 30 fps
REELS_WIDTH = int(os.environ.get("CA_REELS_WIDTH", "1080"))
