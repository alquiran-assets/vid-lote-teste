"""Fila de processamento: um vídeo por vez, em segundo plano."""
import shutil
import threading
import time
import traceback

from . import engine, settings, store
from .config import BRAND, JOBS
from .media import Canceled, MediaError

_wake = threading.Event()
_current = {"id": None, "cancel": None}
_lock = threading.Lock()


def job_path(job_id: str):
    return JOBS / job_id / "job.json"


def load_job(job_id: str):
    return store.read_json(job_path(job_id))


def save_job(job: dict):
    job["updated"] = store.now()
    store.write_json(job_path(job["id"]), job)


def all_jobs() -> list:
    jobs = []
    for d in JOBS.iterdir():
        j = store.read_json(d / "job.json") if d.is_dir() else None
        if j:
            jobs.append(j)
    jobs.sort(key=lambda j: -j.get("created", 0))
    return jobs


def create_job(*, kind: str, upload_id: str, name: str, options: dict | None = None, rng=None,
               parent_id=None, batch_id=None, preset_name=None, extra: dict | None = None) -> dict:
    opts = settings.normalize_options(options)
    brand = settings.get_brand()
    has_clips = opts["brand"] and (brand["intro"] or brand["outro"])
    steps = engine.plan_steps(kind, opts, has_clips)
    job = {
        "id": store.new_id(), "kind": kind, "upload_id": upload_id, "name": name, "created": store.now(),
        "status": "queued", "progress": 0, "step": None, "eta": None,
        "steps": [{"key": k, "label": label, "weight": w, "status": "waiting", "progress": 0} for k, label, w in steps],
        "options": opts, "range": rng, "parent_id": parent_id, "batch_id": batch_id, "preset_name": preset_name,
        "result": None, "error": None, "started": None, "finished": None, **(extra or {}),
    }
    (JOBS / job["id"]).mkdir(parents=True, exist_ok=True)
    save_job(job)
    _wake.set()
    return job


class Ctx:
    def __init__(self, job: dict, cancel_event: threading.Event):
        self.job = job
        self.cancel_event = cancel_event
        self._last = 0.0

    def _find(self, key):
        return next((s for s in self.job["steps"] if s["key"] == key), None)

    def _overall(self):
        total = sum(s["weight"] for s in self.job["steps"] if s["status"] != "skipped") or 1
        done = sum(s["weight"] * (1 if s["status"] == "done" else s["progress"])
                   for s in self.job["steps"] if s["status"] != "skipped")
        return min(done / total, 0.999)

    def _save(self, force=False):
        now = time.time()
        if not force and now - self._last < 0.4:
            return
        self._last = now
        p = self._overall()
        self.job["progress"] = round(p * 100, 1)
        started = self.job.get("started") or now
        elapsed = now - started
        self.job["eta"] = int(elapsed * (1 - p) / p) if p > 0.04 and elapsed > 3 else None
        save_job(self.job)

    def step(self, key):
        if self.cancel_event.is_set():
            raise Canceled()
        for s in self.job["steps"]:
            if s["status"] == "active":
                s["status"], s["progress"] = "done", 1
        s = self._find(key)
        if s:
            s["status"], s["progress"] = "active", 0
        self.job["step"] = key
        self._save(force=True)

    def progress(self, key, frac):
        s = self._find(key)
        if s:
            s["progress"] = round(max(0.0, min(float(frac), 1.0)), 3)
        self._save()

    def skip(self, key):
        s = self._find(key)
        if s:
            s["status"] = "skipped"
        self._save(force=True)


def _run_one(job: dict):
    cancel = threading.Event()
    # a troca "na fila" -> "processando" acontece sob o mesmo lock do cancelar,
    # senão um cancelamento feito nesse instante se perde
    with _lock:
        job = load_job(job["id"])
        if not job or job.get("status") != "queued":
            return
        _current.update(id=job["id"], cancel=cancel)
        job.update(status="processing", started=time.time(), error=None)
        save_job(job)
    ctx = Ctx(job, cancel)
    job_dir = JOBS / job["id"]
    try:
        if job["kind"] == "analyze":
            result = engine.run_analyze(job, job_dir, ctx)
        elif job["kind"] == "phrase":
            result = engine.run_phrase(job, job_dir, ctx)
        else:
            result = engine.run_edit(job, job_dir, ctx)
        for s in job["steps"]:
            if s["status"] in ("active", "waiting"):
                s["status"], s["progress"] = "done", 1
        job.update(status="done", progress=100, result=result, eta=0)
    except Canceled:
        job.update(status="canceled", error="Edição cancelada.")
    except MediaError as e:
        job.update(status="error", error=str(e))
    except Exception as e:  # erro inesperado: guarda o detalhe no log
        (job_dir / "log.txt").open("a", encoding="utf-8").write(traceback.format_exc())
        job.update(status="error", error=f"Erro inesperado: {e}")
    finally:
        job["finished"] = time.time()
        for s in job["steps"]:
            if s["status"] == "active" and job["status"] != "done":
                s["status"] = "error" if job["status"] == "error" else "canceled"
        save_job(job)
        with _lock:
            _current.update(id=None, cancel=None)


def _loop():
    while True:
        queued = [j for j in all_jobs() if j.get("status") == "queued"]
        if not queued:
            _wake.wait(timeout=5)
            _wake.clear()
            continue
        job = min(queued, key=lambda j: j.get("created", 0))
        _run_one(job)


def cancel_job(job_id: str) -> dict | None:
    with _lock:
        job = load_job(job_id)
        if not job:
            return None
        if _current["id"] == job_id and _current["cancel"]:
            _current["cancel"].set()
            return job
        if job["status"] == "queued":
            job.update(status="canceled", error="Edição cancelada.", finished=time.time())
            save_job(job)
    return job


def retry_job(job_id: str) -> dict | None:
    job = load_job(job_id)
    if not job or job["status"] not in ("error", "canceled"):
        return job
    for s in job["steps"]:
        s.update(status="waiting", progress=0)
    job.update(status="queued", progress=0, error=None, result=None, step=None, eta=None, started=None,
               finished=None, created=store.now())
    save_job(job)
    _wake.set()
    return job


def regerar_job(job_id: str) -> dict | None:
    """Põe na fila de novo uma edição já pronta (o vídeo novo substitui o anterior)."""
    job = load_job(job_id)
    if not job or job["status"] in ("queued", "processing"):
        return job
    for s in job["steps"]:
        s.update(status="waiting", progress=0)
    job.update(status="queued", progress=0, error=None, result=None, step=None, eta=None, started=None,
               finished=None, created=store.now())
    save_job(job)
    _wake.set()
    return job


def delete_job(job_id: str) -> bool:
    with _lock:
        if _current["id"] == job_id and _current["cancel"]:
            _current["cancel"].set()
    d = JOBS / job_id
    if not d.exists():
        return False
    for _ in range(20):
        try:
            shutil.rmtree(d)
            return True
        except OSError:
            time.sleep(0.25)
    return False


def start():
    # jobs interrompidos (app fechado no meio) voltam para a fila
    for j in all_jobs():
        if j.get("status") == "processing":
            for s in j["steps"]:
                s.update(status="waiting", progress=0)
            j.update(status="queued", progress=0, step=None)
            save_job(j)
    BRAND.mkdir(parents=True, exist_ok=True)
    threading.Thread(target=_loop, daemon=True, name="fila-de-video").start()
