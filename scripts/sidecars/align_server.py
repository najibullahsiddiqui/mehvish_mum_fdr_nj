"""Measured word-alignment sidecar using faster-whisper."""
from __future__ import annotations

import os
from pathlib import Path

from flask import Flask, jsonify, request
from faster_whisper import WhisperModel

HOST = "127.0.0.1"
PORT = int(os.environ.get("ALIGN_PORT", "8091"))
MODEL_NAME = os.environ.get("WHISPER_MODEL", "base")
STORAGE = os.environ.get("CREATORPILOT_STORAGE_ROOT", "").strip()
DOWNLOAD_ROOT = os.environ.get("HF_HOME") or (os.path.join(STORAGE, "models", "huggingface") if STORAGE else "models/huggingface")

app = Flask(__name__)
_model: WhisperModel | None = None


def model() -> WhisperModel:
    global _model
    if _model is None:
        _model = WhisperModel(MODEL_NAME, device="cpu", compute_type="int8", download_root=DOWNLOAD_ROOT)
    return _model


@app.get("/health")
def health():
    return jsonify({"ok": True, "model": MODEL_NAME, "timing": "measured"})


@app.post("/align")
def align():
    payload = request.get_json(force=True, silent=True) or {}
    audio_path = Path(str(payload.get("audioPath") or ""))
    text = str(payload.get("text") or "").strip()
    if not audio_path.is_file():
        return jsonify({"error": "audioPath was not found"}), 400
    language = None
    if text and any("\u0900" <= ch <= "\u097f" for ch in text):
        language = "hi"
    segments, info = model().transcribe(
        str(audio_path),
        word_timestamps=True,
        language=language,
        vad_filter=True,
        beam_size=1,
    )
    words = []
    for segment in segments:
        for word in segment.words or []:
            token = (word.word or "").strip()
            if not token:
                continue
            words.append({"word": token, "start": float(word.start), "end": float(word.end)})
    if not words:
        return jsonify({"error": "no word timestamps", "language": info.language}), 422
    return jsonify({"words": words, "timing": "measured", "language": info.language})


if __name__ == "__main__":
    model()
    app.run(host=HOST, port=PORT, threaded=False)
