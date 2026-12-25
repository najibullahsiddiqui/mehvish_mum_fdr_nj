"""Draws an explainer timeline as hand-drawn stick figures with pycairo.

  python stickfigure.py timeline.json --video silent.mp4 --ffmpeg ffmpeg
  python stickfigure.py timeline.json --stills sheet.png

timeline.json: {"fps": 24, "scenes": [{"background", "elements", "durationSec"}]}
"""
import argparse
import json
import math
import random
import subprocess
import zlib

import cairo

W, H = 1920, 1080
GROUND = 850
INK = (0.12, 0.10, 0.10)
STONE = (0.93, 0.89, 0.80)
COLORS = {"red": (0.78, 0.36, 0.26), "blue": (0.45, 0.55, 0.70), "green": (0.50, 0.62, 0.42),
          "white": (0.95, 0.95, 0.95), "brown": (0.55, 0.40, 0.28)}
SKIES = {"night": ((0.20, 0.24, 0.42), (0.36, 0.33, 0.42)), "dawn": ((0.98, 0.84, 0.68), (0.82, 0.66, 0.50)),
         "day": ((0.74, 0.87, 0.94), (0.86, 0.76, 0.56)), "dusk": ((0.93, 0.68, 0.48), (0.62, 0.45, 0.38)),
         "parchment": ((0.98, 0.94, 0.85), (0.92, 0.86, 0.72))}


class Pen:
    """Wobbly outlines. The wobble is reseeded four times a second so still pictures stay alive."""

    def __init__(self, ctx, seed):
        self.x = ctx
        self.r = random.Random(seed)

    def line(self, pts, w=9, j=2.5, close=False, fill=None):
        x, r = self.x, self.r
        p = [(a + r.uniform(-j, j), b + r.uniform(-j, j)) for a, b in pts]
        if close:
            p.append(p[0])
        x.new_path()
        x.move_to(*p[0])
        for a, b in zip(p, p[1:]):
            m = ((a[0] + b[0]) / 2 + r.uniform(-j, j), (a[1] + b[1]) / 2 + r.uniform(-j, j))
            x.curve_to(*m, *m, *b)
        if close:
            x.close_path()
        if fill:
            x.set_source_rgb(*fill)
            x.fill_preserve()
        x.set_source_rgb(*INK)
        x.set_line_width(w)
        x.set_line_cap(cairo.LINE_CAP_ROUND)
        x.set_line_join(cairo.LINE_JOIN_ROUND)
        x.stroke()

    def circle(self, cx, cy, r, fill=(1, 1, 1), w=9):
        self.line([(cx + r * math.cos(k * math.pi / 8), cy + r * math.sin(k * math.pi / 8)) for k in range(16)],
                  w, 1.8, True, fill)

    def text(self, t, cx, cy, size, col=INK, halo=None):
        x = self.x
        x.select_font_face("Arial", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
        x.set_font_size(size)
        e = x.text_extents(t)
        x.new_path()
        x.move_to(cx - e.width / 2 - e.x_bearing, cy)
        x.text_path(t)
        if halo:
            x.set_source_rgb(*halo)
            x.set_line_width(size * 0.18)
            x.set_line_join(cairo.LINE_JOIN_ROUND)
            x.stroke_preserve()
        x.set_source_rgb(*col)
        x.fill()


def face(pen, cx, cy, s, mood, blink):
    x = pen.x
    for e in (-25, 25):
        if blink:
            pen.line([(cx + (e - 10) * s, cy - 7 * s), (cx + (e + 10) * s, cy - 7 * s)], 7 * s, 1)
        else:
            x.new_path()
            x.arc(cx + e * s, cy - 7 * s, 8 * s, 0, 2 * math.pi)
            x.set_source_rgb(*INK)
            x.fill()
    bend = {"happy": 14, "flat": 0, "sad": -14}[mood]
    pen.line([(cx - 22 * s, cy + 30 * s), (cx, cy + (30 + bend) * s), (cx + 22 * s, cy + 30 * s)], 7 * s, 1)


def man(pen, el, t, q):
    s = el.get("scale", 1.0)
    cx = el["x"]
    pose = el.get("pose", "stand")
    mood = el.get("mood", "flat")
    # Feet stay on the ground whatever the scale.
    cy = el.get("y", GROUND - 272 * s)
    swing = 0.0
    if pose == "walk":
        cx += 420 * q
        swing = math.sin(t * 9) * 34
    bob = math.sin(t * 2.2 + cx) * 3

    def P(a, b):
        return (cx + a * s, cy + b * s)

    pen.line([P(-22, 150), P(-32 + swing, 270), P(-55 + swing, 272)])
    pen.line([P(22, 150), P(32 - swing, 270), P(55 - swing, 272)])
    pen.line([P(-28, 10 + bob), P(28, 10 + bob), P(58, 170), P(-58, 170)], 9, 2.5, True, COLORS[el.get("color", "red")])
    raised = pose == "raise"
    wave = math.sin(t * 10) * 14 if raised else 0
    pen.line([P(-30, 30 + bob), P(-85, 100), P(-95, 150)])
    if raised:
        pen.line([P(30, 30 + bob), P(95, -10), P(105 + wave, -90)])
    else:
        pen.line([P(30, 30 + bob), P(85, 100), P(95, 150)])
    head = P(0, -65 + bob)
    pen.circle(*head, 72 * s)
    face(pen, head[0], head[1], s, mood, (t + cx * 0.01) % 3.4 < 0.12)


def column(pen, el, t, q):
    a, b, h, s = el["x"], GROUND, 420, el.get("scale", 1.0)
    h *= s
    pen.line([(a, b), (a + 70, b), (a + 70, b - h), (a, b - h)], 8, 2, True, STONE)
    pen.line([(a - 18, b - h), (a + 88, b - h), (a + 88, b - h - 28), (a - 18, b - h - 28)], 8, 2, True, STONE)
    for d in (23, 47):
        pen.line([(a + d, b - 8), (a + d, b - h + 8)], 4, 1.5)


def temple(pen, el, t, q):
    cx = el["x"]
    for dx in (-300, -100, 100, 300):
        column(pen, {"x": cx + dx - 35, "scale": 0.72}, t, q)
    top = GROUND - 0.72 * 420 - 28
    pen.line([(cx - 390, top), (cx, top - 130), (cx + 390, top)], 8, 2, True, STONE)


def bed(pen, el, t, q):
    """A sleeper who sits up half way through. The frame reaches the ground, so no legs can show."""
    cx = el["x"]
    up = min(1.0, max(0.0, (q - 0.4) / 0.08))
    hx = cx - 210
    hy = GROUND - 150 - 90 * up
    pen.line([(cx - 320, GROUND - 90), (cx + 320, GROUND - 90), (cx + 320, GROUND), (cx - 320, GROUND)], 9, 2, True,
             (0.72, 0.52, 0.32))
    pen.line([(cx - 330, GROUND - 90), (cx - 330, GROUND - 230)], 14, 2)
    if up > 0:
        pen.line([(hx - 40, hy + 60), (hx + 40, hy + 60), (hx + 60, GROUND - 90), (hx - 60, GROUND - 90)], 9, 2, True,
                 COLORS["red"])
    pen.circle(hx, hy, 66)
    face(pen, hx, hy, 0.9, "flat", up == 0)
    pen.line([(cx - 120, GROUND - 150), (cx + 300, GROUND - 135), (cx + 318, GROUND - 88), (cx - 140, GROUND - 88)], 9, 3,
             True, (0.85, 0.80, 0.68))
    if up == 0:
        pen.text("z z z", hx + 150, hy - 80 - 10 * math.sin(t * 3), 70, (1, 1, 1))


def stall(pen, el, t, q):
    cx = el["x"]
    for dx in (-200, 200):
        pen.line([(cx + dx, GROUND), (cx + dx, GROUND - 360)], 12, 2)
    pen.line([(cx - 250, GROUND - 360), (cx + 250, GROUND - 360), (cx + 210, GROUND - 440), (cx - 210, GROUND - 440)], 9,
             2, True, COLORS["red"])
    pen.line([(cx - 220, GROUND - 150), (cx + 220, GROUND - 150), (cx + 220, GROUND - 100), (cx - 220, GROUND - 100)], 9,
             2, True, COLORS["brown"])


def coins(pen, el, t, q):
    count, s, cx, cy = el.get("count", 1), el.get("scale", 1.0), el["x"], el.get("y", 560)
    silver = count == 1
    fill = (0.83, 0.84, 0.87) if silver else (0.80, 0.55, 0.30)
    per_row = min(count, 8)
    rows = math.ceil(count / per_row)
    start = el.get("at", 0.0)
    for i in range(count):
        # Coins of a group drop in one after another.
        if count > 1 and q < start + i * 0.025:
            break
        x = cx + (i % per_row - (per_row - 1) / 2) * 170 * s
        y = cy + (i // per_row - (rows - 1) / 2) * 180 * s
        pen.circle(x, y, 70 * s, fill, 8)
        pen.circle(x, y, 52 * s, fill, 4)
        pen.text(el.get("text") or "as", x, y + 20 * s, 56 * s)


def cup(pen, el, t, q):
    cx, s = el["x"], el.get("scale", 1.0)
    base = el.get("y", 690)

    def P(a, b):
        return (cx + a * s, base + b * s)

    pen.line([P(-100, -200), P(100, -200), P(65, -30), P(-65, -30)], 9, 2, True, (0.80, 0.50, 0.34))
    pen.line([P(-92, -165), P(92, -165)], 6, 1.5)
    pen.line([P(0, -30), P(0, 0)], 12, 1)
    pen.line([P(-60, 0), P(60, 0)], 12, 1)


def sack(pen, el, t, q):
    cx, s = el["x"], el.get("scale", 1.0)

    def P(a, b):
        return (cx + a * s, GROUND + b * s)

    pen.line([P(-130, 0), P(-150, -130), P(-60, -230), P(-30, -250), P(30, -250), P(60, -230), P(150, -130), P(130, 0)],
             9, 3, True, (0.83, 0.70, 0.45))
    pen.line([P(-55, -230), P(55, -230)], 10, 2)
    pen.text("GRAIN", cx, GROUND - 90 * s, 52 * s)


def label(pen, el, t, q):
    night = el.get("_night")
    pen.text(el.get("text", ""), el["x"], el.get("y", 200), el.get("size", 70), (1, 1, 1) if night else INK,
             INK if night else (1, 1, 1))


def tally(pen, el, t, q):
    for i in range(el.get("count", 1)):
        x = el["x"] + i * 40
        pen.line([(x, el.get("y", 500)), (x, el.get("y", 500) + 100)], 10, 2)


DRAW = {"man": man, "column": column, "temple": temple, "bed": bed, "stall": stall, "coins": coins, "cup": cup,
        "sack": sack, "label": label, "tally": tally}


def pop(u):
    u = max(0.0, min(1.0, u))
    return 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2


def draw_scene(ctx, scene, index, t, duration):
    q = t / duration
    sky, floor = SKIES[scene["background"]]
    night = scene["background"] == "night"
    zoom = 1 + 0.035 * q
    ctx.save()
    ctx.translate(W / 2, H / 2)
    ctx.scale(zoom, zoom)
    ctx.translate(-W / 2, -H / 2)
    ctx.set_source_rgb(*sky)
    ctx.paint()
    pen = Pen(ctx, zlib.crc32(f"{index}:{int(t * 4)}".encode()))
    ctx.rectangle(-40, GROUND, W + 80, H)
    ctx.set_source_rgb(*floor)
    ctx.fill()
    pen.line([(-20, GROUND), (W / 2, GROUND + 2), (W + 20, GROUND)], 8, 2)
    if night:
        pen.circle(1700, 170, 75, (0.98, 0.93, 0.70))
        for a, b in ((180, 120), (520, 80), (900, 300), (1180, 90), (1480, 260)):
            ctx.arc(a, b, 5, 0, 2 * math.pi)
            ctx.set_source_rgb(1, 1, 0.85)
            ctx.fill()
    for el in scene["elements"]:
        start = el.get("at", 0.0) * duration
        # Coin groups animate themselves; everything else with "at" pops in.
        grouped = el["type"] == "coins" and el.get("count", 1) > 1
        if t < start:
            continue
        k = 1.0 if grouped or not el.get("at") else pop((t - start) / 0.3)
        ctx.save()
        if k != 1.0:
            ax, ay = el["x"], el.get("y", GROUND - 200)
            ctx.translate(ax, ay)
            ctx.scale(max(k, 0.01), max(k, 0.01))
            ctx.translate(-ax, -ay)
        DRAW[el["type"]](pen, {**el, "_night": night}, t, q)
        ctx.restore()
    ctx.restore()


def surface_for(scene, index, t, duration):
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
    draw_scene(cairo.Context(surface), scene, index, t, duration)
    return surface


def stills(timeline, out):
    """Two frames per scene (middle and end), one row per scene."""
    scenes = timeline["scenes"]
    tw, th = 640, 360
    sheet = cairo.ImageSurface(cairo.FORMAT_ARGB32, tw * 2, th * len(scenes))
    ctx = cairo.Context(sheet)
    for i, scene in enumerate(scenes):
        d = scene["durationSec"]
        for col, q in enumerate((0.35, 0.97)):
            frame = surface_for(scene, i, q * d, d)
            ctx.save()
            ctx.translate(col * tw, i * th)
            ctx.scale(tw / W, th / H)
            ctx.set_source_surface(frame, 0, 0)
            ctx.paint()
            ctx.restore()
    sheet.write_to_png(out)


def video(timeline, out, ffmpeg):
    fps = timeline["fps"]
    proc = subprocess.Popen(
        [ffmpeg, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgra", "-s", f"{W}x{H}", "-r", str(fps),
         "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", out],
        stdin=subprocess.PIPE)
    # Frame numbers come from the running total, so rounding never drifts the picture from the voice.
    start = 0.0
    done = 0
    for i, scene in enumerate(timeline["scenes"]):
        d = scene["durationSec"]
        end = round((start + d) * fps)
        for f in range(done, end):
            surface = surface_for(scene, i, max(0.0, f / fps - start), d)
            proc.stdin.write(bytes(surface.get_data()))
        done = end
        start += d
    proc.stdin.close()
    if proc.wait() != 0:
        raise SystemExit("ffmpeg failed while encoding the drawing")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("timeline")
    parser.add_argument("--video")
    parser.add_argument("--stills")
    parser.add_argument("--ffmpeg", default="ffmpeg")
    args = parser.parse_args()
    with open(args.timeline, encoding="utf-8") as handle:
        timeline = json.load(handle)
    if args.stills:
        stills(timeline, args.stills)
    if args.video:
        video(timeline, args.video, args.ffmpeg)


if __name__ == "__main__":
    main()
