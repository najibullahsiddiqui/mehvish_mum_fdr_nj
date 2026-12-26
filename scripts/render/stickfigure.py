"""Draws a studio storyboard frame by frame with pycairo: stick figures, props, cast puppets and
picture backgrounds with camera movement.

  python stickfigure.py timeline.json --video silent.mp4 --ffmpeg ffmpeg
  python stickfigure.py timeline.json --stills folder
  python stickfigure.py timeline.json --thumbnail thumbnail.png

timeline.json: {"width", "height", "fps", "scenes": [{"id", "background" | "image", "foreground",
"elements", "camera", "transition", "speech": [[start, end]], "onScreenText", "durationSec"}]}
"""
import argparse
import json
import math
import os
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


def face(pen, cx, cy, s, mood, blink, mouth=0.0):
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
    if mouth > 0.05:
        x.save()
        x.translate(cx, cy + 34 * s)
        x.scale(18 * s, max(2.0, 17 * s * mouth))
        x.arc(0, 0, 1, 0, 2 * math.pi)
        x.restore()
        x.set_source_rgb(*INK)
        x.fill()
        return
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
    enter = 1.0
    if pose == "enter":
        # Walks in from the nearer edge, then stands and talks.
        enter = min(1.0, t / 1.1)
        side = -260 if cx < W / 2 else W + 260
        cx = side + (cx - side) * enter
        swing = math.sin(t * 11) * 34 if enter < 1 else 0.0
    bob = math.sin(t * 2.2 + el["x"]) * 3
    talking = el.get("talking") and el.get("_talk")

    def P(a, b):
        return (cx + a * s, cy + b * s)

    pen.line([P(-22, 150), P(-32 + swing, 270), P(-55 + swing, 272)])
    pen.line([P(22, 150), P(32 - swing, 270), P(55 - swing, 272)])
    pen.line([P(-28, 10 + bob), P(28, 10 + bob), P(58, 170), P(-58, 170)], 9, 2.5, True, COLORS[el.get("color", "red")])
    raised = pose == "raise" or (talking and int(t / 1.6) % 2 == 1)
    wave = math.sin(t * 10) * 14 if raised else 0
    pen.line([P(-30, 30 + bob), P(-85, 100), P(-95, 150)])
    if raised:
        pen.line([P(30, 30 + bob), P(95, -10), P(105 + wave, -90)])
    else:
        pen.line([P(30, 30 + bob), P(85, 100), P(95, 150)])
    head = P(0, -65 + bob)
    pen.circle(*head, 72 * s)
    mouth = abs(math.sin(t * 13)) if talking else 0.0
    face(pen, head[0], head[1], s, mood, (t + el["x"] * 0.01) % 3.4 < 0.12, mouth)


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
    text, size = el.get("text", ""), el.get("size", 70)
    pen.x.select_font_face("Arial", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
    pen.x.set_font_size(size)
    size *= min(1.0, W * 0.9 / max(1.0, pen.x.text_extents(text).width))
    pen.text(text, el["x"], el.get("y", 200), size, (1, 1, 1) if night else INK, INK if night else (1, 1, 1))


def tally(pen, el, t, q):
    for i in range(el.get("count", 1)):
        x = el["x"] + i * 40
        pen.line([(x, el.get("y", 500)), (x, el.get("y", 500) + 100)], 10, 2)


DRAW = {"man": man, "column": column, "temple": temple, "bed": bed, "stall": stall, "coins": coins, "cup": cup,
        "sack": sack, "label": label, "tally": tally}


def woman(pen, el, t, q):
    s = el.get("scale", 1.0)
    cx = el["x"]
    cy = el.get("y", GROUND - 272 * s)
    hair = (0.30, 0.20, 0.14)
    pen.circle(cx, cy - 72 * s, 84 * s, hair, 7)
    pen.circle(cx + 66 * s, cy - 128 * s, 30 * s, hair, 7)
    man(pen, {**el, "color": el.get("color", "green")}, t, q)


def crowd(pen, el, t, q):
    cx, s = el["x"], el.get("scale", 0.6)
    count = el.get("count", 5)
    for i in range(count):
        color = ("blue", "brown", "green", "red", "white")[i % 5]
        mood = ("flat", "sad", "flat")[i % 3]
        man(pen, {"x": cx + (i - (count - 1) / 2) * 190 * s, "scale": s, "color": color, "mood": mood}, t + i * 0.7, q)


def house(pen, el, t, q):
    cx, s = el["x"], el.get("scale", 1.0)

    def P(a, b):
        return (cx + a * s, GROUND + b * s)

    pen.line([P(-220, 0), P(-220, -460), P(220, -460), P(220, 0)], 9, 2, True, (0.86, 0.70, 0.52))
    pen.line([P(-260, -460), P(0, -580), P(260, -460)], 10, 2, True, (0.70, 0.34, 0.24))
    for wx in (-130, 70):
        for wy in (-400, -260):
            pen.line([P(wx, wy), P(wx + 60, wy), P(wx + 60, wy + 70), P(wx, wy + 70)], 7, 1.5, True, (0.25, 0.22, 0.30))
    pen.line([P(-45, 0), P(-45, -120), P(45, -120), P(45, 0)], 8, 2, True, COLORS["brown"])


def table(pen, el, t, q):
    cx, s = el["x"], el.get("scale", 1.0)
    top = GROUND - 170 * s
    pen.line([(cx - 230 * s, top), (cx + 230 * s, top), (cx + 230 * s, top + 34 * s), (cx - 230 * s, top + 34 * s)], 9, 2,
             True, COLORS["brown"])
    for dx in (-180, 180):
        pen.line([(cx + dx * s, top + 34 * s), (cx + dx * s, GROUND)], 14, 2)


def bread(pen, el, t, q):
    cx, s, cy = el["x"], el.get("scale", 1.0), el.get("y", 640)
    pts = [(cx + 120 * s * math.cos(math.pi * k / 10), cy - 80 * s * math.sin(math.pi * k / 10)) for k in range(11)]
    pen.line(pts, 9, 2, True, (0.84, 0.62, 0.34))
    for dx in (-55, 0, 55):
        pen.line([(cx + (dx - 14) * s, cy - 60 * s), (cx + (dx + 14) * s, cy - 24 * s)], 6, 1.5)


def amphora(pen, el, t, q):
    cx, s = el["x"], el.get("scale", 1.0)

    def P(a, b):
        return (cx + a * s, el.get("y", GROUND) + b * s)

    clay = (0.80, 0.48, 0.30)
    pen.line([P(-28, -290), P(-34, -230), P(-90, -170), P(-70, -70), P(-20, 0), P(20, 0), P(70, -70), P(90, -170),
              P(34, -230), P(28, -290)], 9, 2, True, clay)
    pen.line([P(-30, -275), P(-80, -250), P(-76, -185)], 9, 2)
    pen.line([P(30, -275), P(80, -250), P(76, -185)], 9, 2)


def scroll(pen, el, t, q):
    cx, s, cy = el["x"], el.get("scale", 1.0), el.get("y", 480)

    def P(a, b):
        return (cx + a * s, cy + b * s)

    pen.line([P(-200, -190), P(200, -190), P(200, 190), P(-200, 190)], 9, 2, True, (0.97, 0.92, 0.78))
    for edge in (-190, 190):
        pen.line([P(-235, edge), P(235, edge)], 30, 2)
    for row in range(5):
        pen.line([P(-150, -110 + row * 50), P(150 - (row % 2) * 70, -110 + row * 50)], 6, 3)
    if el.get("text"):
        pen.text(el["text"], cx, cy + 160 * s, 44 * s)


def arrow(pen, el, t, q):
    cx, s, cy = el["x"], el.get("scale", 1.0), el.get("y", 520)
    pen.line([(cx - 130 * s, cy), (cx + 120 * s, cy)], 18 * s, 2)
    pen.line([(cx + 60 * s, cy - 60 * s), (cx + 130 * s, cy), (cx + 60 * s, cy + 60 * s)], 18 * s, 2)


def sun(pen, el, t, q):
    cx, s, cy = el["x"], el.get("scale", 1.0), el.get("y", 190)
    for k in range(10):
        a = 2 * math.pi * k / 10 + t * 0.15
        pen.line([(cx + 105 * s * math.cos(a), cy + 105 * s * math.sin(a)),
                  (cx + 150 * s * math.cos(a), cy + 150 * s * math.sin(a))], 9, 2)
    pen.circle(cx, cy, 82 * s, (0.99, 0.83, 0.36))


def tree(pen, el, t, q):
    cx, s = el["x"], el.get("scale", 1.0)
    pen.line([(cx - 24 * s, GROUND), (cx - 18 * s, GROUND - 240 * s), (cx + 18 * s, GROUND - 240 * s),
              (cx + 24 * s, GROUND)], 9, 2, True, COLORS["brown"])
    for dx, dy, r in ((-90, -270, 100), (90, -270, 100), (0, -360, 120)):
        pen.circle(cx + dx * s, GROUND + dy * s, r * s, COLORS["green"], 8)


def lamp(pen, el, t, q):
    cx, s, cy = el["x"], el.get("scale", 1.0), el.get("y", 660)
    flick = math.sin(t * 13) * 6
    pen.line([(cx - 80 * s, cy), (cx + 90 * s, cy - 10 * s), (cx + 55 * s, cy + 50 * s), (cx - 50 * s, cy + 50 * s)], 9, 2,
             True, (0.80, 0.50, 0.34))
    pen.line([(cx + 88 * s, cy - 14 * s), (cx + (66 + flick) * s, cy - 70 * s), (cx + 92 * s, cy - (120 + flick) * s),
              (cx + (116 + flick) * s, cy - 64 * s)], 7, 2, True, (0.99, 0.76, 0.22))


def balance(pen, el, t, q):
    cx, s = el["x"], el.get("scale", 1.0)
    tilt = 45 * s * min(1.0, q * 2)
    top = GROUND - 420 * s
    pen.line([(cx, GROUND), (cx, top)], 16, 2)
    pen.line([(cx - 120 * s, GROUND), (cx + 120 * s, GROUND)], 16, 2)
    for side, dy in ((-1, tilt), (1, -tilt)):
        x = cx + side * 260 * s
        pen.line([(cx, top), (x, top + dy)], 12, 2)
        pen.line([(x - 90 * s, top + dy + 150 * s), (x, top + dy), (x + 90 * s, top + dy + 150 * s)], 6, 1.5)
        pen.line([(x - 100 * s, top + dy + 150 * s), (x + 100 * s, top + dy + 150 * s), (x + 60 * s, top + dy + 185 * s),
                  (x - 60 * s, top + dy + 185 * s)], 8, 2, True, STONE)


def cross(pen, el, t, q):
    cx, s, cy = el["x"], el.get("scale", 1.0), el.get("y", 450)
    for sign in (1, -1):
        pen.x.new_path()
        pen.line([(cx - 90 * s, cy - 90 * s * sign), (cx + 90 * s, cy + 90 * s * sign)], 30 * s, 3)


def check(pen, el, t, q):
    cx, s, cy = el["x"], el.get("scale", 1.0), el.get("y", 450)
    pen.line([(cx - 90 * s, cy), (cx - 25 * s, cy + 70 * s), (cx + 100 * s, cy - 80 * s)], 32 * s, 3)


def fire(pen, el, t, q):
    cx, s, cy = el["x"], el.get("scale", 1.0), el.get("y", 320)
    for dx, height, colour in ((-55, 120, (0.95, 0.45, 0.18)), (55, 140, (0.95, 0.45, 0.18)), (0, 200, (0.99, 0.76, 0.22))):
        lick = math.sin(t * 11 + dx) * 14
        pen.line([(cx + (dx - 55) * s, cy), (cx + (dx - 30) * s, cy - height * 0.5 * s), (cx + (dx + lick) * s, cy - height * s),
                  (cx + (dx + 35) * s, cy - height * 0.45 * s), (cx + (dx + 55) * s, cy)], 8, 2, True, colour)


DRAW.update({"woman": woman, "crowd": crowd, "house": house, "table": table, "bread": bread, "amphora": amphora,
             "scroll": scroll, "arrow": arrow, "sun": sun, "tree": tree, "lamp": lamp, "balance": balance,
             "cross": cross, "check": check, "fire": fire})


_images = {}


def load(path):
    """PNG pictures are decoded once and kept while the render runs."""
    if path not in _images:
        _images[path] = cairo.ImageSurface.create_from_png(path)
    return _images[path]


def trimmed(path):
    """A cut-out fills the whole reference frame; crop it to the pixels that are not transparent."""
    key = path + "#trim"
    if key not in _images:
        image = load(path)
        width, height, stride = image.get_width(), image.get_height(), image.get_stride()
        data = bytes(image.get_data())
        alpha = [data[y * stride + 3:y * stride + width * 4:4] for y in range(height)]
        rows = [y for y, row in enumerate(alpha) if max(row) > 40]
        columns = [x for x in range(width) if any(alpha[y][x] > 40 for y in rows[::2])]
        if rows and columns:
            crop = cairo.ImageSurface(cairo.FORMAT_ARGB32, columns[-1] - columns[0] + 1, rows[-1] - rows[0] + 1)
            ctx = cairo.Context(crop)
            ctx.set_source_surface(image, -columns[0], -rows[0])
            ctx.paint()
            image = crop
        _images[key] = image
    return _images[key]


def drift(ctx, t):
    """Soft specks that float behind drawn scenes, so a quiet scene is never a still frame."""
    for i in range(14):
        x = (i * 397 + t * (18 + i % 5 * 7)) % (W + 80) - 40
        y = (i * 211 + math.sin(t * 0.8 + i) * 30) % max(1, GROUND - 120) + 60
        ctx.new_path()
        ctx.arc(x, y, 7 + i % 4 * 3, 0, 2 * math.pi)
        ctx.set_source_rgba(0.45, 0.35, 0.22, 0.22)
        ctx.fill()


def sprite(pen, el, t, q):
    """A cast member cut out of its reference picture: it hops in, leans and squashes while speaking."""
    image = trimmed(el["path"])
    height = el.get("height", H * 0.5)
    k = height / image.get_height()
    talking = el.get("talking") and el.get("_talk")
    cx, feet = el["x"], el.get("y", GROUND + 14)
    if el.get("enter"):
        u = min(1.0, t / 0.9)
        side = -image.get_width() * k if cx < W / 2 else W + image.get_width() * k
        cx = side + (cx - side) * u
        feet -= abs(math.sin(u * math.pi * 3)) * height * 0.08
    hop = abs(math.sin(t * 7.5)) * height * 0.035 if talking else 0.0
    squash = 1 + (math.sin(t * 15) * 0.035 if talking else math.sin(t * 2 + cx) * 0.008)
    tilt = math.sin(t * 6) * 0.035 if talking else math.sin(t * 1.3 + cx) * 0.008
    x = pen.x
    x.save()
    x.new_path()
    x.save()
    x.translate(cx, GROUND + 14)
    x.scale(image.get_width() * k * 0.36, height * 0.035)
    x.arc(0, 0, 1, 0, 2 * math.pi)
    x.restore()
    x.set_source_rgba(0, 0, 0, 0.28)
    x.fill()
    x.translate(cx, feet - hop)
    x.rotate(tilt)
    x.scale(k / squash, k * squash)
    if el.get("flip"):
        x.scale(-1, 1)
    x.set_source_surface(image, -image.get_width() / 2, -image.get_height())
    x.paint()
    x.restore()


DRAW["sprite"] = sprite


def vortex(pen, el, t, q):
    cx, s, cy = el["x"], el.get("scale", 1.0), el.get("y", GROUND - 300)
    for i in range(5):
        r = (210 - i * 30) * s
        x = pen.x
        x.save()
        x.translate(cx, cy)
        x.scale(1, 0.45)
        x.rotate(t * (0.6 + i * 0.35))
        x.new_path()
        x.arc(0, 0, r, 0, math.pi * 1.5)
        x.restore()
        x.set_source_rgb(0.90, 0.55 + i * 0.06, 0.20)
        x.set_line_width(14 * s)
        x.stroke()
    pen.circle(cx, cy, 70 * s, (0.05, 0.04, 0.08), 8)


def planet(pen, el, t, q):
    cx, s, cy = el["x"], el.get("scale", 1.0), el.get("y", GROUND - 320)
    pen.circle(cx, cy, 120 * s, COLORS["blue"], 9)
    ring = [(cx + 210 * s * math.cos(a / 8 * math.pi), cy + 45 * s * math.sin(a / 8 * math.pi)) for a in range(9)]
    pen.line(ring, 10, 2)
    a = t * 1.4
    pen.circle(cx + 220 * s * math.cos(a), cy + 120 * s * math.sin(a), 26 * s, STONE, 6)


def globe(pen, el, t, q):
    cx, s, cy = el["x"], el.get("scale", 1.0), el.get("y", GROUND - 300)
    pen.circle(cx, cy, 160 * s, COLORS["blue"], 9)
    for k in range(3):
        w = 160 * s * math.cos(t * 0.8 + k * math.pi / 3)
        pen.line([(cx, cy - 160 * s), (cx + w, cy), (cx, cy + 160 * s)], 5, 1)
    pen.line([(cx - 160 * s, cy), (cx + 160 * s, cy)], 5, 1)


def clock(pen, el, t, q):
    cx, s, cy = el["x"], el.get("scale", 1.0), el.get("y", GROUND - 320)
    pen.circle(cx, cy, 140 * s, (0.98, 0.97, 0.93), 12)
    for hand, length, speed in ((0, 100, 2.4), (1, 65, 0.2)):
        a = t * speed - math.pi / 2
        pen.line([(cx, cy), (cx + length * s * math.cos(a), cy + length * s * math.sin(a))], 12 - hand * 2, 1)


def gear(pen, el, t, q):
    s, cy = el.get("scale", 1.0), el.get("y", GROUND - 300)
    for dx, dy, r, direction in ((-70, 0, 120, 1), (110, 80, 80, -1.5)):
        cx = el["x"] + dx * s
        pts = []
        for k in range(32):
            a = t * 0.7 * direction + k * math.pi / 16
            rr = r * s * (1.0 if k % 4 < 2 else 0.78)
            pts.append((cx + rr * math.cos(a), cy + dy * s + rr * math.sin(a)))
        pen.line(pts, 8, 1, True, STONE)
        pen.circle(cx, cy + dy * s, r * 0.28 * s, COLORS["brown"], 6)


def bulb(pen, el, t, q):
    cx, s, cy = el["x"], el.get("scale", 1.0), el.get("y", GROUND - 340)
    glow = 1 + 0.08 * math.sin(t * 5)
    for k in range(8):
        a = math.pi * (0.9 + k * 0.17)
        pen.line([(cx + 150 * s * math.cos(a) * glow, cy + 150 * s * math.sin(a) * glow),
                  (cx + 200 * s * math.cos(a) * glow, cy + 200 * s * math.sin(a) * glow)], 9, 2)
    pen.circle(cx, cy, 110 * s, (0.99, 0.85, 0.40), 10)
    pen.line([(cx - 45 * s, cy + 100 * s), (cx + 45 * s, cy + 100 * s), (cx + 32 * s, cy + 180 * s), (cx - 32 * s, cy + 180 * s)], 9, 2, True, STONE)


def waves(pen, el, t, q):
    cx, s, cy = el["x"], el.get("scale", 1.0), el.get("y", GROUND - 40)
    for row in range(3):
        pts = [(cx + (k * 50 - 250) * s, cy - row * 55 * s + math.sin(k * 1.3 + t * 3 + row) * 20 * s) for k in range(11)]
        pen.line(pts, 14, 2)


DRAW.update({"vortex": vortex, "planet": planet, "globe": globe, "clock": clock, "gear": gear, "bulb": bulb, "waves": waves})


def pop(u):
    u = max(0.0, min(1.0, u))
    return 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2


def cover(ctx, image, zoom, pan):
    """Fills the frame with a picture, keeping its shape, then moves the camera over it."""
    k = max(W / image.get_width(), H / image.get_height()) * zoom
    ctx.save()
    ctx.translate(W / 2 + pan, H / 2)
    ctx.scale(k, k)
    ctx.set_source_surface(image, -image.get_width() / 2, -image.get_height() / 2)
    ctx.get_source().set_filter(cairo.FILTER_GOOD)
    ctx.paint()
    ctx.restore()


def draw_scene(ctx, scene, index, t, duration):
    q = t / duration
    camera = scene.get("camera", "in")
    # At least one percent a second, so a long held scene still moves.
    reach = max(0.07, 0.012 * duration)
    zoom = {"none": 1.0, "in": 1 + reach * q, "out": 1 + reach * (1 - q), "left": 1.08, "right": 1.08}[camera]
    pan = {"left": W * (0.02 - 0.04 * q), "right": W * (-0.02 + 0.04 * q)}.get(camera, 0.0)
    pen = Pen(ctx, zlib.crc32(f"{index}:{int(t * 4)}".encode()))
    talking = any(a <= t <= b for a, b in scene.get("speech", []))
    night = scene.get("background") == "night"
    elements = scene.get("elements", [])

    ctx.save()
    if scene.get("image"):
        cover(ctx, load(scene["image"]), zoom, pan)
        if scene.get("foreground"):
            # The cut-out subject travels further than the plate behind it, which reads as depth.
            cover(ctx, load(scene["foreground"]), 1 + (zoom - 1) * 2.2, pan * 1.8)
    else:
        sky, floor = SKIES[scene["background"]]
        ctx.translate(W / 2 + pan, H / 2)
        ctx.scale(zoom, zoom)
        ctx.translate(-W / 2, -H / 2)
        ctx.set_source_rgb(*sky)
        ctx.paint()
        ctx.rectangle(-W, GROUND, W * 3, H)
        ctx.set_source_rgb(*floor)
        ctx.fill()
        pen.line([(-20, GROUND), (W / 2, GROUND + 2), (W + 20, GROUND)], 8, 2)
        drift(ctx, t + index * 3)
        if night:
            pen.circle(W * 0.88, H * 0.14, 70, (0.98, 0.93, 0.70))
            for a, b in ((0.09, 0.11), (0.27, 0.07), (0.47, 0.25), (0.61, 0.08), (0.77, 0.2)):
                ctx.arc(W * a, H * b, 5, 0, 2 * math.pi)
                ctx.set_source_rgb(1, 1, 0.85)
                ctx.fill()
    for el in elements:
        start = el.get("at", 0.0) * min(duration, 3.0)  # a long scene must not open on an empty screen
        grouped = el["type"] == "coins" and el.get("count", 1) > 1
        if t < start:
            continue
        k = 1.0 if grouped or not el.get("at") else pop((t - start) / 0.3)
        ctx.save()
        if el["type"] not in ("label", "sprite", "man", "woman", "crowd", "bed"):
            ctx.translate(0, math.sin(t * 2.4 + el["x"]) * 7)
        if k != 1.0:
            ax, ay = el["x"], el.get("y", GROUND - 200)
            ctx.translate(ax, ay)
            ctx.scale(max(k, 0.01), max(k, 0.01))
            ctx.translate(-ax, -ay)
        DRAW[el["type"]](pen, {**el, "_night": night, "_talk": talking}, t, q)
        ctx.restore()
    ctx.restore()
    title = scene.get("onScreenText")
    if title and t < 2.6:
        label(pen, {"text": title.upper()[:40], "x": W / 2, "y": H * 0.085, "size": min(W, H) * 0.05, "_night": True}, t, q)


def surface_for(scene, index, t, duration):
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
    draw_scene(cairo.Context(surface), scene, index, t, duration)
    return surface


TRANSITION_SEC = 0.35


def frame_for(scenes, i, local):
    """One frame, blended with the previous scene's last frame while a transition runs."""
    scene = scenes[i]
    current = surface_for(scene, i, local, scene["durationSec"])
    kind = scene.get("transition", "cut")
    if i == 0 or kind == "cut" or local >= TRANSITION_SEC:
        return current
    u = local / TRANSITION_SEC
    before = scenes[i - 1]
    out = surface_for(before, i - 1, before["durationSec"] - 0.001, before["durationSec"])
    ctx = cairo.Context(out)
    if kind == "slide":
        ctx.set_source_surface(current, W * (1 - u) ** 2, 0)
        ctx.paint()
    else:
        ctx.set_source_surface(current, 0, 0)
        ctx.paint_with_alpha(u)
    return out


def scaled(surface, width):
    height = round(width * H / W)
    small = cairo.ImageSurface(cairo.FORMAT_ARGB32, width, height)
    ctx = cairo.Context(small)
    ctx.scale(width / W, height / H)
    ctx.set_source_surface(surface, 0, 0)
    ctx.paint()
    return small


def stills(timeline, folder):
    """One preview picture per scene, for the storyboard page."""
    os.makedirs(folder, exist_ok=True)
    for i, scene in enumerate(timeline["scenes"]):
        d = scene["durationSec"]
        scaled(surface_for({**scene, "onScreenText": ""}, i, d * 0.85, d), 480).write_to_png(os.path.join(folder, f"{scene['id']}.png"))


def video(timeline, out, ffmpeg):
    fps = timeline["fps"]
    scenes = timeline["scenes"]
    proc = subprocess.Popen(
        [ffmpeg, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgra", "-s", f"{W}x{H}", "-r", str(fps),
         "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", out],
        stdin=subprocess.PIPE)
    # Frame numbers come from the running total, so rounding never drifts the picture from the voice.
    start = 0.0
    done = 0
    for i, scene in enumerate(scenes):
        end = round((start + scene["durationSec"]) * fps)
        for f in range(done, end):
            proc.stdin.write(bytes(frame_for(scenes, i, max(0.0, f / fps - start)).get_data()))
        done = end
        start += scene["durationSec"]
    proc.stdin.close()
    if proc.wait() != 0:
        raise SystemExit("ffmpeg failed while encoding the drawing")


def thumbnail(timeline, out):
    """The first scene, fully drawn, with its on-screen text large."""
    scene = {**timeline["scenes"][0], "camera": "none", "onScreenText": "", "speech": []}
    frame = surface_for(scene, 0, 30.0, 30.0)
    title = timeline.get("title")
    if title:
        pen = Pen(cairo.Context(frame), 7)
        label(pen, {"text": title.upper()[:38], "x": W / 2, "y": H * 0.16, "size": min(W, H) * 0.1, "_night": True}, 0, 0)
    scaled(frame, 1280 if W > H else 720).write_to_png(out)


def main():
    global W, H, GROUND
    parser = argparse.ArgumentParser()
    parser.add_argument("timeline")
    parser.add_argument("--video")
    parser.add_argument("--stills")
    parser.add_argument("--thumbnail")
    parser.add_argument("--ffmpeg", default="ffmpeg")
    args = parser.parse_args()
    with open(args.timeline, encoding="utf-8") as handle:
        timeline = json.load(handle)
    W, H = timeline.get("width", W), timeline.get("height", H)
    GROUND = 1330 if H > W else 850
    if args.stills:
        stills(timeline, args.stills)
    if args.video:
        video(timeline, args.video, args.ffmpeg)
    if args.thumbnail:
        thumbnail(timeline, args.thumbnail)


if __name__ == "__main__":
    main()
