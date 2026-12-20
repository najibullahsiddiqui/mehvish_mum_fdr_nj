"""Local image sidecar for CreatorPilot (OpenVINO GenAI, Intel iGPU or CPU).

Serves 127.0.0.1 only. Weights stay on the external CreatorPilot storage volume.
One Image2ImagePipeline is loaded; the text-to-image pipeline is derived from it, so both modes
share one set of weights in RAM. The model unloads after an idle period.

Endpoints
  GET  /health
  POST /unload
  POST /generate   text-to-image                       -> PNG
  POST /img2img    init image file + prompt + strength  -> PNG
  POST /composite  background + character cutouts      -> PNG (no model needed)

File inputs must resolve inside CREATORPILOT_STORAGE_ROOT. Every model response names the model,
device, seed, and timing so the app can record provenance.
"""
from __future__ import annotations

import io
import os
import threading
import time
from pathlib import Path

import numpy as np
from flask import Flask, Response, jsonify, request
from PIL import Image, ImageFilter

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
_state: dict = {"i2i": None, "t2i": None, "shape": None, "device": None, "last_used": 0.0}


def _clear():
    _state.update(i2i=None, t2i=None, shape=None, device=None)


def _load(width: int, height: int):
    """Returns (text2image, image2image, device) compiled for this shape, sharing one set of weights."""
    import openvino_genai as ov_genai

    if _state["i2i"] is not None and _state["shape"] == (width, height):
        return _state["t2i"], _state["i2i"], _state["device"]
    _clear()
    os.makedirs(CACHE_DIR, exist_ok=True)
    errors = []
    for device in ([DEVICE, "CPU"] if DEVICE != "CPU" else ["CPU"]):
        try:
            i2i = ov_genai.Image2ImagePipeline(str(MODEL_DIR))
            i2i.reshape(1, height, width, i2i.get_generation_config().guidance_scale)
            i2i.compile(device, CACHE_DIR=CACHE_DIR)
            t2i = ov_genai.Text2ImagePipeline(i2i)
            _state.update(i2i=i2i, t2i=t2i, shape=(width, height), device=device)
            return t2i, i2i, device
        except Exception as error:  # noqa: BLE001 - report every device failure
            errors.append(f"{device}: {error}")
    raise RuntimeError("; ".join(errors))


def _idle_reaper():
    while True:
        time.sleep(15)
        with _lock:
            if _state["i2i"] is not None and time.time() - _state["last_used"] > IDLE_UNLOAD_SEC:
                _clear()


def _safe_path(value: object) -> Path:
    """Resolves a caller path and refuses anything outside the storage root."""
    if not value or not STORAGE.parts:
        raise ValueError("a storage path is required")
    resolved = Path(str(value)).expanduser().resolve()
    root = STORAGE.resolve()
    if root != resolved and root not in resolved.parents:
        raise ValueError("path is outside CREATORPILOT_STORAGE_ROOT")
    if not resolved.is_file():
        raise ValueError("file not found")
    return resolved


def _size(payload: dict):
    width = int(payload.get("width") or 512)
    height = int(payload.get("height") or 512)
    if width % 8 or height % 8 or not (256 <= width <= MAX_SIDE) or not (256 <= height <= MAX_SIDE):
        raise ValueError("width and height must be multiples of 8 between 256 and 1024")
    return width, height


def _seed(payload: dict) -> int:
    return int(payload.get("seed") if payload.get("seed") is not None else int(time.time()) % 2_147_483_647)


def _png(image: Image.Image, headers: dict) -> Response:
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return Response(buffer.getvalue(), mimetype="image/png", headers=headers)


def _model_headers(device: str, seed: int, steps: int, elapsed_ms: int, mode: str) -> dict:
    return {
        "X-Image-Model": MODEL_ID,
        "X-Image-License": MODEL_LICENSE,
        "X-Image-Device": device,
        "X-Image-Seed": str(seed),
        "X-Image-Steps": str(steps),
        "X-Image-Elapsed-Ms": str(elapsed_ms),
        "X-Image-Mode": mode,
    }


def cutout(image: Image.Image, tolerance: float = 42.0) -> Image.Image:
    """Removes a plain background by growing a region from the border over pixels near the border colour."""
    rgb = np.asarray(image.convert("RGB")).astype(np.float32)
    h, w, _ = rgb.shape
    band = max(2, int(min(h, w) * 0.03))
    border = np.concatenate([rgb[:band].reshape(-1, 3), rgb[-band:].reshape(-1, 3), rgb[:, :band].reshape(-1, 3), rgb[:, -band:].reshape(-1, 3)])
    background = np.median(border, axis=0)
    near = (np.linalg.norm(rgb - background, axis=2) < tolerance).astype(np.uint8) * 255
    near_img = Image.fromarray(near, "L")
    seed = np.zeros((h, w), np.uint8)
    seed[:band], seed[-band:], seed[:, :band], seed[:, -band:] = 255, 255, 255, 255
    region = Image.fromarray(np.minimum(seed, near), "L")
    for _ in range(600):
        grown = Image.fromarray(np.minimum(np.asarray(region.filter(ImageFilter.MaxFilter(5))), np.asarray(near_img)), "L")
        if np.array_equal(np.asarray(grown), np.asarray(region)):
            break
        region = grown
    alpha = Image.fromarray(255 - np.asarray(region), "L").filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
    rgba = image.convert("RGBA")
    rgba.putalpha(alpha)
    box = alpha.point(lambda v: 255 if v > 24 else 0).getbbox()
    return rgba.crop(box) if box else rgba


@app.get("/health")
def health():
    ready = (MODEL_DIR / "model_index.json").exists() and (MODEL_DIR / "vae_encoder").exists()
    return jsonify({
        "ok": ready,
        "model": MODEL_ID,
        "license": MODEL_LICENSE,
        "device": DEVICE,
        "modes": ["text2image", "image2image", "composite"],
        "loaded": _state["i2i"] is not None,
        "loadedDevice": _state["device"],
    }), (200 if ready else 503)


@app.post("/unload")
def unload():
    with _lock:
        _clear()
    return jsonify({"ok": True})


@app.post("/generate")
def generate():
    payload = request.get_json(silent=True) or {}
    prompt = str(payload.get("prompt") or "").strip()
    if not prompt:
        return jsonify({"error": "prompt is required"}), 400
    try:
        width, height = _size(payload)
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    steps = max(1, min(8, int(payload.get("steps") or 4)))
    seed = _seed(payload)
    with _lock:
        started = time.time()
        try:
            t2i, _, device = _load(width, height)
            tensor = t2i.generate(prompt, width=width, height=height, num_inference_steps=steps, rng_seed=seed, num_images_per_prompt=1)
        except Exception as error:  # noqa: BLE001 - surface the provider error to the caller
            return jsonify({"error": f"image generation failed: {error}"}), 502
        _state["last_used"] = time.time()
        elapsed_ms = int((time.time() - started) * 1000)
    return _png(Image.fromarray(tensor.data[0]), _model_headers(device, seed, steps, elapsed_ms, "text2image"))


@app.post("/img2img")
def img2img():
    """Keeps the init image's layout and identity, re-rendering it toward the prompt by `strength`."""
    import openvino as ov

    payload = request.get_json(silent=True) or {}
    prompt = str(payload.get("prompt") or "").strip()
    if not prompt:
        return jsonify({"error": "prompt is required"}), 400
    try:
        width, height = _size(payload)
        init_path = _safe_path(payload.get("init_image_path"))
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    strength = min(0.95, max(0.15, float(payload.get("strength") or 0.5)))
    steps = max(2, min(12, int(payload.get("steps") or 6)))
    seed = _seed(payload)
    init = Image.open(init_path).convert("RGB").resize((width, height), Image.LANCZOS)
    tensor_in = ov.Tensor(np.asarray(init, dtype=np.uint8)[None])
    with _lock:
        started = time.time()
        try:
            _, i2i, device = _load(width, height)
            tensor = i2i.generate(prompt, tensor_in, strength=strength, num_inference_steps=steps, rng_seed=seed, num_images_per_prompt=1)
        except Exception as error:  # noqa: BLE001
            return jsonify({"error": f"image-to-image failed: {error}"}), 502
        _state["last_used"] = time.time()
        elapsed_ms = int((time.time() - started) * 1000)
    headers = _model_headers(device, seed, steps, elapsed_ms, "image2image")
    headers["X-Image-Strength"] = f"{strength:.2f}"
    return _png(Image.fromarray(tensor.data[0]), headers)


@app.post("/composite")
def composite():
    """Places character cutouts from reference sheets onto a background. Pure image work, no model."""
    payload = request.get_json(silent=True) or {}
    try:
        width, height = _size(payload)
        background = Image.open(_safe_path(payload.get("background_path"))).convert("RGB").resize((width, height), Image.LANCZOS)
        layers = payload.get("layers") or []
        if not isinstance(layers, list) or not 1 <= len(layers) <= 4:
            raise ValueError("between 1 and 4 layers are required")
        canvas = background.convert("RGBA")
        placed = []
        for layer in layers:
            sprite = cutout(Image.open(_safe_path(layer.get("image_path"))), float(layer.get("tolerance") or 42))
            target_h = int(height * min(0.95, max(0.2, float(layer.get("height_frac") or 0.6))))
            scale = target_h / max(1, sprite.height)
            sprite = sprite.resize((max(1, int(sprite.width * scale)), target_h), Image.LANCZOS)
            if layer.get("flip"):
                sprite = sprite.transpose(Image.FLIP_LEFT_RIGHT)
            cx = int(width * min(0.95, max(0.05, float(layer.get("center_x") or 0.5))))
            bottom = int(height * min(1.0, max(0.3, float(layer.get("bottom_y") or 0.95))))
            x, y = cx - sprite.width // 2, bottom - sprite.height
            canvas.alpha_composite(sprite, (max(-sprite.width // 2, x), max(0, y)))
            placed.append({"x": x, "y": y, "w": sprite.width, "h": sprite.height})
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    return _png(canvas.convert("RGB"), {"X-Image-Mode": "composite", "X-Composite-Layers": str(len(placed))})


if __name__ == "__main__":
    threading.Thread(target=_idle_reaper, daemon=True).start()
    app.run(host=HOST, port=PORT, threaded=True)
