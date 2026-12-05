"""Transcrição com Whisper em processo separado (pode ser cancelada matando o processo).

Uso: python transcribe_worker.py <audio.wav> <saida.json> <modelo> <idioma|auto>
Escreve linhas "PROGRESS 0.42" no stdout.
"""
import json
import os
import sys


def main():
    audio, out_path, model_name, lang = sys.argv[1:5]
    import torch
    import tqdm as tqdm_mod
    import whisper

    wt = sys.modules["whisper.transcribe"]  # whisper.transcribe é a função, o módulo fica em sys.modules

    requested = int(sys.argv[5]) if len(sys.argv) > 5 else 0
    torch.set_num_threads(max(1, min(requested or (os.cpu_count() or 4), os.cpu_count() or 4)))

    class Progress(tqdm_mod.tqdm):
        def __init__(self, *a, **kw):
            kw["disable"] = False
            kw["file"] = open(os.devnull, "w")
            super().__init__(*a, **kw)

        def update(self, n=1):
            r = super().update(n)
            if self.total:
                print(f"PROGRESS {min(self.n / self.total, 1.0):.4f}", flush=True)
            return r

    wt.tqdm.tqdm = Progress

    print("PROGRESS 0.0000", flush=True)
    model = whisper.load_model(model_name)
    # sem initial_prompt: nos testes ele fez o modelo devolver transcrição vazia
    result = model.transcribe(
        audio,
        language=None if lang == "auto" else lang,
        word_timestamps=True,
        fp16=False,
        verbose=False,
        condition_on_previous_text=False,
    )
    segments = []
    for s in result.get("segments", []):
        words = [
            {"w": w["word"].strip(), "s": round(float(w["start"]), 3), "e": round(float(w["end"]), 3),
             "p": round(float(w.get("probability", 1.0)), 3)}
            for w in s.get("words", []) if w.get("word", "").strip()
        ]
        if not words:
            continue
        segments.append({"start": words[0]["s"], "end": words[-1]["e"], "text": s["text"].strip(), "words": words})
    data = {"language": result.get("language", lang), "model": model_name, "segments": segments}
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    print("PROGRESS 1.0000", flush=True)


if __name__ == "__main__":
    main()
