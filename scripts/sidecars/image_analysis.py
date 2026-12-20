"""Image checks for CreatorPilot's creative gate. CPU only, no image model needed.

Two kinds of evidence, both reported as measurements, never as a verdict on taste:

- CLIP ViT-B/32 (OpenAI, MIT; ONNX export by Xenova, quantized) gives an image-prompt match score and
  zero-shot contrasts ("text or watermark" vs "no text", "collage of panels" vs "one scene", ...).
- Pixel statistics: blank or flat frames, exposure clipping, sharpness, and mirrored or repeated halves
  that betray duplicated panels.

Each contrast returns the probability of the defect side after a softmax over the pair at CLIP's logit
scale (100). They are rough signals: the caller sets thresholds and shows the numbers as evidence.
"""
from __future__ import annotations

import os
from pathlib import Path

import numpy as np
from PIL import Image

CLIP_MEAN = np.array([0.48145466, 0.4578275, 0.40821073], np.float32)
CLIP_STD = np.array([0.26862954, 0.26130258, 0.27577711], np.float32)
LOGIT_SCALE = 100.0

# Defect contrasts: (name, defect description, clean description).
CONTRASTS = [
    ("text", "an image with written words, letters, captions, a logo or a watermark", "an image with no writing at all"),
    ("panels", "a collage of several panels, a split screen, a comic page grid or a diptych", "one single continuous scene"),
    ("deformed", "a deformed, distorted, disfigured figure with extra or missing limbs", "a well drawn figure with normal anatomy"),
    ("lowQuality", "a blurry, noisy, low quality, glitched image", "a sharp, clean, high quality illustration"),
    ("poster", "a poster or book cover with a white border, a title and small print", "a full bleed cinematic film still"),
    ("stacked", "two separate pictures stacked one above the other", "one single picture"),
]

_clip: dict = {"vision": None, "text": None, "tokenizer": None, "dir": None, "cache": {}}


def clip_dir() -> Path | None:
    """Finds the CLIP model under the write root or the storage root, or the LOCAL_CLIP_MODEL_DIR override."""
    candidates = [os.environ.get("LOCAL_CLIP_MODEL_DIR", "")]
    for key in ("CREATORPILOT_WRITE_ROOT", "CREATORPILOT_STORAGE_ROOT"):
        root = os.environ.get(key, "")
        if root:
            candidates.append(str(Path(root) / "models" / "clip" / "clip-vit-base-patch32"))
    for candidate in candidates:
        if candidate and (Path(candidate) / "onnx" / "vision_model_quantized.onnx").exists():
            return Path(candidate)
    return None


def clip_available() -> bool:
    return clip_dir() is not None


def _load_clip():
    if _clip["vision"] is not None:
        return
    import onnxruntime as ort
    from tokenizers import Tokenizer

    directory = clip_dir()
    if directory is None:
        raise RuntimeError("CLIP model not installed")
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    _clip["vision"] = ort.InferenceSession(str(directory / "onnx" / "vision_model_quantized.onnx"), options, providers=["CPUExecutionProvider"])
    _clip["text"] = ort.InferenceSession(str(directory / "onnx" / "text_model_quantized.onnx"), options, providers=["CPUExecutionProvider"])
    tokenizer = Tokenizer.from_file(str(directory / "tokenizer.json"))
    tokenizer.enable_truncation(77)
    _clip["tokenizer"] = tokenizer
    _clip["dir"] = directory


def unload_clip():
    _clip.update(vision=None, text=None, tokenizer=None, dir=None, cache={})


def _normalize(vector: np.ndarray) -> np.ndarray:
    return vector / max(float(np.linalg.norm(vector)), 1e-8)


def clip_pixels(image: Image.Image) -> np.ndarray:
    """CLIP preprocessing: shortest side to 224 (bicubic), centre crop 224, scale and normalize."""
    rgb = image.convert("RGB")
    scale = 224 / min(rgb.width, rgb.height)
    resized = rgb.resize((max(224, round(rgb.width * scale)), max(224, round(rgb.height * scale))), Image.BICUBIC)
    left = (resized.width - 224) // 2
    top = (resized.height - 224) // 2
    crop = np.asarray(resized.crop((left, top, left + 224, top + 224))).astype(np.float32) / 255.0
    return ((crop - CLIP_MEAN) / CLIP_STD).transpose(2, 0, 1)[None].astype(np.float32)


def image_embedding(image: Image.Image) -> np.ndarray:
    _load_clip()
    session = _clip["vision"]
    return _normalize(session.run(None, {"pixel_values": clip_pixels(image)})[0][0])


def text_embedding(text: str) -> np.ndarray:
    _load_clip()
    cached = _clip["cache"].get(text)
    if cached is not None:
        return cached
    ids = np.array([_clip["tokenizer"].encode(text).ids], dtype=np.int64)
    vector = _normalize(_clip["text"].run(None, {"input_ids": ids})[0][0])
    if len(_clip["cache"]) < 512:
        _clip["cache"][text] = vector
    return vector


def contrast(image_vector: np.ndarray, defect: str, clean: str) -> float:
    """Probability of the defect side of a two-way zero-shot contrast."""
    logits = LOGIT_SCALE * np.array([image_vector @ text_embedding(defect), image_vector @ text_embedding(clean)])
    logits -= logits.max()
    weights = np.exp(logits)
    return float(weights[0] / weights.sum())


def _halves_similarity(gray: np.ndarray, axis: int) -> float:
    """Correlation between the two halves, the second mirrored or not, whichever is higher. 1.0 = identical."""
    size = gray.shape[axis] // 2
    first = gray.take(range(0, size), axis=axis)
    second = gray.take(range(gray.shape[axis] - size, gray.shape[axis]), axis=axis)
    best = -1.0
    for candidate in (second, np.flip(second, axis=axis)):
        a = first - first.mean()
        b = candidate - candidate.mean()
        denom = float(np.sqrt((a * a).sum() * (b * b).sum()))
        if denom > 1e-6:
            best = max(best, float((a * b).sum() / denom))
    return best


def _seam_ratio(gray: np.ndarray, axis: int) -> float:
    """How much stronger the edge energy is along the centre line than along a typical line (panel borders)."""
    diff = np.abs(np.diff(gray, axis=axis))
    profile = diff.mean(axis=1 - axis)
    centre = len(profile) // 2
    window = profile[max(0, centre - 3): centre + 3]
    typical = float(np.median(profile)) + 1e-3
    return float(window.max() / typical) if window.size else 0.0


def _margin_fraction(gray: np.ndarray, side: str) -> float:
    """Share of the frame, from one edge inward, made of near-uniform light lines: a printed border or matte.
    Dark uniform edges (night sky, a ceiling in shadow) are normal in a scene and are not counted."""
    lines = {"top": gray, "bottom": gray[::-1], "left": gray.T, "right": gray.T[::-1]}[side]
    count = 0
    for line in lines:
        if float(line.std()) > 0.035 or float(line.mean()) < 0.35:
            break
        count += 1
    return count / max(1, len(lines))


def _max_tile_sharpness(image: Image.Image) -> float:
    """Laplacian variance of the sharpest of 16 tiles at full resolution: is anything in focus at all.
    A smeared face scored 5.5 where usable frames scored 6 to 15 (2026-12-20, LCM 512x768)."""
    gray = np.asarray(image.convert("L")).astype(np.float32) / 255.0
    h, w = gray.shape
    th, tw = max(3, h // 4), max(3, w // 4)
    best = 0.0
    for y in range(0, h - th + 1, th):
        for x in range(0, w - tw + 1, tw):
            t = gray[y:y + th, x:x + tw]
            lap = t[1:-1, 1:-1] * 4 - t[:-2, 1:-1] - t[2:, 1:-1] - t[1:-1, :-2] - t[1:-1, 2:]
            best = max(best, float(lap.var() * 1000))
    return round(best, 2)


def pixel_checks(image: Image.Image) -> dict:
    small = image.convert("L").resize((128, 224) if image.height > image.width else (224, 128), Image.BILINEAR)
    gray = np.asarray(small).astype(np.float32) / 255.0
    lap = gray[1:-1, 1:-1] * 4 - gray[:-2, 1:-1] - gray[2:, 1:-1] - gray[1:-1, :-2] - gray[1:-1, 2:]
    return {
        "meanLuma": round(float(gray.mean()), 3),
        "lumaStd": round(float(gray.std()), 3),
        "clippedDark": round(float((gray < 0.02).mean()), 3),
        "clippedBright": round(float((gray > 0.98).mean()), 3),
        "sharpness": round(float(lap.var() * 1000), 2),
        "maxTileSharpness": _max_tile_sharpness(image),
        "halvesSimilarityLR": round(_halves_similarity(gray, 1), 3),
        "halvesSimilarityTB": round(_halves_similarity(gray, 0), 3),
        "seamRatioVertical": round(_seam_ratio(gray, 1), 2),
        "seamRatioHorizontal": round(_seam_ratio(gray, 0), 2),
        "margins": {side: round(_margin_fraction(gray, side), 3) for side in ("top", "bottom", "left", "right")},
    }


def analyze(image: Image.Image, prompt: str | None = None, reference_images: list[Image.Image] | None = None, labels: list[str] | None = None) -> dict:
    result: dict = {"pixels": pixel_checks(image), "clip": None}
    if not clip_available():
        return result
    vector = image_embedding(image)
    clip: dict = {
        "model": "openai/clip-vit-base-patch32 (Xenova ONNX, quantized, MIT)",
        "defects": {name: round(contrast(vector, defect, clean), 3) for name, defect, clean in CONTRASTS},
        "embedding": [round(float(value), 5) for value in vector],
    }
    if prompt:
        # Raw cosine. For ViT-B/32 a matching picture usually scores about 0.25 to 0.35, an unrelated one below 0.18.
        clip["promptSimilarity"] = round(float(vector @ text_embedding(prompt[:300])), 4)
    if labels:
        clip["labels"] = {label: round(float(vector @ text_embedding(label[:300])), 4) for label in labels[:12]}
    if reference_images:
        clip["referenceSimilarity"] = [round(float(vector @ image_embedding(ref)), 4) for ref in reference_images[:4]]
    result["clip"] = clip
    return result
