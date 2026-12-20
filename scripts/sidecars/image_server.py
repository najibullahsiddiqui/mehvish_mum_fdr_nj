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
  POST /analyze    image checks for the creative gate  -> JSON (CLIP ViT-B/32 + pixel statistics, CPU)
  POST /layers     foreground cutout + filled plate     -> two PNGs for parallax (U2-Net, CPU)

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

import image_analysis

STORAGE = Path(os.environ.get("CREATORPILOT_STORAGE_ROOT", "")).expanduser()
# Optional second root for writes (staging while the storage volume is under repair). Inputs may come from either.
WRITE_ROOT = Path(os.environ.get("CREATORPILOT_WRITE_ROOT", "")).expanduser()
DEFAULT_MODEL = STORAGE / "models" / "image" / "lcm-dreamshaper-v7-int8-ov" if STORAGE.parts else Path("models/image/lcm-dreamshaper-v7-int8-ov")
MODEL_DIR = Path(os.environ.get("LOCAL_IMAGE_MODEL_DIR") or DEFAULT_MODEL)
MODEL_ID = os.environ.get("LOCAL_IMAGE_MODEL_ID", "OpenVINO/LCM_Dreamshaper_v7-int8-ov")
MODEL_LICENSE = os.environ.get("LOCAL_IMAGE_MODEL_LICENSE", "MIT")
DEVICE = os.environ.get("LOCAL_IMAGE_DEVICE", "GPU").upper()
CACHE_DIR = os.environ.get("LOCAL_IMAGE_CACHE_DIR") or str(((WRITE_ROOT if WRITE_ROOT.parts else STORAGE) / "cache" / "openvino") if (WRITE_ROOT.parts or STORAGE.parts) else Path("cache/openvino"))
SEGMENT_MODEL = os.environ.get("LOCAL_SEGMENT_MODEL") or next(
    (str(root / "models" / "segmentation" / "u2net" / "u2net.onnx") for root in (STORAGE, WRITE_ROOT) if root.parts and (root / "models" / "segmentation" / "u2net" / "u2net.onnx").exists()),
    "models/segmentation/u2net/u2net.onnx",
)
IDLE_UNLOAD_SEC = float(os.environ.get("LOCAL_IMAGE_IDLE_SEC", "180"))
HOST = "127.0.0.1"
PORT = int(os.environ.get("LOCAL_IMAGE_PORT", "8092"))
MAX_SIDE = 1024

app = Flask(__name__)
_lock = threading.Lock()
_state: dict = {"i2i": None, "t2i": None, "shape": None, "device": None, "last_used": 0.0}


def _clear():
    _state.update(i2i=None, t2i=None, shape=None, device=None)
    _segment["session"] = None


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
    roots = [STORAGE.resolve()] + ([WRITE_ROOT.resolve()] if WRITE_ROOT.parts else [])
    if not any(root == resolved or root in resolved.parents for root in roots):
        raise ValueError("path is outside CREATORPILOT_STORAGE_ROOT and CREATORPILOT_WRITE_ROOT")
    if not resolved.is_file():
        raise ValueError("file not found")
    return resolved


def _safe_output(value: object) -> Path:
    """A new file path inside the write root (or the storage root when no write root is set)."""
    if not value:
        raise ValueError("an output path is required")
    resolved = Path(str(value)).expanduser().resolve()
    root = (WRITE_ROOT if WRITE_ROOT.parts else STORAGE).resolve()
    if not root.parts or not (root in resolved.parents):
        raise ValueError("output path is outside the write root")
    if resolved.suffix.lower() != ".png":
        raise ValueError("output must be a .png file")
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


def background_mask(rgb: np.ndarray, tolerance: float = 42.0, step: float = 10.0, loose: float = 110.0) -> np.ndarray:
    """True where a pixel belongs to the background, grown from the border.

    A pixel joins when it touches the background and is either near the median border colour or
    differs only a little from its background neighbour. The neighbour rule follows gradients and
    vignettes that a single colour key misses; the loose limit stops it from leaking into the subject.
    """
    h, w, _ = rgb.shape
    band = max(2, int(min(h, w) * 0.03))
    border = np.concatenate([rgb[:band].reshape(-1, 3), rgb[-band:].reshape(-1, 3), rgb[:, :band].reshape(-1, 3), rgb[:, -band:].reshape(-1, 3)])
    distance = np.linalg.norm(rgb - np.median(border, axis=0), axis=2)
    allowed = distance < loose
    near = distance < tolerance
    region = np.zeros((h, w), bool)
    region[:band], region[-band:], region[:, :band], region[:, -band:] = True, True, True, True
    region &= allowed
    shifts = ((1, 0), (-1, 0), (0, 1), (0, -1))
    for _ in range(4 * (h + w)):
        grown = region.copy()
        for dy, dx in shifts:
            neighbour = np.roll(region, (dy, dx), axis=(0, 1))
            neighbour_rgb = np.roll(rgb, (dy, dx), axis=(0, 1))
            smooth = np.linalg.norm(rgb - neighbour_rgb, axis=2) < step
            grown |= neighbour & allowed & (near | smooth)
        if np.array_equal(grown, region):
            break
        region = grown
    return region


_segment = {"session": None}


def subject_mask(image: Image.Image) -> Image.Image | None:
    """Salient-subject mask from U2-Net (Apache-2.0) on the CPU, or None when the model is absent."""
    if not Path(SEGMENT_MODEL).exists():
        return None
    import onnxruntime as ort  # already present for Kokoro

    if _segment["session"] is None:
        _segment["session"] = ort.InferenceSession(SEGMENT_MODEL, providers=["CPUExecutionProvider"])
    session = _segment["session"]
    pixels = np.asarray(image.convert("RGB").resize((320, 320), Image.LANCZOS)).astype(np.float32)
    pixels = pixels / max(float(pixels.max()), 1e-6)
    pixels = (pixels - np.array([0.485, 0.456, 0.406], np.float32)) / np.array([0.229, 0.224, 0.225], np.float32)
    batch = pixels.transpose(2, 0, 1)[None].astype(np.float32)
    prediction = session.run(None, {session.get_inputs()[0].name: batch})[0][0, 0]
    low, high = float(prediction.min()), float(prediction.max())
    normalized = (prediction - low) / max(high - low, 1e-6)
    # Firm up the soft edge so faint halos do not carry background into the composite.
    firm = np.clip((normalized - 0.15) / 0.7, 0, 1)
    return Image.fromarray((firm * 255).astype(np.uint8), "L").resize(image.size, Image.LANCZOS)


def cutout(image: Image.Image, tolerance: float = 42.0) -> Image.Image:
    """Cuts the character out of its reference sheet: U2-Net when installed, else a background key from the border."""
    mask = subject_mask(image)
    if mask is None:
        full = image.convert("RGB")
        small = full.resize((max(1, full.width // 2), max(1, full.height // 2)), Image.BILINEAR)
        region = background_mask(np.asarray(small).astype(np.float32), tolerance, loose=70.0)
        mask = Image.fromarray((~region).astype(np.uint8) * 255, "L").resize(full.size, Image.BILINEAR)
    alpha = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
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
        "modes": ["text2image", "image2image", "composite", "analyze", "layers"],
        "clip": image_analysis.clip_available(),
        "loaded": _state["i2i"] is not None,
        "loadedDevice": _state["device"],
    }), (200 if ready else 503)


@app.post("/unload")
def unload():
    with _lock:
        _clear()
        image_analysis.unload_clip()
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


@app.post("/analyze")
def analyze():
    """Measurements for the creative gate: CLIP prompt match and defect contrasts, pixel statistics."""
    payload = request.get_json(silent=True) or {}
    try:
        image = Image.open(_safe_path(payload.get("image_path")))
        image.load()
        references = []
        for ref in (payload.get("reference_paths") or [])[:4]:
            loaded = Image.open(_safe_path(ref))
            loaded.load()
            references.append(loaded)
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    labels = [str(label) for label in (payload.get("labels") or []) if str(label).strip()]
    started = time.time()
    try:
        result = image_analysis.analyze(image, str(payload.get("prompt") or "") or None, references, labels)
    except Exception as error:  # noqa: BLE001
        return jsonify({"error": f"analysis failed: {error}"}), 502
    if not payload.get("include_embedding") and result.get("clip"):
        result["clip"].pop("embedding", None)
    result["elapsedMs"] = int((time.time() - started) * 1000)
    result["width"], result["height"] = image.size
    return jsonify(result)


def clean_plate(image: Image.Image, mask: Image.Image) -> Image.Image:
    """Fills the subject's area from its surroundings (normalized blur), so a moving foreground leaves no ghost."""
    rgb = np.asarray(image.convert("RGB")).astype(np.float32)
    grown = np.asarray(mask.filter(ImageFilter.MaxFilter(15))).astype(np.float32) / 255.0
    keep = 1.0 - grown
    radius = max(image.width, image.height) / 18
    weight = np.asarray(Image.fromarray((keep * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius))).astype(np.float32) / 255.0
    filled = np.zeros_like(rgb)
    for channel in range(3):
        plane = Image.fromarray(np.clip(rgb[..., channel] * keep, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius))
        filled[..., channel] = np.asarray(plane).astype(np.float32) / np.maximum(weight, 1e-3)
    out = rgb * keep[..., None] + np.clip(filled, 0, 255) * grown[..., None]
    return Image.fromarray(out.astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5))


@app.post("/layers")
def layers():
    """Splits a still into a foreground cutout (full-frame RGBA) and a filled background plate for parallax."""
    payload = request.get_json(silent=True) or {}
    try:
        image = Image.open(_safe_path(payload.get("image_path"))).convert("RGB")
        fg_path = _safe_output(payload.get("foreground_path"))
        bg_path = _safe_output(payload.get("background_path"))
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    mask = subject_mask(image)
    if mask is None:
        return jsonify({"error": "segmentation model not installed"}), 503
    coverage = float((np.asarray(mask) > 127).mean())
    # A subject that fills most of the frame, or a speck, gives no useful depth split.
    if not 0.04 <= coverage <= 0.6:
        return jsonify({"ok": False, "coverage": round(coverage, 3), "reason": "subject too small or too large for a depth split"})
    alpha = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.5))
    foreground = image.convert("RGBA")
    foreground.putalpha(alpha)
    fg_path.parent.mkdir(parents=True, exist_ok=True)
    foreground.save(fg_path)
    clean_plate(image, mask).save(bg_path)
    return jsonify({"ok": True, "coverage": round(coverage, 3), "foreground": str(fg_path), "background": str(bg_path)})


if __name__ == "__main__":
    threading.Thread(target=_idle_reaper, daemon=True).start()
    app.run(host=HOST, port=PORT, threaded=True)
