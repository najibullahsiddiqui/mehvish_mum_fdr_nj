"""Local text-to-image sidecar for CreatorPilot (OpenVINO GenAI, Intel iGPU or CPU).

Serves 127.0.0.1 only. Weights stay on the external CreatorPilot storage volume.
The pipeline loads on first use and unloads after an idle period to give RAM back.
Every response names the model, device, seed, and timing so the app can record provenance.
"""
from __future__ import annotations

import io
import os
import threading
import time
from pathlib import Path

from flask import Flask, Response, jsonify, request
from PIL import Image

STORAGE = Path(os.environ.get("CREATORPILOT_STORAGE_ROOT", "")).expanduser()
DEFAULT_MODEL = STORAGE / "models" / "image" / "lcm-dreamshaper-v7-int8-ov" if STORAGE.parts else Path("models/image/lcm-dreamshaper-v7-int8-ov")
MODEL_DIR = Path(os.environ.get("LOCAL_IMAGE_MODEL_DIR") or DEFAULT_MODEL)
MODEL_ID = os.environ.get("LOCAL_IMAGE_MODEL_ID", "OpenVINO/LCM_Dreamshaper_v7-int8-ov")
MODEL_LICENSE = os.environ.get("LOCAL_IMAGE_MODEL_LICENSE", "MIT")
DEVICE = os.environ.get("LOCAL_IMAGE_DEVICE", "GPU").upper()
CACHE_DIR = os.environ.get("LOCAL_IMAGE_CACHE_DIR") or str((STORAGE / "cache" / "openvino") if STORAGE.parts else Path("cache/openvino"))
IDLE_UNLOAD_SEC = float(os.environ.get("LOCAL_IMAGE_IDLE_SEC", "180"))
HOST = "127.0.0.1"
PORT = int(os.environ.get("LOCAL_IMAGE_PORT", "8092"))
MAX_SIDE = 1024

app = Flask(__name__)
_lock = threading.Lock()
_state: dict = {"pipe": None, "shape": None, "device": None, "last_used": 0.0}


def _load(width: int, height: int):
    """Returns a pipeline compiled for this shape, preferring the configured device and falling back to CPU."""
    import openvino_genai as ov_genai

    if _state["pipe"] is not None and _state["shape"] == (width, height):
        return _state["pipe"], _state["device"]
    _state["pipe"] = None
    os.makedirs(CACHE_DIR, exist_ok=True)
    errors = []
    for device in ([DEVICE, "CPU"] if DEVICE != "CPU" else ["CPU"]):
        try:
            pipe = ov_genai.Text2ImagePipeline(str(MODEL_DIR))
            pipe.reshape(1, height, width, pipe.get_generation_config().guidance_scale)
            pipe.compile(device, CACHE_DIR=CACHE_DIR)
            _state.update(pipe=pipe, shape=(width, height), device=device)
            return pipe, device
        except Exception as error:  # noqa: BLE001 - report every device failure
            errors.append(f"{device}: {error}")
    raise RuntimeError("; ".join(errors))


def _idle_reaper():
    while True:
        time.sleep(15)
        with _lock:
            if _state["pipe"] is not None and time.time() - _state["last_used"] > IDLE_UNLOAD_SEC:
                _state.update(pipe=None, shape=None, device=None)


@app.get("/health")
def health():
    ready = (MODEL_DIR / "model_index.json").exists()
    return jsonify({
        "ok": ready,
        "model": MODEL_ID,
        "license": MODEL_LICENSE,
        "device": DEVICE,
        "loaded": _state["pipe"] is not None,
        "loadedDevice": _state["device"],
    }), (200 if ready else 503)


@app.post("/unload")
def unload():
    with _lock:
        _state.update(pipe=None, shape=None, device=None)
    return jsonify({"ok": True})


@app.post("/generate")
def generate():
    payload = request.get_json(silent=True) or {}
    prompt = str(payload.get("prompt") or "").strip()
    if not prompt:
        return jsonify({"error": "prompt is required"}), 400
    width = int(payload.get("width") or 512)
    height = int(payload.get("height") or 512)
    if width % 8 or height % 8 or not (256 <= width <= MAX_SIDE) or not (256 <= height <= MAX_SIDE):
        return jsonify({"error": "width and height must be multiples of 8 between 256 and 1024"}), 400
    steps = max(1, min(8, int(payload.get("steps") or 4)))
    seed = int(payload.get("seed") if payload.get("seed") is not None else int(time.time()) % 2_147_483_647)

    with _lock:
        started = time.time()
        try:
            pipe, device = _load(width, height)
            tensor = pipe.generate(prompt, width=width, height=height, num_inference_steps=steps, rng_seed=seed, num_images_per_prompt=1)
        except Exception as error:  # noqa: BLE001 - surface the provider error to the caller
            return jsonify({"error": f"image generation failed: {error}"}), 502
        _state["last_used"] = time.time()
        elapsed_ms = int((time.time() - started) * 1000)

    image = Image.fromarray(tensor.data[0])
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return Response(
        buffer.getvalue(),
        mimetype="image/png",
        headers={
            "X-Image-Model": MODEL_ID,
            "X-Image-License": MODEL_LICENSE,
            "X-Image-Device": device,
            "X-Image-Seed": str(seed),
            "X-Image-Steps": str(steps),
            "X-Image-Elapsed-Ms": str(elapsed_ms),
        },
    )


if __name__ == "__main__":
    threading.Thread(target=_idle_reaper, daemon=True).start()
    app.run(host=HOST, port=PORT, threaded=True)
