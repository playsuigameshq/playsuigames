#!/usr/bin/env python3
"""Generate facial-emotion variants of the "Pak Kumis" character.

Usage:  python3 generate_emotions.py
Input:  base.png (original character, 1402x1122 RGBA)
Output: emotions/<name>.png  (full body, same size as base)
        emotions/face_<name>.png (head crop, for dialog portraits)
        preview_sheet.png (contact sheet of all emotions)

How it works:
1. Find the white face region (flood fill), and its "holes" = the original
   brows / eyes / mustache / mouth / cheek lines. Paint the holes with skin
   color -> a blank face that keeps the original head outline and hair.
2. Draw new features for each emotion on a 4x supersampled layer (smooth
   antialiased lines), clipped to the face, plus an unclipped FX layer for
   things like "?", "Zzz", sweat drops and tears.
"""
import math
import os

from PIL import Image, ImageDraw, ImageFilter, ImageChops, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.join(HERE, "base.png")
OUT = os.path.join(HERE, "emotions")
S = 4  # supersampling factor

INK = (22, 22, 22, 255)
HAIR = (48, 48, 48, 255)
SKIN = (252, 252, 252, 255)
WHITE = (255, 255, 255, 255)
TONGUE = (214, 96, 96, 255)
MOUTH_IN = (70, 30, 30, 255)
BLUSH = (255, 140, 140, 110)
TEAR = (120, 190, 245, 230)
TEAR_EDGE = (40, 110, 190, 255)
RED = (220, 40, 40, 255)

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

# Landmarks (original pixel coordinates)
LBROW = (646, 189)   # left brow center (viewer's left)
RBROW = (762, 184)
LEYE = (646, 237)
REYE = (758, 231)
STACHE = (702, 292)
MOUTH = (706, 334)
LCHEEK = (590, 305)
RCHEEK = (814, 292)
FACE_BOX = (520, 40, 880, 400)  # crop box for portraits
HEAD_TOP = 20


# ---------------------------------------------------------------- face mask
def build_masks(base):
    """Return (interior_mask, holes_mask) as 'L' images, full size."""
    g = base.convert("L")
    w, h = g.size
    b = g.point(lambda v: 255 if v > 150 else 0)
    ImageDraw.floodfill(b, (700, 200), 128)
    face = b.point(lambda v: 255 if v == 128 else 0)
    bbox = face.getbbox()
    x0, y0, x1, y1 = bbox
    crop = face.crop((x0 - 2, y0 - 2, x1 + 2, y1 + 2))
    ImageDraw.floodfill(crop, (0, 0), 100)  # outside-of-face reachable
    holes_c = crop.point(lambda v: 255 if v == 0 else 0)
    holes = Image.new("L", (w, h), 0)
    holes.paste(holes_c, (x0 - 2, y0 - 2))
    interior = ImageChops.lighter(face, holes)
    return interior, holes


def blank_face(base, interior, holes):
    grown = holes.filter(ImageFilter.MaxFilter(7))
    erase = ImageChops.multiply(grown, interior)
    skin = Image.new("RGBA", base.size, SKIN)
    out = base.copy()
    out.paste(skin, (0, 0), erase)
    return out


# ---------------------------------------------------------------- drawing kit
class Pen:
    """Draw in original coordinates onto a supersampled RGBA layer."""

    def __init__(self, size):
        self.img = Image.new("RGBA", (size[0] * S, size[1] * S), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.img)

    @staticmethod
    def _p(pt):
        return (pt[0] * S, pt[1] * S)

    def line(self, pts, w, col=INK):
        P = [self._p(p) for p in pts]
        self.d.line(P, fill=col, width=int(w * S), joint="curve")
        r = w * S / 2
        for x, y in (P[0], P[-1]):
            self.d.ellipse((x - r, y - r, x + r, y + r), fill=col)

    def poly(self, pts, col=INK, outline=None, w=0):
        P = [self._p(p) for p in pts]
        self.d.polygon(P, fill=col)
        if outline:
            self.line(pts + [pts[0]], w, outline)

    def ellipse(self, c, rx, ry, col=INK, outline=None, w=0):
        x, y = self._p(c)
        box = (x - rx * S, y - ry * S, x + rx * S, y + ry * S)
        self.d.ellipse(box, fill=col, outline=outline,
                       width=int(w * S) if outline else 0)

    def text(self, xy, s, size, col=INK, stroke=0, stroke_col=WHITE, angle=0):
        f = ImageFont.truetype(FONT, int(size * S))
        if angle == 0:
            self.d.text(self._p(xy), s, font=f, fill=col, anchor="mm",
                        stroke_width=int(stroke * S), stroke_fill=stroke_col)
            return
        tmp = Image.new("RGBA", (int(size * S * (len(s) * 0.8 + 1.5)), int(size * S * 2)), (0, 0, 0, 0))
        ImageDraw.Draw(tmp).text((tmp.width / 2, tmp.height / 2), s, font=f,
                                 fill=col, anchor="mm",
                                 stroke_width=int(stroke * S), stroke_fill=stroke_col)
        tmp = tmp.rotate(angle, resample=Image.BICUBIC, expand=True)
        x, y = self._p(xy)
        self.img.alpha_composite(tmp, (int(x - tmp.width / 2), int(y - tmp.height / 2)))

    def result(self, size):
        return self.img.resize(size, Image.LANCZOS)


def bez(p0, p1, p2, n=24):
    """Quadratic bezier points."""
    return [((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0],
             (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1])
            for t in (i / n for i in range(n + 1))]


def off(p, dx=0, dy=0):
    return (p[0] + dx, p[1] + dy)


# ---------------------------------------------------------------- features
def brow(pen, c, tilt=0, lift=0, arch=0, length=70, w=9):
    """tilt: +deg rotates clockwise. arch: >0 bulges upward."""
    a = math.radians(tilt)
    hx, hy = math.cos(a) * length / 2, math.sin(a) * length / 2
    cx, cy = c[0], c[1] - lift
    p0, p2 = (cx - hx, cy - hy), (cx + hx, cy + hy)
    pen.line(bez(p0, (cx, cy - arch * 2), p2), w)


def eye_open(pen, c, rx=17, ry=19, look=(0, 0), lid=0.0):
    """Solid black eye with highlight; lid 0..1 covers top portion flat."""
    pen.ellipse(c, rx, ry, INK)
    pen.ellipse(off(c, -rx * 0.35 + look[0], -ry * 0.35 + look[1]), rx * 0.28, ry * 0.28, WHITE)
    if lid > 0:
        top = c[1] - ry - 2
        cut = c[1] - ry + 2 * ry * lid
        pen.poly([(c[0] - rx - 3, top), (c[0] + rx + 3, top),
                  (c[0] + rx + 3, cut), (c[0] - rx - 3, cut)], SKIN)
        pen.line([(c[0] - rx - 2, cut), (c[0] + rx + 2, cut)], 6)


def eye_white(pen, c, r=20, pupil=5, look=(0, 0)):
    pen.ellipse(c, r, r * 1.08, WHITE, outline=INK, w=5)
    pen.ellipse(off(c, *look), pupil, pupil, INK)


def eye_arc(pen, c, up=True, w=22, h=10, t=7):
    """Closed eye arc. up=True -> '^' happy, False -> 'u' sad/sleepy."""
    d = -1 if up else 1
    pen.line(bez((c[0] - w, c[1] + d * -h * 0.3), (c[0], c[1] + d * -h * 2.2),
                 (c[0] + w, c[1] + d * -h * 0.3)), t)


def eye_squeeze(pen, c, side, w=20, t=7):
    """'>' / '<' tightly shut eyes. side=-1 left eye ( > ), +1 right eye ( < )."""
    s = -side
    pen.line([(c[0] - s * w * 0.6, c[1] - 12), (c[0] + s * w * 0.6, c[1]),
              (c[0] - s * w * 0.6, c[1] + 12)], t)


def stache(pen, c=STACHE, w=64, h=24, corner=0, puff=1.0):
    """Bushy mustache. corner: + raises the tips (happy), - droops (sad)."""
    cx, cy = c
    lt, rt = (cx - w, cy + 14 - corner), (cx + w, cy + 14 - corner)
    top = bez(lt, (cx - w * 0.55, cy - h * 1.6 * puff), (cx, cy - h * 0.9 * puff), 16) + \
        bez((cx, cy - h * 0.9 * puff), (cx + w * 0.55, cy - h * 1.6 * puff), rt, 16)[1:]
    bot = bez(rt, (cx + w * 0.5, cy + h * 0.55), (cx + 4, cy + h * 0.35), 12) + \
        [(cx, cy + h * 0.1)] + \
        bez((cx - 4, cy + h * 0.35), (cx - w * 0.5, cy + h * 0.55), lt, 12)
    pts = top + bot
    pen.poly(pts, HAIR, outline=INK, w=5)
    # hair strokes for texture
    for i in range(-5, 6):
        if i == 0:
            continue
        x = cx + i * w / 6.2
        pen.line([(x, cy - h * 0.55 + abs(i) * 1.5), (x + i * 0.9, cy + h * 0.25 - abs(i) * 0.6 - corner * abs(i) / 8)],
                 2.2, (95, 95, 95, 255))


def mouth_line(pen, c=MOUTH, w=22, curve=0, t=6):
    """curve > 0 smile, < 0 frown."""
    pen.line(bez((c[0] - w, c[1] - curve * 0.4), (c[0], c[1] + curve), (c[0] + w, c[1] - curve * 0.4)), t)


def mouth_open(pen, c=MOUTH, w=34, h=34, tongue=True, teeth=False):
    """Big laughing 'D' mouth hanging below the mustache."""
    top_y = c[1] - 14
    pts = [(c[0] - w, top_y)] + bez((c[0] - w, top_y), (c[0], top_y + h * 2.1), (c[0] + w, top_y), 30)[1:]
    pen.poly(pts, MOUTH_IN, outline=INK, w=5)
    if tongue:
        tp = bez((c[0] - w * 0.55, top_y + h * 0.75), (c[0], top_y + h * 1.25), (c[0] + w * 0.55, top_y + h * 0.75), 20)
        tc = bez((c[0] + w * 0.55, top_y + h * 0.75), (c[0], top_y + h * 0.35), (c[0] - w * 0.55, top_y + h * 0.75), 20)
        pen.poly(tp + tc, TONGUE)
    if teeth:
        pen.poly([(c[0] - w * 0.8, top_y + 1), (c[0] + w * 0.8, top_y + 1),
                  (c[0] + w * 0.7, top_y + 10), (c[0] - w * 0.7, top_y + 10)], WHITE)


def mouth_o(pen, c=MOUTH, rx=13, ry=17):
    pen.ellipse(off(c, 0, 6), rx, ry, MOUTH_IN, outline=INK, w=5)


def mouth_wavy(pen, c=MOUTH, w=26, amp=4, waves=2.5, t=5):
    pts = [(c[0] - w + 2 * w * i / 40, c[1] + amp * math.sin(i / 40 * waves * 2 * math.pi)) for i in range(41)]
    pen.line(pts, t)


def mouth_grit(pen, c=MOUTH, w=30, h=20, frown=4):
    x0, x1 = c[0] - w, c[0] + w
    y0, y1 = c[1] - h / 2 + 4, c[1] + h / 2 + 4
    pts = [(x0, y0 + frown), (c[0], y0 - 1), (x1, y0 + frown), (x1, y1 + frown), (c[0], y1), (x0, y1 + frown)]
    pen.poly(pts, WHITE, outline=INK, w=5)
    pen.line([(x0 + 2, (y0 + y1) / 2 + frown * 0.6), (c[0], (y0 + y1) / 2), (x1 - 2, (y0 + y1) / 2 + frown * 0.6)], 3)
    for k in (-2, -1, 0, 1, 2):
        x = c[0] + k * w / 3
        pen.line([(x, y0 + 2 + abs(k)), (x, y1 - 2 + abs(k) * 0.5)], 3)


def cheeks(pen, kind="smile"):
    if kind == "smile":
        pen.line(bez(off(LCHEEK, 6, -22), off(LCHEEK, -6, -4), off(LCHEEK, 4, 14)), 4)
        pen.line(bez(off(RCHEEK, -6, -20), off(RCHEEK, 6, -2), off(RCHEEK, -4, 16)), 4)
    elif kind == "sag":
        pen.line(bez(off(LCHEEK, 2, -6), off(LCHEEK, -4, 10), off(LCHEEK, 2, 24)), 4)
        pen.line(bez(off(RCHEEK, -2, -4), off(RCHEEK, 4, 12), off(RCHEEK, -2, 26)), 4)
    elif kind == "neutral":
        pen.line(bez(off(LCHEEK, 4, -12), off(LCHEEK, -4, 0), off(LCHEEK, 2, 12)), 4)
        pen.line(bez(off(RCHEEK, -4, -10), off(RCHEEK, 4, 2), off(RCHEEK, -2, 14)), 4)


def blush(pen, strong=False):
    a = 150 if strong else 95
    for c in (off(LEYE, -30, 36), off(REYE, 38, 34)):
        pen.ellipse(c, 22, 12, (255, 130, 130, a))
        if strong:
            for k in (-1, 0, 1):
                pen.line([(c[0] + k * 12 - 4, c[1] + 6), (c[0] + k * 12 + 5, c[1] - 6)], 2.5, (220, 70, 70, 200))


def tear_drop(pen, c, r=9):
    x, y = c
    pts = [(x, y - r * 2.1)] + [(x + r * math.cos(a), y + r * math.sin(a))
                                for a in [math.radians(d) for d in range(-30, 211, 10)]]
    pen.poly(pts, TEAR, outline=TEAR_EDGE, w=2.5)
    pen.ellipse(off(c, -r * 0.35, -r * 0.1), r * 0.25, r * 0.35, (255, 255, 255, 220))


def tear_stream(pen, c, length=70, side=1):
    pts = bez(c, off(c, side * 8, length * 0.5), off(c, side * 2, length), 20)
    pen.line(pts, 11, TEAR_EDGE)
    pen.line(pts, 7, TEAR)


def sweat(pen, c, r=11):
    tear_drop(pen, c, r)


def anger_mark(pen, c, r=26):
    """Classic cartoon 'vein pop': four concave brackets around a center."""
    for ang in (45, 135, 225, 315):
        pts = []
        for da in (-32, 32):
            a = math.radians(ang + da)
            pts.append((c[0] + math.cos(a) * r, c[1] + math.sin(a) * r))
        a = math.radians(ang)
        q = (c[0] + math.cos(a) * r * 0.25, c[1] + math.sin(a) * r * 0.25)
        pen.line(bez(pts[0], q, pts[1], 12), 6, RED)


def gloom_lines(pen, x0=600, x1=800, y0=95, y1=165):
    for i in range(9):
        x = x0 + (x1 - x0) * i / 8
        top = y0 + abs(i - 4) * 6
        pen.line([(x, top), (x, y1 - abs(i - 4) * 3)], 3.5, (110, 140, 210, 170))


def tint(img, interior, color, y0, y1):
    """Vertical gradient tint over the face (top strong -> fades at y1)."""
    w, h = img.size
    grad = Image.new("L", (w, h), 0)
    gd = ImageDraw.Draw(grad)
    for y in range(y0, y1):
        a = int(color[3] * (1 - (y - y0) / (y1 - y0)))
        gd.line([(0, y), (w, y)], fill=a)
    mask = ImageChops.multiply(grad, interior)
    layer = Image.new("RGBA", (w, h), color[:3] + (255,))
    out = img.copy()
    out.paste(layer, (0, 0), Image.composite(mask, Image.new("L", (w, h), 0), mask))
    return Image.blend(img, out, 1.0)


# ---------------------------------------------------------------- emotions
def e_senang(f, fx):
    brow(f, LBROW, tilt=-6, lift=8, arch=6)
    brow(f, RBROW, tilt=6, lift=8, arch=6)
    eye_arc(f, LEYE, up=True)
    eye_arc(f, REYE, up=True)
    mouth_line(f, off(MOUTH, 0, 2), w=26, curve=10)
    stache(f, corner=8)
    cheeks(f, "smile")
    blush(f)


def e_tertawa(f, fx):
    brow(f, LBROW, tilt=-10, lift=14, arch=7)
    brow(f, RBROW, tilt=10, lift=14, arch=7)
    eye_squeeze(f, LEYE, -1)
    eye_squeeze(f, REYE, 1)
    mouth_open(f, w=36, h=30)
    stache(f, corner=12, puff=1.05)
    cheeks(f, "smile")
    blush(f)
    tear_drop(fx, off(LEYE, -30, 6), 7)
    tear_drop(fx, off(REYE, 32, 4), 7)
    fx.text((905, 120), "HAHA", 40, INK, stroke=4, angle=-12)
    fx.text((495, 110), "HA", 34, INK, stroke=4, angle=14)


def e_sedih(f, fx):
    brow(f, LBROW, tilt=-16, lift=6, arch=-2)
    brow(f, RBROW, tilt=16, lift=6, arch=-2)
    eye_open(f, off(LEYE, 0, 4), rx=15, ry=17)
    eye_open(f, off(REYE, 0, 4), rx=15, ry=17)
    f.ellipse(off(LEYE, -4, 21), 7, 4, (150, 200, 240, 200))
    f.ellipse(off(REYE, -4, 21), 7, 4, (150, 200, 240, 200))
    mouth_line(f, off(MOUTH, 0, 8), w=20, curve=-9)
    stache(f, corner=-10)
    cheeks(f, "sag")


def e_menangis(f, fx):
    brow(f, LBROW, tilt=-22, lift=4, arch=-3)
    brow(f, RBROW, tilt=22, lift=4, arch=-3)
    eye_arc(f, off(LEYE, 0, 4), up=False, w=20, h=8)
    eye_arc(f, off(REYE, 0, 4), up=False, w=20, h=8)
    tear_stream(f, off(LEYE, -6, 16), 80, -1)
    tear_stream(f, off(REYE, 6, 16), 80, 1)
    mouth_open(f, off(MOUTH, 0, 4), w=26, h=22, tongue=False)
    stache(f, corner=-12)
    tear_drop(fx, off(LEYE, -48, -4), 9)
    tear_drop(fx, off(REYE, 52, -8), 9)


def e_kaget(f, fx):
    brow(f, LBROW, tilt=-4, lift=22, arch=9, length=64)
    brow(f, RBROW, tilt=4, lift=22, arch=9, length=64)
    eye_white(f, LEYE, r=21, pupil=6)
    eye_white(f, REYE, r=21, pupil=6)
    mouth_o(f, off(MOUTH, 0, 6), rx=14, ry=19)
    stache(f, corner=6, puff=1.1)
    sweat(fx, (850, 120), 12)
    fx.text((700, HEAD_TOP - 5), "!", 70, RED, stroke=5)
    fx.text((640, HEAD_TOP + 5), "!", 52, RED, stroke=5, angle=14)
    fx.text((760, HEAD_TOP + 5), "!", 52, RED, stroke=5, angle=-14)


def e_marah(f, fx):
    brow(f, off(LBROW, 4, 10), tilt=22, lift=0, arch=0, w=12)
    brow(f, off(RBROW, -4, 12), tilt=-22, lift=0, arch=0, w=12)
    eye_open(f, LEYE, rx=16, ry=17, lid=0.42)
    eye_open(f, REYE, rx=16, ry=17, lid=0.42)
    mouth_grit(f, off(MOUTH, 0, 2), w=30, h=20)
    stache(f, corner=-4, puff=1.1)
    cheeks(f, "neutral")
    anger_mark(fx, (790, 120), 24)
    # steam puffs
    for (x, y, r) in ((515, 70, 18), (495, 45, 13), (890, 70, 18), (910, 45, 13)):
        fx.ellipse((x, y), r, r * 0.8, (235, 235, 235, 230), outline=(150, 150, 150, 255), w=3)


def e_bingung(f, fx):
    brow(f, LBROW, tilt=-14, lift=16, arch=6)
    brow(f, RBROW, tilt=8, lift=-4, arch=-2)
    eye_open(f, LEYE, rx=17, ry=20, look=(4, 0))
    eye_open(f, off(REYE, 0, 3), rx=12, ry=13, look=(4, 0))
    mouth_wavy(f, off(MOUTH, 6, 4), w=22, amp=4, waves=2)
    stache(f, corner=2)
    fx.text((880, 70), "?", 90, INK, stroke=5, angle=-12)
    fx.text((945, 130), "?", 50, INK, stroke=4, angle=10)


def e_malu(f, fx):
    brow(f, LBROW, tilt=-12, lift=6, arch=4)
    brow(f, RBROW, tilt=12, lift=6, arch=4)
    eye_open(f, LEYE, rx=14, ry=16, look=(7, 3), lid=0.25)
    eye_open(f, REYE, rx=14, ry=16, look=(7, 3), lid=0.25)
    mouth_wavy(f, off(MOUTH, 0, 4), w=18, amp=3, waves=1.5)
    stache(f, corner=4)
    blush(f, strong=True)
    sweat(fx, (845, 140), 11)


def e_ngantuk(f, fx):
    brow(f, off(LBROW, 0, 8), tilt=-4, lift=0, arch=1)
    brow(f, off(RBROW, 0, 8), tilt=4, lift=0, arch=1)
    for c in (LEYE, REYE):
        f.line(bez(off(c, -21, 0), off(c, 0, 16), off(c, 21, 0)), 8)
        f.line(bez(off(c, -24, -10), off(c, 0, -16), off(c, 24, -10)), 3.5)
    mouth_o(f, off(MOUTH, 4, 8), rx=11, ry=14)
    stache(f, corner=-2)
    fx.text((870, 110), "Z", 54, INK, stroke=4, angle=-10)
    fx.text((920, 65), "Z", 42, INK, stroke=4, angle=-10)
    fx.text((955, 30), "z", 34, INK, stroke=4, angle=-10)
    # snot bubble
    fx.ellipse((748, 296), 22, 22, (190, 225, 255, 170), outline=(80, 150, 220, 255), w=3)
    fx.ellipse((741, 289), 5, 5, (255, 255, 255, 230))


def e_takut(f, fx, interior=None):
    brow(f, LBROW, tilt=-22, lift=16, arch=3, length=60)
    brow(f, RBROW, tilt=22, lift=16, arch=3, length=60)
    eye_white(f, LEYE, r=19, pupil=4, look=(0, 2))
    eye_white(f, REYE, r=19, pupil=4, look=(0, 2))
    mouth_grit(f, off(MOUTH, 0, 6), w=26, h=16, frown=-3)
    stache(f, corner=-6)
    gloom_lines(f)
    for c in ((560, 160), (850, 150), (575, 240)):
        sweat(fx, c, 10)
    # trembling marks
    for side in (-1, 1):
        x = 700 + side * 210
        for k in range(3):
            fx.line([(x + side * k * 12, 190 + k * 10), (x + side * k * 12 + side * 6, 210 + k * 10)], 4)


def e_sombong(f, fx):
    brow(f, LBROW, tilt=8, lift=-2, arch=0)
    brow(f, RBROW, tilt=-14, lift=18, arch=8)
    eye_open(f, LEYE, rx=17, ry=17, look=(5, 0), lid=0.5)
    eye_open(f, REYE, rx=17, ry=19, look=(5, 0), lid=0.4)
    f.line(bez(off(MOUTH, -18, 4), off(MOUTH, 4, 6), off(MOUTH, 26, -8)), 6)
    stache(f, corner=3)
    f.line(bez(off(RCHEEK, -6, -24), off(RCHEEK, 4, -10), off(RCHEEK, -4, 6)), 4)
    fx.text((880, 95), "hmph", 32, INK, stroke=4, angle=-8)


def e_jijik(f, fx):
    brow(f, off(LBROW, 2, 8), tilt=14, lift=0, arch=-2)
    brow(f, RBROW, tilt=-6, lift=6, arch=2)
    eye_open(f, LEYE, rx=15, ry=15, look=(-5, 0), lid=0.55)
    eye_open(f, REYE, rx=17, ry=18, look=(-5, 0), lid=0.3)
    pts = [off(MOUTH, -24, 4), off(MOUTH, -10, -2), off(MOUTH, 2, 6), off(MOUTH, 14, 0), off(MOUTH, 26, 8)]
    f.line(pts, 6)
    stache(f, corner=-6)
    f.line(bez((690, 262), (700, 254), (712, 262)), 3)  # scrunched nose
    for x in (585, 600, 615):  # green-ish sick lines
        f.line([(x, 120), (x, 160)], 3.5, (110, 170, 90, 170))
    fx.text((520, 120), "ih", 36, (90, 140, 70, 255), stroke=4, angle=12)


EMOTIONS = [
    ("senang", "Senang", e_senang),
    ("tertawa", "Tertawa", e_tertawa),
    ("sedih", "Sedih", e_sedih),
    ("menangis", "Menangis", e_menangis),
    ("kaget", "Kaget", e_kaget),
    ("marah", "Marah", e_marah),
    ("bingung", "Bingung", e_bingung),
    ("malu", "Malu", e_malu),
    ("ngantuk", "Ngantuk", e_ngantuk),
    ("takut", "Takut", e_takut),
    ("sombong", "Sombong", e_sombong),
    ("jijik", "Jijik", e_jijik),
]

TINTS = {
    "marah": (235, 60, 50, 150),
    "takut": (110, 140, 220, 120),
    "jijik": (120, 180, 90, 110),
}


def render(base, blank, interior, fn, key):
    size = base.size
    f, fx = Pen(size), Pen(size)
    fn(f, fx)
    img = blank
    if key in TINTS:
        y0 = 40
        img = tint(img, interior, TINTS[key], y0, 230)
    face_layer = f.result(size)
    # clip face layer to the face interior (slightly shrunk to stay inside outline)
    clip = interior.filter(ImageFilter.MinFilter(3))
    a = ImageChops.multiply(face_layer.getchannel("A"), clip)
    face_layer.putalpha(a)
    out = img.copy()
    out.alpha_composite(face_layer)
    out.alpha_composite(fx.result(size))
    return out


def contact_sheet(items, cols=4, cell=(420, 470), title="Pak Kumis — Emotion Sheet", crop_box=(470, 0, 990, 520)):
    rows = math.ceil(len(items) / cols)
    sheet = Image.new("RGBA", (cols * cell[0], rows * cell[1] + 70), (246, 241, 230, 255))
    d = ImageDraw.Draw(sheet)
    tfont = ImageFont.truetype(FONT, 34)
    lab = ImageFont.truetype(FONT, 26)
    d.text((sheet.width / 2, 36), title, font=tfont, fill=INK, anchor="mm")
    for i, (label, im) in enumerate(items):
        x, y = (i % cols) * cell[0], (i // cols) * cell[1] + 70
        d.rounded_rectangle((x + 10, y + 6, x + cell[0] - 10, y + cell[1] - 10), 18, fill=(255, 255, 255, 255),
                            outline=(210, 200, 180, 255), width=3)
        crop = im.crop(crop_box)  # head + fx area
        crop.thumbnail((cell[0] - 40, cell[1] - 70), Image.LANCZOS)
        sheet.alpha_composite(crop, (x + (cell[0] - crop.width) // 2, y + 14))
        d.text((x + cell[0] / 2, y + cell[1] - 34), label, font=lab, fill=INK, anchor="mm")
    return sheet


def main():
    os.makedirs(OUT, exist_ok=True)
    base = Image.open(BASE).convert("RGBA")
    interior, holes = build_masks(base)
    blank = blank_face(base, interior, holes)
    blank.save(os.path.join(OUT, "_blank_face.png"))

    items = [("Netral", base)]
    base.save(os.path.join(OUT, "netral.png"))
    base.crop(FACE_BOX).save(os.path.join(OUT, "face_netral.png"))
    for key, label, fn in EMOTIONS:
        img = render(base, blank, interior, fn, key)
        img.save(os.path.join(OUT, f"{key}.png"))
        img.crop((470, 0, 990, 520)).save(os.path.join(OUT, f"face_{key}.png"))
        items.append((label, img))
        print("saved", key)
    contact_sheet(items, cols=5).save(os.path.join(HERE, "preview_sheet.png"))
    print("saved preview_sheet.png")


if __name__ == "__main__":
    main()
