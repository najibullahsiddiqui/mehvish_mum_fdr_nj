"""Local Kokoro HTTP sidecar compatible with CreatorPilot LOCAL_TTS_*."""
from __future__ import annotations

import io
import os
from pathlib import Path

import soundfile as sf
from flask import Flask, Response, jsonify, request
from kokoro_onnx import Kokoro

STORAGE = Path(os.environ.get("CREATORPILOT_STORAGE_ROOT", "")).expanduser()
ROOT = Path(os.environ.get("KOKORO_MODEL_DIR") or (STORAGE / "models" / "tts" / "kokoro" if STORAGE.parts else "models/tts/kokoro"))
MODEL = ROOT / "kokoro-v1.0.onnx"
VOICES = ROOT / "voices-v1.0.bin"
HOST = "127.0.0.1"
PORT = int(os.environ.get("KOKORO_PORT", "8880"))

app = Flask(__name__)
_engine: Kokoro | None = None


def engine() -> Kokoro:
    global _engine
    if _engine is None:
        if not MODEL.exists() or not VOICES.exists():
            raise FileNotFoundError(f"Kokoro model files missing in {ROOT}")
        _engine = Kokoro(str(MODEL), str(VOICES))
    return _engine


@app.get("/health")
def health():
    ready = MODEL.exists() and VOICES.exists()
    return jsonify({"ok": ready, "model": "kokoro"}), (200 if ready else 503)


@app.get("/v1/models")
def models():
    try:
        voices = engine().get_voices()
    except Exception as exc:  # noqa: BLE001
        return jsonify({"error": str(exc)}), 503
    return jsonify({"data": [{"id": "kokoro", "voices": voices}]})


@app.post("/v1/audio/speech")
def speech():
    payload = request.get_json(force=True, silent=True) or {}
    text = str(payload.get("input") or "").strip()
    if not text:
        return jsonify({"error": "input is required"}), 400
    voice = str(payload.get("voice") or os.environ.get("LOCAL_TTS_DEFAULT_VOICE") or "af_heart")
    speed = float(payload.get("speed") or 1.0)
    speed = min(1.6, max(0.7, speed))
    lang = "en-us"
    if voice.startswith(("bf_", "bm_")):
        lang = "en-gb"
    elif voice.startswith(("hf_", "hm_")):
        lang = "hi"
    samples, sample_rate = engine().create(text, voice=voice, speed=speed, lang=lang)
    buf = io.BytesIO()
    sf.write(buf, samples, sample_rate, format="WAV")
    return Response(buf.getvalue(), mimetype="audio/wav")


if __name__ == "__main__":
    engine()
    app.run(host=HOST, port=PORT, threaded=False)
