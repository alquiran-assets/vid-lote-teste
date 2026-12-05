"""Abre o Vid Lote: sobe o servidor local e abre o navegador."""
import socket
import sys
import threading
import time
import webbrowser
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import os  # noqa: E402

# pythonw (atalho da area de trabalho) nao tem console: sem isto o uvicorn quebra ao configurar o log.
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w", encoding="utf-8")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w", encoding="utf-8")

import uvicorn  # noqa: E402

from app.config import HOST, PORT  # noqa: E402

URL = f"http://{HOST}:{PORT}/"


def already_running() -> bool:
    with socket.socket() as s:
        s.settimeout(0.5)
        return s.connect_ex((HOST, PORT)) == 0


if __name__ == "__main__":
    if already_running():
        print("O Vid Lote já está aberto. Abrindo o navegador...")
        webbrowser.open(URL)
        sys.exit(0)
    if "--sem-navegador" not in sys.argv:
        threading.Thread(target=lambda: (time.sleep(1.5), webbrowser.open(URL)), daemon=True).start()
    print(f"Vid Lote rodando em {URL}")
    print("Deixe esta janela aberta enquanto usa o app. Para fechar, feche esta janela.")
    uvicorn.run("app.server:app", host=HOST, port=PORT, log_level="warning")
