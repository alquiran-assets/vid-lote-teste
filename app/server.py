"""Servidor local do Corte Automático (FastAPI)."""
import hashlib
import hmac
import json
import os
import secrets
import shutil
import subprocess
import tempfile
import time
import zipfile
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool

from . import apoio, capcut, engine, ferramentas, media, music_lib, phrases, settings, shorts, store, uploads, worker
from .config import BRAND, CACHE, DATA, FFMPEG, HOST, IMAGE_EXT, AUDIO_EXT, JOBS, PORT, PYTHON, UPLOADS, VIDEO_EXT, WEB

app = FastAPI(title="Vid Lote")
app.include_router(capcut.router)
app.include_router(ferramentas.router)  # /api/ferramentas (passa pelo mesmo guard de Host/Origin)
SESSIONS_FILE = DATA / "sessions.json"
SESSION_DAYS = 30


# ---------------------------------------------------------------- utilidades

def err(status: int, msg: str):
    raise HTTPException(status_code=status, detail=msg)


async def save_body(request: Request, dst: Path, max_bytes: int = 4 * 1024 ** 3) -> int:
    """Grava o corpo da requisição direto no disco (sem carregar na memória)."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    total = 0
    with open(dst, "wb") as f:
        async for chunk in request.stream():
            total += len(chunk)
            if total > max_bytes:
                f.close()
                dst.unlink(missing_ok=True)
                err(413, "Arquivo grande demais.")
            f.write(chunk)
    if total == 0:
        dst.unlink(missing_ok=True)
        err(400, "Arquivo vazio.")
    return total


def ext_of(name: str, allowed: set, default: str) -> str:
    e = Path(name or "").suffix.lower()
    return e if e in allowed else default


def download_response(path: Path, filename: str, download: bool):
    if not path.exists():
        err(404, "Arquivo não encontrado.")
    headers = {"Cache-Control": "no-cache"}   # o vídeo pode ser gerado de novo com o mesmo endereço (legenda ajustada)
    if download:
        headers["Content-Disposition"] = f"attachment; filename*=UTF-8''{quote(filename)}"
    return FileResponse(path, headers=headers)


def job_public(j: dict) -> dict:
    up = uploads.get(j["upload_id"]) or {}
    out = dict(j)
    out["upload_name"] = up.get("name")
    out["has_video"] = (JOBS / j["id"] / "video.mp4").exists() and j["status"] == "done"
    out["has_srt"] = (JOBS / j["id"] / "legenda.srt").exists() and j["status"] == "done"
    return out


def upload_public(u: dict, jobs: list | None = None) -> dict:
    jobs = jobs if jobs is not None else worker.all_jobs()
    mine = [j for j in jobs if j["upload_id"] == u["id"] and j["kind"] == "edit"]
    out = dict(u)
    out["edits"] = len(mine)
    out["edited"] = any(j["status"] == "done" for j in mine)
    out["shorts_ready"] = (UPLOADS / u["id"] / "shorts.json").exists()
    return out


# ---------------------------------------------------------------- autenticação

def _hash(password: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 200_000)
    return f"{salt}${dk.hex()}"


def _check(password: str, stored: str) -> bool:
    if "$" not in (stored or ""):
        return False
    salt = stored.split("$", 1)[0]
    return hmac.compare_digest(_hash(password, salt), stored)


def _sessions() -> dict:
    data = store.read_json(SESSIONS_FILE, {}) or {}
    now = time.time()
    return {k: v for k, v in data.items() if v > now}


def _logged(request: Request) -> bool:
    # Login removido a pedido do dono: o app roda so neste computador (127.0.0.1), entao entra direto.
    return True


def _same_origin(request: Request) -> bool:
    """Só aceita pedidos feitos pelo próprio app (Host local e, se houver, Origin local)."""
    hosts = {f"{h}:{PORT}" for h in (HOST, "localhost")}
    if request.headers.get("host", "") not in hosts:
        return False
    origin = request.headers.get("origin")
    return origin is None or origin in {f"http://{h}" for h in hosts}


@app.middleware("http")
async def guard(request: Request, call_next):
    path = request.url.path
    if path.startswith("/api/") and not _same_origin(request):
        return JSONResponse({"detail": "Pedido de origem desconhecida."}, status_code=403)
    if path.startswith("/api/") and not path.startswith("/api/auth/") and path != "/api/system":
        if not _logged(request):
            return JSONResponse({"detail": "Faça login para continuar."}, status_code=401)
    response = await call_next(request)
    if path.startswith("/static/js/") or path.startswith("/static/index"):
        response.headers["Cache-Control"] = "no-cache"  # revalida: atualização do app aparece na hora
    return response


def _start_session(resp: JSONResponse) -> JSONResponse:
    tok = secrets.token_urlsafe(32)
    store.update_json(SESSIONS_FILE, lambda d: {**{k: v for k, v in (d or {}).items() if v > time.time()},
                                                tok: time.time() + SESSION_DAYS * 86400}, {})
    resp.set_cookie("ca_sessao", tok, max_age=SESSION_DAYS * 86400, httponly=True, samesite="lax")
    return resp


@app.get("/api/auth/state")
def auth_state(request: Request):
    cfg = settings.get_settings()
    return {"configured": True, "logged_in": _logged(request),
            "name": cfg.get("name") if _logged(request) else None,
            "email": cfg.get("email") if _logged(request) else None,
            "avatar": bool(cfg.get("avatar")) if _logged(request) else False}


@app.post("/api/auth/setup")
async def auth_setup(request: Request):
    cfg = settings.get_settings()
    if cfg.get("password_hash"):
        err(400, "O acesso já foi criado. Use Entrar.")
    body = await request.json()
    email = str(body.get("email", "")).strip().lower()
    pw = str(body.get("password", ""))
    if "@" not in email:
        err(400, "Digite um e-mail válido.")
    if len(pw) < 6:
        err(400, "A senha precisa ter pelo menos 6 caracteres.")
    settings.save_settings({"email": email, "name": str(body.get("name") or email.split("@")[0]).strip()[:80]})
    settings.set_password_hash(_hash(pw))
    return _start_session(JSONResponse({"ok": True}))


@app.post("/api/auth/login")
async def auth_login(request: Request):
    body = await request.json()
    cfg = settings.get_settings()
    email = str(body.get("email", "")).strip().lower()
    if not cfg.get("password_hash"):
        err(400, "Crie seu acesso primeiro.")
    if email != (cfg.get("email") or "").lower() or not _check(str(body.get("password", "")), cfg["password_hash"]):
        err(401, "E-mail ou senha incorretos.")
    return _start_session(JSONResponse({"ok": True}))


@app.post("/api/auth/logout")
def auth_logout(request: Request):
    tok = request.cookies.get("ca_sessao")
    store.update_json(SESSIONS_FILE, lambda d: {k: v for k, v in (d or {}).items() if k != tok}, {})
    resp = JSONResponse({"ok": True})
    resp.delete_cookie("ca_sessao")
    return resp


@app.post("/api/auth/reset")
async def auth_reset(request: Request):
    """Esqueci minha senha: como o app é local, basta provar que está no PC (arquivo de liberação)."""
    flag = DATA / "LIBERAR_SENHA.txt"
    if not flag.exists():
        return {"ok": False, "flag_path": str(flag)}
    body = await request.json()
    pw = str(body.get("password", ""))
    if len(pw) < 6:
        err(400, "A senha precisa ter pelo menos 6 caracteres.")
    settings.set_password_hash(_hash(pw))
    flag.unlink(missing_ok=True)
    store.write_json(SESSIONS_FILE, {})
    return _start_session(JSONResponse({"ok": True}))


@app.put("/api/settings/password")
async def change_password(request: Request):
    body = await request.json()
    cfg = settings.get_settings()
    if not _check(str(body.get("current", "")), cfg.get("password_hash", "")):
        err(400, "A senha atual está incorreta.")
    if len(str(body.get("new", ""))) < 6:
        err(400, "A nova senha precisa ter pelo menos 6 caracteres.")
    settings.set_password_hash(_hash(str(body["new"])))
    return {"ok": True}


# ---------------------------------------------------------------- sistema

@app.get("/api/system")
def system():
    jobs = worker.all_jobs()
    models = sorted(p.stem for p in (Path.home() / ".cache" / "whisper").glob("*.pt"))
    return {
        "ffmpeg": bool(shutil.which(FFMPEG) or Path(FFMPEG).exists()),
        "whisper_models": models,
        "processing": next((j["id"] for j in jobs if j["status"] == "processing"), None),
        "queued": sum(1 for j in jobs if j["status"] == "queued"),
    }


# ---------------------------------------------------------------- uploads

@app.put("/api/uploads")
async def upload_video(request: Request, name: str):
    uid = store.new_id()
    dst = UPLOADS / uid / f"source{ext_of(name, VIDEO_EXT, '.mp4')}"
    if Path(name).suffix.lower() not in VIDEO_EXT:
        err(400, "Formato não aceito. Envie MP4, MOV, MKV, M4V, WEBM ou AVI.")
    await save_body(request, dst)
    try:
        up = uploads.register(uid, Path(name).name, dst)
    except media.MediaError as e:
        err(400, str(e))
    return upload_public(up)


@app.get("/api/uploads")
def list_uploads():
    jobs = worker.all_jobs()
    return [upload_public(u, jobs) for u in uploads.all_uploads()]


@app.get("/api/uploads/{uid}")
def get_upload(uid: str):
    up = uploads.get(uid) or err(404, "Vídeo não encontrado.")
    return upload_public(up)


@app.delete("/api/uploads/{uid}")
def delete_upload(uid: str):
    if any(j["upload_id"] == uid and j["status"] in ("queued", "processing") for j in worker.all_jobs()):
        err(400, "Esse vídeo está sendo editado agora. Cancele a edição antes de excluir.")
    return {"ok": uploads.delete(uid)}


@app.get("/api/uploads/{uid}/thumb")
def upload_thumb(uid: str):
    p = UPLOADS / uid / "thumb.jpg"
    return FileResponse(p) if p.exists() else err(404, "Sem miniatura.")


@app.post("/api/uploads/{uid}/preview")
async def color_preview(uid: str, request: Request):
    """Um quadro do vídeo com os ajustes de cor aplicados (prévia fiel ao render)."""
    from fastapi.responses import Response
    from . import color
    up = uploads.get(uid) or err(404, "Vídeo não encontrado.")
    body = await request.json()
    t = min(max(float(body.get("t", up["duration"] / 2)), 0), max(up["duration"] - 0.1, 0))
    c = {**(body.get("color") or {}), "ativo": True}
    chain = color.build_filter(c)
    vf = "scale=-2:720" + (f",{chain}" if chain else "")
    r = subprocess.run([FFMPEG, "-v", "error", "-nostdin", "-ss", f"{t:.2f}", "-i", str(uploads.file_path(up)),
                        "-frames:v", "1", "-vf", vf, "-q:v", "3", "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1"],
                       capture_output=True, creationflags=media.CREATE_NO_WINDOW)
    if r.returncode != 0 or not r.stdout:
        err(500, "Não foi possível gerar a prévia.")
    return Response(r.stdout, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@app.get("/api/uploads/{uid}/video")
def upload_video_file(uid: str):
    up = uploads.get(uid) or err(404, "Vídeo não encontrado.")
    return FileResponse(uploads.file_path(up))


# ---------------------------------------------------------------- biblioteca de apoio (b-roll)

def _apoio_publico(uid: str, a: dict) -> dict:
    return {**a, "thumb": f"/api/uploads/{uid}/apoio/{a['id']}/thumb"}


@app.get("/api/uploads/{uid}/apoio")
def apoio_listar(uid: str):
    uploads.get(uid) or err(404, "Vídeo não encontrado.")
    return [_apoio_publico(uid, a) for a in apoio.listar(uid)]


@app.put("/api/uploads/{uid}/apoio")
async def apoio_enviar(uid: str, request: Request, name: str):
    uploads.get(uid) or err(404, "Vídeo não encontrado.")
    ext = Path(name).suffix.lower()
    if apoio.tipo_de(ext) is None:
        err(400, "Aceito imagem (PNG, JPG, WEBP) ou vídeo (MP4, MOV, MKV, M4V, WEBM, AVI).")
    aid = store.new_id()
    dst = UPLOADS / uid / "apoio" / f"{aid}{ext}"
    await save_body(request, dst, max_bytes=1024 ** 3)
    try:
        return _apoio_publico(uid, await run_in_threadpool(apoio.registrar, uid, dst, Path(name).name))
    except media.MediaError as e:
        err(400, str(e))


@app.patch("/api/uploads/{uid}/apoio/{aid}")
async def apoio_etiquetar(uid: str, aid: str, request: Request):
    body = await request.json()
    a = apoio.etiquetar(uid, aid, str(body.get("etiqueta") or "")) if _id_ok(uid) and _id_ok(aid) else None
    return _apoio_publico(uid, a) if a else err(404, "Asset não encontrado.")


@app.delete("/api/uploads/{uid}/apoio/{aid}")
def apoio_remover(uid: str, aid: str):
    if not (_id_ok(uid) and _id_ok(aid)):
        err(400, "Pedido inválido.")
    return {"ok": apoio.remover(uid, aid)}   # só tira da lista; o arquivo copiado fica na pasta (nada é apagado)


@app.get("/api/uploads/{uid}/apoio/{aid}/thumb")
def apoio_thumb(uid: str, aid: str):
    if not (_id_ok(uid) and _id_ok(aid)):
        err(400, "Pedido inválido.")
    p = UPLOADS / uid / "apoio" / f"{aid}.jpg"
    return FileResponse(p) if p.exists() else err(404, "Sem miniatura.")


def _pasta_do_dono(raw) -> Path:
    raw = str(raw or "").strip().strip('"')
    root = Path(raw) if raw else None   # Path("") viraria "." (a pasta do próprio app)
    try:
        ok = bool(root) and root.is_absolute() and root.is_dir()
    except OSError:
        ok = False
    if not ok:
        err(400, "Pasta não encontrada. Cole o caminho completo, ex: D:/Videos/Projeto 1.")
    return root


@app.post("/api/apoio/pasta")
async def apoio_pasta(request: Request):
    """Pasta do dono com o vídeo + os assets: o vídeo mais longo é o principal, o resto vira biblioteca de apoio."""
    body = await request.json()
    root = _pasta_do_dono(body.get("path"))
    try:
        r = await run_in_threadpool(apoio.escanear_pasta, root, body.get("principal"))
        if "escolher" in r:
            return {"escolher": r["escolher"]}

        def _importar():
            up = uploads.import_file(r["principal"])
            n, falhas = 0, []
            for p in r["assets"]:
                try:
                    apoio.importar_arquivo(up["id"], p)
                    n += 1
                except media.MediaError as e:
                    falhas.append(f"{p.name}: {e}")
            return up, n, falhas
        up, n, falhas = await run_in_threadpool(_importar)
    except media.MediaError as e:
        err(400, str(e))
    return {"upload": upload_public(up), "assets": n, "falhas": falhas}


@app.post("/api/apoio/escolher-pasta")
async def apoio_escolher_pasta():
    """Abre a janela do Windows para escolher a pasta (o app roda no computador do dono)."""
    code = ("import tkinter as t;from tkinter import filedialog as f;r=t.Tk();r.withdraw();r.attributes('-topmost',True);"
            "print(f.askdirectory(title='Pasta com o vídeo e os assets'))")
    def _abrir():
        return subprocess.run([PYTHON, "-c", code], capture_output=True, creationflags=media.CREATE_NO_WINDOW, timeout=300)
    try:
        r = await run_in_threadpool(_abrir)
    except Exception:
        err(500, "Não consegui abrir a janela. Cole o caminho da pasta.")
    return {"path": r.stdout.decode("utf-8", "replace").strip().replace("/", "\\")}


# ---------------------------------------------------------------- shorts

@app.post("/api/uploads/{uid}/analyze")
async def analyze(uid: str, request: Request):
    up = uploads.get(uid) or err(404, "Vídeo não encontrado.")
    try:
        body = await request.json()
    except Exception:
        body = {}
    for j in worker.all_jobs():
        if j["upload_id"] == uid and j["kind"] == "analyze" and j["status"] in ("queued", "processing"):
            return job_public(j)
    from . import analise
    ia = bool((body or {}).get("ia")) and analise.claude_disponivel()
    j = worker.create_job(kind="analyze", upload_id=uid, name=f"Análise de cortes: {up['name']}", extra={"ia": ia})
    return job_public(j)


@app.get("/api/uploads/{uid}/shorts")
def get_shorts(uid: str):
    uploads.get(uid) or err(404, "Vídeo não encontrado.")
    jobs = [j for j in worker.all_jobs() if j["upload_id"] == uid and j["kind"] == "analyze"]
    data = store.read_json(UPLOADS / uid / "shorts.json") or {}
    from . import analise
    return {"job": job_public(jobs[0]) if jobs else None, "candidates": data.get("candidates"),
            "analise": store.read_json(UPLOADS / uid / "analise.json"), "ia_disponivel": analise.claude_disponivel()}


@app.post("/api/uploads/{uid}/shorts")
async def make_shorts(uid: str, request: Request):
    up = uploads.get(uid) or err(404, "Vídeo não encontrado.")
    body = await request.json()
    cands = body.get("candidates") or []
    if not cands:
        err(400, "Escolha pelo menos um corte.")
    opts = _options_from(body)
    batch = store.new_id()
    created = []
    for c in cands:
        s, e = float(c["start"]), float(c["end"])
        if e - s < 1:
            continue
        title = str(c.get("title") or "Corte").strip()[:80]
        created.append(job_public(worker.create_job(kind="edit", upload_id=uid, name=title, options=opts,
                                                    rng=[s, min(e, up["duration"])], batch_id=batch,
                                                    preset_name=body.get("preset_name"))))
    return {"batch_id": batch, "jobs": created}


# ---------------------------------------------------------------- jobs

def _options_from(body: dict) -> dict:
    if body.get("preset_id"):
        p = next((p for p in settings.get_presets() if p["id"] == body["preset_id"]), None)
        if not p:
            err(400, "Predefinição não encontrada.")
        return {**p["options"], **(body.get("options") or {})}
    return body.get("options") or {}


@app.post("/api/jobs")
async def create_job(request: Request):
    body = await request.json()
    up = uploads.get(body.get("upload_id", "")) or err(404, "Vídeo não encontrado.")
    opts = _options_from(body)
    if opts.get("music") and not opts.get("music_id"):
        err(400, "Escolha uma música da biblioteca ou desligue a música de fundo.")
    name = str(body.get("name") or Path(up["name"]).stem).strip()[:120]
    pname = None
    if body.get("preset_id"):
        pname = next((p["name"] for p in settings.get_presets() if p["id"] == body["preset_id"]), None)
    extra = None  # formato escolhido na tela de edição traz a legenda dele
    if isinstance(body.get("caption_style"), dict):
        extra = {"caption_style": settings.clean_caption_style(body["caption_style"])}
    rng = None   # trecho a editar (ex.: começar na 1ª frase que o dono quer, sem o começo do corte)
    if isinstance(body.get("range"), list) and len(body["range"]) == 2:
        try:
            a, b = float(body["range"][0]), float(body["range"][1])
        except (TypeError, ValueError):
            err(400, "Trecho inválido.")
        if not (0 <= a < b <= up["duration"] + 0.5):
            err(400, "Trecho fora do vídeo.")
        rng = [a, min(b, up["duration"])]
    j = worker.create_job(kind="edit", upload_id=up["id"], name=name, options=opts, batch_id=body.get("batch_id"),
                          preset_name=pname or body.get("formato_nome"), rng=rng, extra=extra)
    return job_public(j)


@app.get("/api/formatos")
def get_formatos():
    from . import formatos
    return formatos.listar()


def _id_ok(x: str) -> bool:
    return bool(x) and len(x) <= 64 and all(c.isalnum() or c in "-_" for c in x)


@app.post("/api/uploads/{uid}/previa")
async def previa_formato(uid: str, request: Request):
    """Prévia de ~8 s do vídeo do dono no formato escolhido (cartão da tela de edição)."""
    from . import previa
    body = await request.json()
    fid, saida = str(body.get("formato") or ""), str(body.get("saida") or "")
    legenda = body.get("legenda")   # None = a do formato, "" = sem legenda, nome = estilo escolhido
    opcoes = body.get("opcoes")     # ajustes da barra lateral (None = cartão, só formato e legenda)
    if (not _id_ok(uid) or (fid and not _id_ok(fid)) or (legenda is not None and (not isinstance(legenda, str) or len(legenda) > 80))
            or (opcoes is not None and (not isinstance(opcoes, dict) or len(json.dumps(opcoes)) > 8000))):
        err(400, "Pedido inválido.")
    try:
        estilo = body.get("estilo")   # estilo editado no lote (dict); None = usa legenda/formato
        if estilo is not None:
            if not isinstance(estilo, dict) or len(json.dumps(estilo)) > 8000:
                err(400, "Pedido inválido.")
            estilo = settings.clean_caption_style(estilo)
        p = await run_in_threadpool(previa.gerar, uid, fid or None, saida, legenda, opcoes, estilo)
    except FileNotFoundError as e:
        err(404, str(e))
    except ValueError as e:
        err(400, str(e))
    except Exception as e:
        err(500, f"Não foi possível gerar a prévia: {str(e)[:200]}")
    return {"url": f"/api/uploads/{uid}/previa/{p.name}"}


@app.get("/api/uploads/{uid}/previa/{nome}")
def previa_arquivo(uid: str, nome: str):
    if not _id_ok(uid) or not nome.endswith(".mp4") or not _id_ok(nome[:-4]):
        err(400, "Pedido inválido.")
    p = UPLOADS / uid / "previas" / nome
    return FileResponse(p, media_type="video/mp4") if p.exists() else err(404, "Prévia não encontrada.")


@app.post("/api/batch")
async def create_batch(request: Request):
    body = await request.json()
    items = body.get("items") or []
    if not items:
        err(400, "Adicione pelo menos um vídeo ao lote.")
    batch = store.new_id()
    created = []
    # legenda escolhida na etapa "Escolha a legenda" do lote (não vem das predefinições)
    extra = None
    if isinstance(body.get("caption_style"), dict):
        extra = {"caption_style": settings.clean_caption_style(body["caption_style"])}
    for it in items:
        up = uploads.get(it.get("upload_id", ""))
        if not up:
            continue
        opts = _options_from(it)
        if "captions" in body:
            opts["captions"] = bool(body["captions"])
        if body.get("cut_silence"):
            opts["cut_silence"] = True
        pname = next((p["name"] for p in settings.get_presets() if p["id"] == it.get("preset_id")), None)
        created.append(job_public(worker.create_job(kind="edit", upload_id=up["id"], name=Path(up["name"]).stem,
                                                    options=opts, batch_id=batch, preset_name=pname, extra=extra)))
    return {"batch_id": batch, "jobs": created}


@app.get("/api/jobs")
def list_jobs(kind: str = "edit", batch: str | None = None):
    jobs = worker.all_jobs()
    if kind != "all":
        kinds = ("edit", "phrase") if kind == "edit" else (kind,)
        jobs = [j for j in jobs if j["kind"] in kinds]
    if batch:
        jobs = [j for j in jobs if j.get("batch_id") == batch]
    return [job_public(j) for j in jobs]


@app.get("/api/jobs/zip")
def jobs_zip(ids: str):
    files = []
    used = set()
    for jid in [i for i in ids.split(",") if i]:
        j = worker.load_job(jid)
        p = JOBS / jid / "video.mp4"
        if j and j["status"] == "done" and p.exists():
            base = engine.safe_name(j["name"])
            name, k = f"{base}.mp4", 2
            while name in used:
                name, k = f"{base} ({k}).mp4", k + 1
            used.add(name)
            files.append((p, name))
    if not files:
        err(400, "Nenhum vídeo pronto para baixar.")
    fd, tmp = tempfile.mkstemp(suffix=".zip", dir=str(CACHE))
    os.close(fd)
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_STORED) as z:
        for p, name in files:
            z.write(p, name)
    return FileResponse(tmp, filename="videos-editados.zip", media_type="application/zip",
                        background=BackgroundTask(lambda: Path(tmp).unlink(missing_ok=True)))


@app.get("/api/jobs/{jid}")
def get_job(jid: str):
    j = worker.load_job(jid) or err(404, "Edição não encontrada.")
    return job_public(j)


@app.post("/api/jobs/{jid}/cancel")
def cancel(jid: str):
    j = worker.cancel_job(jid) or err(404, "Edição não encontrada.")
    return job_public(worker.load_job(jid) or j)


# ---------------------------------------------------------------- ajustar a legenda e gerar de novo (tela Resultado)
def _arq_transcricao(j: dict) -> Path:
    cfg = settings.get_settings()
    return CACHE / j["upload_id"] / f"transcript_{cfg['whisper_model']}_{cfg['language']}.json"


def _e_caixa_alta(s: str) -> bool:
    letras = [c for c in s if c.isalpha()]
    return len(letras) >= 2 and all(c.isupper() for c in letras)


def _exibir(w: dict) -> str:
    """Como a palavra aparece na tela de ajuste: as que o dono marcou para destaque voltam em CAIXA ALTA."""
    return w["w"].upper() if w.get("forcar") else w["w"]


def _aplicar_caixa(w: dict, n: str) -> None:
    """Palavra digitada em CAIXA ALTA = destaque forçado (dono 04/12/26). No vídeo ela sai normal (minúscula);
    a marca fica em w["forcar"] e o destaque (app/destaque.py) a usa como palavra-chave da frase."""
    if w.get("forcar") and n == _exibir(w):
        return
    era_sigla = _e_caixa_alta(w["w"]) and not w.get("forcar")   # sigla que o Whisper já escreveu em caixa alta (RH, CLT)
    if _e_caixa_alta(n) and not era_sigla:
        base = n.lower()
        if w["w"][:1].isupper() and not _e_caixa_alta(w["w"]):
            base = base[:1].upper() + base[1:]
        w["w"], w["forcar"] = base, True
    else:
        w["w"] = n
        w.pop("forcar", None)


@app.get("/api/jobs/{jid}/legenda")
def ler_legenda(jid: str):
    j = worker.load_job(jid) or err(404, "Edição não encontrada.")
    from . import correcoes
    arq = _arq_transcricao(j)
    tr = correcoes.corrigir(store.read_json(arq), store.read_json(arq.with_name(arq.stem + "_original.json")))
    if not tr:
        err(404, "Esta edição não tem legenda para ajustar.")
    r0, r1 = (j.get("range") or (0, 1e9))[:2]
    return [{"i": i, "start": sg["start"], "end": sg["end"], "text": " ".join(_exibir(w) for w in sg.get("words", []))}
            for i, sg in enumerate(tr.get("segments", [])) if r0 - 0.5 <= sg["start"] < r1]


@app.put("/api/jobs/{jid}/legenda")
async def salvar_legenda(jid: str, request: Request):
    """Troca o texto das frases na transcrição do vídeo (a mesma que o render usa). Mesmo número de palavras:
    mantém o tempo de cada uma; número diferente: reparte o tempo da frase pelo tamanho de cada palavra."""
    j = worker.load_job(jid) or err(404, "Edição não encontrada.")
    body = await request.json()
    frases = body.get("frases") if isinstance(body, dict) else None
    if not isinstance(frases, list) or len(frases) > 2000:
        err(400, "Pedido inválido.")
    arq = _arq_transcricao(j)
    tr = store.read_json(arq) or err(404, "Esta edição não tem legenda para ajustar.")
    orig = arq.with_name(arq.stem + "_original.json")
    if not orig.exists():
        store.write_json(orig, tr)   # guarda a transcrição de antes do primeiro ajuste
    segs = tr.get("segments", [])
    mudou = 0
    for f in frases:
        try:
            i, texto = int(f["i"]), str(f["text"]).strip()[:500]
        except (KeyError, TypeError, ValueError):
            err(400, "Pedido inválido.")
        if not 0 <= i < len(segs) or not texto:
            continue
        sg = segs[i]
        velhas = sg.get("words", [])
        novas = texto.split()
        if [_exibir(w) for w in velhas] == novas:
            continue
        if len(novas) == len(velhas):
            for w, n in zip(velhas, novas):
                _aplicar_caixa(w, n)
        else:
            a, b_ = float(sg["start"]), float(sg["end"])
            tot = sum(len(n) + 1 for n in novas) or 1
            t, out = a, []
            for n in novas:
                d = (b_ - a) * (len(n) + 1) / tot
                nova = {"w": "", "s": round(t, 3), "e": round(t + d, 3), "p": 1.0}
                _aplicar_caixa(nova, n)
                out.append(nova)
                t += d
            sg["words"] = out
        sg["text"] = " ".join(w["w"] for w in sg["words"])
        mudou += 1
    if mudou:
        store.write_json(arq, tr)
        precisa = arq.with_name(arq.stem + "_precisa.json")   # tempos do WhisperX ficaram velhos: refaz no próximo render
        if precisa.exists():
            precisa.replace(precisa.with_name(precisa.stem + "_antes.json"))
    return {"ok": True, "mudou": mudou}


@app.post("/api/jobs/{jid}/regerar")
def regerar(jid: str):
    """Gera de novo a mesma edição (mesmas opções), já com a legenda ajustada."""
    j = worker.regerar_job(jid) or err(404, "Edição não encontrada.")
    return job_public(j)


@app.post("/api/jobs/{jid}/retry")
def retry(jid: str):
    j = worker.retry_job(jid) or err(404, "Edição não encontrada.")
    return job_public(j)


@app.delete("/api/jobs/{jid}")
def delete_job(jid: str):
    return {"ok": worker.delete_job(jid)}


# ---------------------------------------------------------------- Lixeira dos projetos (tela Início)
# "Mandar para a lixeira" só MOVE a pasta da edição para data/lixeira (dá para restaurar).
# Apagar de vez só quando o dono clica em "Apagar de vez" na própria Lixeira.
LIXEIRA = DATA / "lixeira"


def _ids_ok(body) -> list[str]:
    ids = body.get("ids") if isinstance(body, dict) else None
    if not isinstance(ids, list) or not ids or len(ids) > 500 or not all(isinstance(x, str) and _id_ok(x) for x in ids):
        err(400, "Pedido inválido.")
    return ids


@app.post("/api/lixeira")
async def mandar_lixeira(request: Request):
    ids = _ids_ok(await request.json())
    ativos = {j["id"] for j in worker.all_jobs() if j["status"] in ("queued", "processing")}
    if ativos & set(ids):
        err(400, "Esse projeto está sendo editado agora. Espere terminar ou cancele antes.")
    LIXEIRA.mkdir(parents=True, exist_ok=True)
    n = 0
    for jid in ids:
        d = JOBS / jid
        if d.is_dir():
            j = store.read_json(d / "job.json") or {}
            j["na_lixeira"] = time.time()
            store.write_json(d / "job.json", j)
            shutil.move(str(d), str(LIXEIRA / jid))
            n += 1
    return {"ok": True, "movidos": n}


@app.get("/api/lixeira")
def listar_lixeira():
    out = []
    if LIXEIRA.is_dir():
        for d in LIXEIRA.iterdir():
            j = store.read_json(d / "job.json") if d.is_dir() else None
            if j:
                out.append(job_public(j) | {"na_lixeira": j.get("na_lixeira")})
    return sorted(out, key=lambda j: -(j.get("na_lixeira") or 0))


@app.get("/api/lixeira/{jid}/thumb")
def lixeira_thumb(jid: str):
    if not _id_ok(jid):
        err(400, "Pedido inválido.")
    p = LIXEIRA / jid / "thumb.jpg"
    return FileResponse(p) if p.exists() else err(404, "Sem miniatura.")


@app.post("/api/lixeira/restaurar")
async def restaurar_lixeira(request: Request):
    ids = _ids_ok(await request.json())
    n = 0
    for jid in ids:
        d = LIXEIRA / jid
        if d.is_dir() and not (JOBS / jid).exists():
            shutil.move(str(d), str(JOBS / jid))
            j = store.read_json(JOBS / jid / "job.json") or {}
            j.pop("na_lixeira", None)
            store.write_json(JOBS / jid / "job.json", j)
            n += 1
    return {"ok": True, "restaurados": n}


@app.post("/api/lixeira/apagar")
async def apagar_lixeira(request: Request):
    """Apaga DE VEZ só os itens que já estão na Lixeira e que o dono escolheu."""
    ids = _ids_ok(await request.json())
    n = 0
    for jid in ids:
        d = LIXEIRA / jid
        if d.is_dir():
            shutil.rmtree(d, ignore_errors=True)
            n += 1
    return {"ok": True, "apagados": n}


@app.get("/api/jobs/{jid}/video")
def job_video(jid: str, download: int = 0):
    j = worker.load_job(jid) or err(404, "Edição não encontrada.")
    return download_response(JOBS / jid / "video.mp4", f"{engine.safe_name(j['name'])}.mp4", bool(download))


@app.get("/api/jobs/{jid}/srt")
def job_srt(jid: str):
    j = worker.load_job(jid) or err(404, "Edição não encontrada.")
    return download_response(JOBS / jid / "legenda.srt", f"{engine.safe_name(j['name'])}.srt", True)


@app.get("/api/jobs/{jid}/thumb")
def job_thumb(jid: str):
    j = worker.load_job(jid) or err(404, "Edição não encontrada.")
    p = JOBS / jid / "thumb.jpg"
    if not p.exists():
        p = UPLOADS / j["upload_id"] / "thumb.jpg"
    # sem cache: enquanto processa devolve a miniatura do original, depois a do vídeo editado
    return FileResponse(p, headers={"Cache-Control": "no-cache"}) if p.exists() else err(404, "Sem miniatura.")


@app.get("/api/jobs/{jid}/suggest")
def job_suggest(jid: str):
    j = worker.load_job(jid) or err(404, "Edição não encontrada.")
    cfg = settings.get_settings()
    tr = store.read_json(CACHE / j["upload_id"] / f"transcript_{cfg['whisper_model']}_{cfg['language']}.json")
    if not tr:
        found = sorted((CACHE / j["upload_id"]).glob("transcript_*.json"))
        tr = store.read_json(found[0]) if found else None
    if tr:
        from . import correcoes
        tr = correcoes.corrigir(tr)
    if tr and j.get("range"):
        s, e = j["range"]
        tr = {"segments": [x for x in tr["segments"] if s <= x["start"] < e]}
    return shorts.suggest_texts(tr or {})


@app.post("/api/jobs/{jid}/export")
async def job_export(jid: str, request: Request):
    j = worker.load_job(jid) or err(404, "Edição não encontrada.")
    body = await request.json()
    labels = {"16:9": "YouTube 16x9", "9:16": "Vertical 9x16", "1:1": "Feed 1x1"}
    fmts = [f for f in body.get("formats", []) if f in labels]
    if not fmts:
        err(400, "Escolha pelo menos um formato.")
    batch = store.new_id()
    created = []
    for f in fmts:
        opts = {**j["options"], "aspect": f}
        created.append(job_public(worker.create_job(kind="edit", upload_id=j["upload_id"],
                                                    name=f"{j['name']} - {labels[f]}", options=opts,
                                                    rng=j.get("range"), parent_id=jid, batch_id=batch,
                                                    preset_name=j.get("preset_name"))))
    return {"batch_id": batch, "jobs": created}


# ---------------------------------------------------------------- frases em lote

def _phrase_input(body: dict):
    up = uploads.get(body.get("upload_id", "")) or err(404, "Vídeo não encontrado.")
    return up, _phrase_style(body)


def _phrase_style(item: dict, root: dict | None = None) -> str:
    try:
        return phrases.parse_style(item, root)
    except ValueError as e:
        err(400, str(e))


def _phrase_look(item: dict, root: dict | None = None) -> dict:
    try:
        return phrases.parse_look(item, root)
    except ValueError as e:
        err(400, str(e))


@app.post("/api/phrases")
async def create_phrases(request: Request):
    body = await request.json()
    up = uploads.get(body.get("upload_id", "")) or err(404, "Vídeo não encontrado.")
    raw = body.get("items")
    if not isinstance(raw, list) or any(not isinstance(it, dict) for it in raw):
        err(400, "Lista de frases inválida.")
    if len(raw) > 200:
        err(400, "No máximo 200 frases por lote.")
    items = [(str(it.get("text") or "").strip(), it.get("music_id") or None) for it in raw]
    if not items or any(not t for t, _ in items):
        err(400, "Escreva pelo menos uma frase (sem linhas vazias).")
    if any(len(t) > 300 for t, _ in items):
        err(400, "Frase longa demais (máximo 300 letras).")
    if any(m and not music_lib.get(m) for _, m in items):
        err(400, "Uma das trilhas escolhidas não está na biblioteca.")
    styles = [_phrase_style(it, body) for it in raw]
    looks = [_phrase_look(it, body) for it in raw]
    batch, stem, created = store.new_id(), Path(up["name"]).stem, []
    for n, ((text, music_id), style, look) in enumerate(zip(items, styles, looks), 1):
        j = worker.create_job(kind="phrase", upload_id=up["id"], name=f"{stem} - frase {n}", batch_id=batch,
                              extra={"text": text, "style": style, "music_id": music_id, "ordem": n, **look})
        created.append(job_public(j))
    return {"batch_id": batch, "jobs": created}


@app.post("/api/phrases/preview")
async def phrase_preview(request: Request):
    """Um quadro do vídeo com a frase aplicada (mesma camada do render final)."""
    from fastapi.responses import Response
    body = await request.json()
    up, style = _phrase_input(body)
    text = str(body.get("text") or "").strip()[:300] or err(400, "Escreva a frase.")
    out_w, out_h = phrases.target_size(up["width"], up["height"])
    layer, x, y = phrases.render_layer(text, style, out_w, out_h, _phrase_look(body, body))
    fd, tmp = tempfile.mkstemp(suffix=".png", dir=str(CACHE))
    os.close(fd)
    try:
        layer.save(tmp)
        t = min(1.0, max(up["duration"] - 0.1, 0))
        fc = (f"[0:v]scale={out_w}:{out_h}:flags=lanczos,setsar=1[b];[b][1:v]overlay={x}:{y},scale=720:-2")
        r = subprocess.run([FFMPEG, "-v", "error", "-nostdin", "-ss", f"{t:.2f}", "-i", str(uploads.file_path(up)),
                            "-i", tmp, "-filter_complex", fc, "-frames:v", "1", "-q:v", "3", "-f", "image2pipe",
                            "-vcodec", "mjpeg", "pipe:1"], capture_output=True, creationflags=media.CREATE_NO_WINDOW)
    finally:
        Path(tmp).unlink(missing_ok=True)
    if r.returncode != 0 or not r.stdout:
        err(500, "Não foi possível gerar a prévia.")
    return Response(r.stdout, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@app.post("/api/phrases/layer")
async def phrase_layer(request: Request):
    """PNG transparente só do bloco de texto, em escala de prévia (540 px de largura do vídeo), para arrastar no front.
    X-Default-X/Y: centro padrão do estilo; X-Min/Max-X/Y: limites do centro (fração) para o texto não sair do quadro."""
    import io
    from fastapi.responses import Response
    body = await request.json()
    up, style = _phrase_input(body)
    text = str(body.get("text") or "").strip()[:300] or err(400, "Escreva a frase.")
    look = _phrase_look({k: body.get(k) for k in ("size", "contorno", "sombra", "cor")})
    out_w, out_h = phrases.target_size(up["width"], up["height"])
    img, d = await run_in_threadpool(phrases.preview_layer, text, style, out_w, out_h, look)
    buf = io.BytesIO()
    img.save(buf, "PNG")
    h = {"Cache-Control": "no-store", "X-Layer-W": str(d["W"]), "X-Layer-H": str(d["H"]),
         "X-Default-X": f"{d['DX']:.5f}", "X-Default-Y": f"{d['DY']:.5f}",
         "X-Min-X": f"{d['MINX']:.5f}", "X-Max-X": f"{d['MAXX']:.5f}",
         "X-Min-Y": f"{d['MINY']:.5f}", "X-Max-Y": f"{d['MAXY']:.5f}"}
    return Response(buf.getvalue(), media_type="image/png", headers=h)


# ---------------------------------------------------------------- predefinições

@app.get("/api/presets")
def get_presets():
    return settings.get_presets()


@app.post("/api/presets")
async def add_preset(request: Request):
    body = await request.json()
    name = str(body.get("name", "")).strip()
    if not name:
        err(400, "Dê um nome para a predefinição.")
    p = {"id": store.new_id(), "name": name[:60], "icon": body.get("icon") or "tune",
         "options": settings.normalize_options(body.get("options"))}
    settings.save_presets(settings.get_presets() + [p])
    return p


@app.put("/api/presets/{pid}")
async def edit_preset(pid: str, request: Request):
    body = await request.json()
    presets = settings.get_presets()
    p = next((x for x in presets if x["id"] == pid), None) or err(404, "Predefinição não encontrada.")
    if "name" in body and str(body["name"]).strip():
        p["name"] = str(body["name"]).strip()[:60]
    if "icon" in body:
        p["icon"] = body["icon"] or "tune"
    if "options" in body:
        p["options"] = settings.normalize_options(body["options"])
    settings.save_presets(presets)
    return p


@app.delete("/api/presets/{pid}")
def del_preset(pid: str):
    settings.save_presets([p for p in settings.get_presets() if p["id"] != pid])
    return {"ok": True}


# ---------------------------------------------------------------- estilo de legenda

@app.get("/api/caption-style")
def caption_style():
    from .captions import SAFE_FONTS
    from . import fontes
    return {"style": settings.get_caption_style(), "base_styles": settings.base_styles(),
            "fonts": sorted(set(SAFE_FONTS) | set(fontes.listar()), key=str.lower)}


@app.put("/api/caption-style")
async def put_caption_style(request: Request):
    return settings.save_caption_style(await request.json())


# ---------------------------------------------------------------- músicas

@app.get("/api/music")
def list_music():
    return {"items": music_lib.all_music(), "moods": music_lib.MOODS,
            "volume": settings.get_settings()["music_volume"]}


@app.put("/api/music")
async def upload_music(request: Request, name: str, mood: str = "outra", title: str = "", pasta: str = ""):
    if Path(name).suffix.lower() not in AUDIO_EXT:
        err(400, "Formato não aceito. Envie MP3, WAV, M4A, AAC, OGG ou FLAC.")
    mid = store.new_id()
    from .config import MUSIC
    dst = MUSIC / f"{mid}{Path(name).suffix.lower()}"
    await save_body(request, dst, max_bytes=300 * 1024 ** 2)
    try:
        return music_lib.register(mid, dst, title or Path(name).stem, mood, pasta)
    except media.MediaError as e:
        err(400, str(e))


@app.post("/api/music/import-folder")
async def import_music_folder(request: Request):
    body = await request.json()
    raw = str(body.get("path") or "").strip().strip('"')
    root = Path(raw) if raw else None  # Path("") viraria "." (a pasta do próprio app)
    try:
        ok = bool(root) and root.is_absolute() and root.is_dir()
    except OSError:
        ok = False
    if not ok:
        err(400, "Pasta não encontrada. Cole o caminho completo, ex: D:/Musicas/Trilhas.")
    imported = await run_in_threadpool(music_lib.import_folder, root)  # não trava o servidor durante a cópia
    return {"imported": len(imported), "items": imported}


@app.patch("/api/music/{mid}")
async def edit_music(mid: str, request: Request):
    return music_lib.update(mid, await request.json()) or err(404, "Música não encontrada.")


@app.delete("/api/music/{mid}")
def del_music(mid: str):
    return {"ok": music_lib.delete(mid)}


@app.get("/api/music/{mid}/audio")
def music_audio(mid: str):
    item = music_lib.get(mid) or err(404, "Música não encontrada.")
    return FileResponse(music_lib.path(item))


# ---------------------------------------------------------------- marca

@app.get("/api/brand")
def get_brand():
    return settings.get_brand()


@app.put("/api/brand")
async def put_brand(request: Request):
    return settings.save_brand(await request.json())


@app.put("/api/brand/{kind}")
async def upload_brand(kind: str, request: Request, name: str):
    if kind == "logo":
        e = Path(name).suffix.lower()
        if e not in IMAGE_EXT:
            err(400, "Envie a logo em PNG, JPG ou WEBP (PNG com fundo transparente fica melhor).")
        for old in BRAND.glob("logo.*"):
            old.unlink(missing_ok=True)
        await save_body(request, BRAND / f"logo{e}", max_bytes=30 * 1024 ** 2)
    elif kind in ("intro", "outro"):
        if Path(name).suffix.lower() not in VIDEO_EXT:
            err(400, "Envie a abertura/encerramento em MP4, MOV ou outro formato de vídeo.")
        tmp = BRAND / f"{kind}.upload{Path(name).suffix.lower()}"
        await save_body(request, tmp, max_bytes=1024 ** 3)
        try:
            info = media.probe(tmp)
            if not info.get("has_video"):
                raise media.MediaError("Esse arquivo não tem imagem de vídeo.")
            if info["duration"] > 30:
                raise media.MediaError("Use um vídeo de até 30 segundos.")
        except media.MediaError as ex:
            tmp.unlink(missing_ok=True)
            err(400, str(ex))
        # guarda sempre como .mp4 já convertido para não depender do formato original
        out = BRAND / f"{kind}.mp4"
        media.run_ffmpeg(["-i", tmp, "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
                          "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out], duration=info["duration"])
        tmp.unlink(missing_ok=True)
    else:
        err(404, "Tipo inválido.")
    return settings.get_brand()


@app.delete("/api/brand/{kind}")
def del_brand(kind: str):
    if kind == "logo":
        for p in BRAND.glob("logo.*"):
            p.unlink(missing_ok=True)
    elif kind in ("intro", "outro"):
        (BRAND / f"{kind}.mp4").unlink(missing_ok=True)
    return settings.get_brand()


@app.get("/api/brand/file/{kind}")
def brand_file(kind: str):
    p = settings.brand_logo_path() if kind == "logo" else BRAND / f"{kind}.mp4"
    if not p or not p.exists():
        err(404, "Arquivo não enviado.")
    return FileResponse(p, headers={"Cache-Control": "no-store"})


# ---------------------------------------------------------------- configurações

@app.get("/api/settings")
def get_settings():
    cfg = settings.get_settings()
    cfg.pop("password_hash", None)
    return cfg


@app.put("/api/settings")
async def put_settings(request: Request):
    body = await request.json()
    if "resolution" in body and str(body["resolution"]) not in ("720", "1080", "2160"):
        err(400, "Resolução inválida.")
    if "quality" in body and body["quality"] not in ("alta", "media", "leve"):
        err(400, "Qualidade inválida.")
    if "language" in body and body["language"] not in ("pt", "en", "es", "auto"):
        err(400, "Idioma inválido.")
    if "whisper_model" in body and body["whisper_model"] not in ("tiny", "base", "small"):
        err(400, "Modelo inválido.")
    if body.get("output_dir"):
        p = Path(str(body["output_dir"]))
        try:
            p.mkdir(parents=True, exist_ok=True)
        except OSError:
            err(400, "Não foi possível usar essa pasta. Confira o caminho.")
    if "music_volume" in body:
        body["music_volume"] = min(max(float(body["music_volume"]), 0.0), 1.0)
    if "email" in body:
        body["email"] = str(body["email"]).strip().lower()
        if "@" not in body["email"]:
            err(400, "Digite um e-mail válido.")
    if "resolution" in body:
        body["resolution"] = str(body["resolution"])
    cfg = settings.save_settings(body)
    cfg.pop("password_hash", None)
    return cfg


@app.put("/api/settings/avatar")
async def put_avatar(request: Request, name: str):
    e = Path(name).suffix.lower()
    if e not in IMAGE_EXT:
        err(400, "Envie uma imagem PNG, JPG ou WEBP.")
    for old in DATA.glob("avatar.*"):
        old.unlink(missing_ok=True)
    await save_body(request, DATA / f"avatar{e}", max_bytes=15 * 1024 ** 2)
    settings.save_settings({"avatar": True})
    return {"ok": True}


@app.get("/api/settings/avatar")
def get_avatar():
    for p in DATA.glob("avatar.*"):
        return FileResponse(p, headers={"Cache-Control": "no-store"})
    err(404, "Sem foto.")


@app.post("/api/settings/open-folder")
async def open_folder(request: Request):
    """Abre no Explorer a pasta de destino (ou a pasta de um vídeo pronto)."""
    body = await request.json()
    target = None
    if body.get("job_id"):
        target = JOBS / body["job_id"]
    elif body.get("path"):
        target = Path(body["path"])
    if not target or not target.exists():
        err(404, "Pasta não encontrada.")
    os.startfile(str(target))
    return {"ok": True}


# ---------------------------------------------------------------- front-end

app.mount("/static", StaticFiles(directory=str(WEB)), name="static")


@app.get("/")
def index():
    return FileResponse(WEB / "index.html", headers={"Cache-Control": "no-store"})


@app.on_event("startup")
def _startup():
    worker.start()
