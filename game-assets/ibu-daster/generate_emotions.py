#!/usr/bin/env python3
"""Generate the "Bu Daster" character and her facial-emotion variants, fully in code.

Same art style as ../pak-kumis (round white head, thick ink outline, stick
limbs). She is drawn from scratch: hair in a bun with a claw clip (jedai),
floral daster, earrings, a beauty mark and flip-flops.

Usage:  python3 generate_emotions.py
Output: base.png                 neutral character (1402x1122)
        emotions/<name>.png       full body, same size as base
        emotions/face_<name>.png  head crop 520x520 for dialog portraits
        emotions/_blank_face.png  no facial features, for new expressions
        preview_sheet.png         contact sheet of all emotions

Shared drawing helpers (Pen, brows, eyes, mouths, tears ...) come from
../pak-kumis/generate_emotions.py.
"""
import math
import os
import random
import sys

from PIL import Image, ImageDraw, ImageChops

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(HERE, "..", "pak-kumis"))
import generate_emotions as gk  # noqa: E402
from generate_emotions import Pen, bez, off, S, INK, WHITE, SKIN, RED  # noqa: E402

OUT = os.path.join(HERE, "emotions")
SIZE = (1402, 1122)

HAIR = (44, 38, 38, 255)
HAIR_HI = (92, 82, 82, 255)
DRESS = (214, 88, 138, 255)
DRESS_DARK = (150, 48, 92, 255)
FLOWER = (255, 236, 160, 255)
FLOWER2 = (255, 255, 255, 255)
LEAF = (96, 160, 110, 255)
JEDAI = (188, 112, 62, 255)
JEDAI_DARK = (120, 66, 32, 255)
LIP = (196, 64, 86, 255)
LIP_DARK = (140, 36, 56, 255)
GOLD = (232, 186, 60, 255)
SOLE = (245, 240, 228, 255)
STRAP = (60, 110, 200, 255)

# head + landmarks (original pixel coordinates)
HC, HRX, HRY = (700, 245), 150, 155
LEYE, REYE = (648, 248), (752, 248)
LBROW, RBROW = (648, 200), (752, 200)
MOUTH = (700, 330)
LCHEEK, RCHEEK = (590, 300), (810, 300)
MOLE = (742, 322)
CROP = (400, 0, 1000, 600)


# ---------------------------------------------------------------- body
def ellipse_pts(c, rx, ry, a0, a1, n=40):
    return [(c[0] + rx * math.cos(math.radians(a0 + (a1 - a0) * i / n)),
             c[1] + ry * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def dress_outline():
    """Daster polygon (incl. short sleeves), clockwise from left shoulder."""
    pts = []
    pts += bez((612, 428), (700, 484), (788, 428), 20)          # neckline
    pts += bez((788, 428), (852, 436), (884, 528), 12)[1:]      # right shoulder -> sleeve tip
    pts += [(852, 548)]                                         # sleeve hem
    pts += bez((852, 548), (830, 540), (812, 524), 6)[1:]       # armpit
    pts += bez((812, 524), (862, 720), (872, 958), 24)[1:]      # right side (flare)
    pts += bez((872, 958), (700, 990), (528, 958), 30)[1:]      # hem
    pts += bez((528, 958), (538, 720), (588, 524), 24)[1:]      # left side
    pts += bez((588, 524), (570, 540), (548, 548), 6)[1:]
    pts += [(516, 528)]
    pts += bez((516, 528), (548, 436), (612, 428), 12)[1:]
    return pts


def flower(pen, c, r, petal, center):
    for k in range(5):
        a = math.radians(k * 72 - 90)
        pen.ellipse((c[0] + math.cos(a) * r, c[1] + math.sin(a) * r), r * 0.62, r * 0.62, petal)
    pen.ellipse(c, r * 0.45, r * 0.45, center)


def draw_dress(pen_layer):
    pts = dress_outline()
    fill = Pen(SIZE)
    fill.poly(pts, DRESS)
    rnd = random.Random(7)
    # floral print
    for row in range(14):
        for col in range(10):
            x = 500 + col * 42 + (21 if row % 2 else 0) + rnd.uniform(-6, 6)
            y = 450 + row * 40 + rnd.uniform(-6, 6)
            if (row + col) % 2:
                ang = rnd.uniform(0, 360)
                a = math.radians(ang)
                fill.line([(x - math.cos(a) * 8, y - math.sin(a) * 8), (x + math.cos(a) * 8, y + math.sin(a) * 8)], 6, LEAF)
            else:
                flower(fill, (x, y), rnd.uniform(6, 9), FLOWER2 if rnd.random() < 0.5 else FLOWER, DRESS_DARK)
    # hem border band
    band_top = bez((538, 912), (700, 944), (862, 912), 30)
    band_bot = bez((872, 958), (700, 990), (528, 958), 30)
    fill.poly(band_top + band_bot, DRESS_DARK)
    for i in range(13):
        t = (i + 0.5) / 13
        x = 540 + 320 * t
        y = 935 + 18 * math.sin(math.pi * t)
        fill.ellipse((x, y), 6, 6, FLOWER)
    # sleeve bands
    fill.line([(884, 528), (852, 548)], 14, DRESS_DARK)
    fill.line([(516, 528), (548, 548)], 14, DRESS_DARK)
    # clip print to dress shape
    mask = Image.new("L", fill.img.size, 0)
    ImageDraw.Draw(mask).polygon([(x * S, y * S) for x, y in pts], fill=255)
    fill.img.putalpha(ImageChops.multiply(fill.img.getchannel("A"), mask))
    pen_layer.img.alpha_composite(fill.img)
    # folds + outline
    pen_layer.line(bez((640, 640), (628, 780), (618, 905)), 3, DRESS_DARK)
    pen_layer.line(bez((760, 640), (772, 780), (782, 905)), 3, DRESS_DARK)
    pen_layer.line(pts + [pts[0]], 9)


def draw_body(p):
    # legs + sandals
    for x0, x1 in ((650, 640), (750, 760)):
        p.line([(x0, 960), (x1, 1062)], 10)
    for cx in (628, 772):
        p.ellipse((cx, 1078), 46, 15, SOLE, outline=INK, w=6)
        p.line(bez((cx - 30, 1072), (cx, 1052), (cx + 30, 1072)), 9, STRAP)
        p.ellipse((cx, 1060), 5, 5, STRAP)
    # neck
    p.poly([(670, 390), (730, 390), (734, 450), (666, 450)], SKIN)
    p.line([(670, 388), (666, 450)], 8)
    p.line([(730, 388), (734, 450)], 8)
    draw_dress(p)
    # arms akimbo (behind nothing, over dress)
    for side in (-1, 1):
        sx = 700 + side * 168
        p.line([(sx, 540), (700 + side * 215, 640), (700 + side * 150, 700)], 10)
        p.ellipse((700 + side * 146, 702), 14, 12, SKIN, outline=INK, w=6)


def draw_head(p):
    # bun + claw clip (behind head)
    p.ellipse((700, 92), 58, 50, HAIR, outline=INK, w=8)
    p.line(bez((662, 80), (700, 58), (738, 80)), 3, HAIR_HI)
    p.line(bez((668, 104), (700, 86), (734, 102)), 3, HAIR_HI)
    p.ellipse(HC, HRX, HRY, SKIN, outline=INK, w=12)


def draw_hair(p):
    """Hair cap over the forehead, combed up to the bun, with side-swept bangs."""
    outer = gk_ellipse = ellipse_pts(HC, HRX + 10, HRY + 10, 195, 345, 50)
    inner = bez((849, 290), (842, 168), (760, 150), 16) + \
        bez((760, 150), (700, 140), (680, 128), 8)[1:] + \
        bez((680, 128), (590, 150), (552, 300), 20)[1:]
    pts = outer + inner
    p.poly(pts, HAIR, outline=INK, w=8)
    for k in range(-4, 5):
        x = 700 + k * 26
        p.line(bez((x, 140 - abs(k) * 2 + (6 if k > 0 else 0)), (x + k * 6, 118), (700 + k * 8, 100)), 3, HAIR_HI)
    # claw clip (jedai) gripping the bun, in front of the hair
    for k in range(7):
        x = 654 + k * 15.3
        p.line([(x, 66), (x + (k - 3) * 1.5, 98)], 8, JEDAI_DARK)
        p.line([(x, 66), (x + (k - 3) * 1.5, 94)], 4, JEDAI)
    p.poly(bez((636, 70), (700, 30), (764, 70), 16) + bez((764, 70), (700, 52), (636, 70), 16)[1:],
           JEDAI, outline=JEDAI_DARK, w=5)
    p.ellipse((700, 54), 8, 8, JEDAI_DARK)
    # earrings
    for x in (556, 844):
        p.ellipse((x, 300), 9, 9, GOLD, outline=INK, w=3)


# ---------------------------------------------------------------- face kit
def lashes(f, c, side, ry=20, n=3, length=12):
    """Eyelashes on the outer corner. side=-1 left eye, +1 right eye."""
    for k in range(n):
        a = math.radians(-18 - k * 24) if side > 0 else math.radians(-162 + k * 24)
        p0 = (c[0] + math.cos(a) * 15, c[1] + math.sin(a) * ry * 0.9)
        p1 = (p0[0] + math.cos(a) * length, p0[1] + math.sin(a) * length)
        f.line([p0, p1], 4)


def eyes_open(f, rx=16, ry=19, look=(0, 0), lid=0.0, dy=0, lash=True):
    for c, side in ((off(LEYE, 0, dy), -1), (off(REYE, 0, dy), 1)):
        gk.eye_open(f, c, rx=rx, ry=ry, look=look, lid=lid)
        if lash:
            lashes(f, c, side, ry)


def eyes_white(f, r=20, pupil=6, look=(0, 0)):
    for c, side in ((LEYE, -1), (REYE, 1)):
        gk.eye_white(f, c, r=r, pupil=pupil, look=look)
        lashes(f, c, side, r)


def lips_line(f, c=MOUTH, w=20, curve=0):
    pts = bez((c[0] - w, c[1] - curve * 0.4), (c[0], c[1] + curve), (c[0] + w, c[1] - curve * 0.4))
    f.line(pts, 9, LIP)
    f.line(pts, 3, LIP_DARK)


def mole(f):
    f.ellipse(MOLE, 4, 4, INK)


def blush(soft, strong=False):
    a = 150 if strong else 100
    for c in (off(LCHEEK, 8, -12), off(RCHEEK, -8, -12)):
        soft.ellipse(c, 24, 13, (255, 130, 130, a))
        if strong:
            for k in (-1, 0, 1):
                soft.line([(c[0] + k * 12 - 4, c[1] + 6), (c[0] + k * 12 + 5, c[1] - 6)], 2.5, (220, 70, 70, 200))


def brows(f, lt=0, rt=0, ll=0, rl=0, la=2, ra=2, w=7, length=58, ldx=0, rdx=0):
    gk.brow(f, off(LBROW, ldx, 0), tilt=lt, lift=ll, arch=la, length=length, w=w)
    gk.brow(f, off(RBROW, rdx, 0), tilt=rt, lift=rl, arch=ra, length=length, w=w)


# ---------------------------------------------------------------- emotions
# each fn(f, soft, fx): f = face ink, soft = translucent face layer, fx = effects over everything
def e_netral(f, soft, fx):
    brows(f, -4, 4, 0, 0, 2, 2)
    eyes_open(f, lid=0.25)
    lips_line(f, w=18, curve=1)
    mole(f)


def e_senang(f, soft, fx):
    brows(f, -8, 8, 8, 8, 6, 6)
    for c in (LEYE, REYE):
        gk.eye_arc(f, c, up=True, w=20)
    for c, side in ((LEYE, -1), (REYE, 1)):
        f.line([off(c, side * 20, -4), off(c, side * 30, -10)], 4)
    lips_line(f, off(MOUTH, 0, -2), w=26, curve=12)
    mole(f)
    blush(soft)


def e_tertawa(f, soft, fx):
    brows(f, -12, 12, 14, 14, 7, 7)
    gk.eye_squeeze(f, LEYE, -1)
    gk.eye_squeeze(f, REYE, 1)
    gk.mouth_open(f, off(MOUTH, 0, -6), w=34, h=30)
    f.line(bez(off(MOUTH, -34, -20), off(MOUTH, 0, -26), off(MOUTH, 34, -20)), 8, LIP)
    mole(f)
    blush(soft)
    gk.tear_drop(fx, off(LEYE, -30, 6), 7)
    gk.tear_drop(fx, off(REYE, 32, 4), 7)
    fx.text((895, 165), "HOHOHO", 32, INK, stroke=4, angle=-12)


def e_sedih(f, soft, fx):
    brows(f, -18, 18, 6, 6, -2, -2)
    eyes_open(f, rx=14, ry=17, dy=4)
    for c in (LEYE, REYE):
        soft.ellipse(off(c, -3, 25), 7, 4, (150, 200, 240, 220))
    lips_line(f, off(MOUTH, 0, 6), w=18, curve=-9)
    mole(f)


def e_menangis(f, soft, fx):
    brows(f, -24, 24, 4, 4, -3, -3)
    for c in (LEYE, REYE):
        gk.eye_arc(f, off(c, 0, 4), up=False, w=20, h=8)
    gk.tear_stream(soft, off(LEYE, -6, 16), 85, -1)
    gk.tear_stream(soft, off(REYE, 6, 16), 85, 1)
    gk.mouth_open(f, off(MOUTH, 0, 2), w=26, h=24, tongue=False)
    mole(f)
    gk.tear_drop(fx, off(LEYE, -48, -4), 9)
    gk.tear_drop(fx, off(REYE, 52, -8), 9)
    # tissue in hand
    fx.poly([(840, 690), (880, 672), (892, 708), (856, 724)], WHITE, outline=(170, 170, 170, 255), w=3)


def e_kaget(f, soft, fx):
    brows(f, -4, 4, 24, 24, 9, 9, length=54)
    eyes_white(f, r=21, pupil=6)
    f.ellipse(off(MOUTH, 0, 6), 19, 24, LIP)
    gk.mouth_o(f, off(MOUTH, 0, 0), rx=14, ry=19)
    mole(f)
    gk.sweat(fx, (865, 170), 12)
    fx.text((590, 40), "!", 58, RED, stroke=5, angle=14)
    fx.text((810, 40), "!", 58, RED, stroke=5, angle=-14)
    fx.text((885, 110), "ASTAGA!", 30, RED, stroke=4, angle=-10)


def e_marah(f, soft, fx):
    gk.brow(f, off(LBROW, 6, 12), tilt=24, w=10, length=58)
    gk.brow(f, off(RBROW, -6, 12), tilt=-24, w=10, length=58)
    eyes_open(f, rx=15, ry=17, lid=0.45)
    gk.mouth_grit(f, off(MOUTH, 0, 0), w=28, h=20)
    mole(f)
    gk.anger_mark(fx, (790, 175), 24)
    for (x, y, r) in ((500, 110, 18), (478, 82, 13), (900, 110, 18), (922, 82, 13)):
        fx.ellipse((x, y), r, r * 0.8, (235, 235, 235, 230), outline=(150, 150, 150, 255), w=3)
    # pointing finger / rolling pin? keep it: "HEH!"
    fx.text((915, 200), "HEH!", 38, RED, stroke=4, angle=-8)


def e_bingung(f, soft, fx):
    gk.brow(f, LBROW, tilt=-16, lift=16, arch=6, length=58, w=7)
    gk.brow(f, RBROW, tilt=8, lift=-4, arch=-2, length=58, w=7)
    gk.eye_open(f, LEYE, rx=17, ry=20, look=(4, 0))
    lashes(f, LEYE, -1, 20)
    gk.eye_open(f, off(REYE, 0, 3), rx=12, ry=13, look=(4, 0))
    lashes(f, off(REYE, 0, 3), 1, 13)
    pts = [(MOUTH[0] - 16 + 32 * i / 40, MOUTH[1] + 4 + 4 * math.sin(i / 40 * 4 * math.pi)) for i in range(41)]
    f.line(pts, 8, LIP)
    mole(f)
    fx.text((895, 110), "?", 90, INK, stroke=5, angle=-12)
    fx.text((960, 170), "?", 50, INK, stroke=4, angle=10)


def e_malu(f, soft, fx):
    brows(f, -12, 12, 6, 6, 4, 4)
    eyes_open(f, rx=14, ry=16, look=(7, 3), lid=0.3)
    pts = [(MOUTH[0] - 14 + 28 * i / 30, MOUTH[1] + 2 + 3 * math.sin(i / 30 * 3 * math.pi)) for i in range(31)]
    f.line(pts, 8, LIP)
    mole(f)
    blush(soft, strong=True)
    gk.sweat(fx, (860, 185), 11)
    fx.text((930, 150), "ih...", 34, (210, 80, 120, 255), stroke=4, angle=-8)


def e_ngantuk(f, soft, fx):
    brows(f, -4, 4, -8, -8, 1, 1)
    for c in (LEYE, REYE):
        f.line(bez(off(c, -20, 0), off(c, 0, 16), off(c, 20, 0)), 8)
        f.line(bez(off(c, -23, -10), off(c, 0, -16), off(c, 23, -10)), 3.5)
    gk.mouth_o(f, off(MOUTH, 2, 2), rx=12, ry=16)
    mole(f)
    fx.text((880, 140), "Z", 54, INK, stroke=4, angle=-10)
    fx.text((930, 95), "Z", 42, INK, stroke=4, angle=-10)
    fx.text((965, 60), "z", 34, INK, stroke=4, angle=-10)


def e_takut(f, soft, fx):
    brows(f, -24, 24, 16, 16, 3, 3, length=54)
    eyes_white(f, r=19, pupil=4, look=(0, 2))
    gk.mouth_grit(f, off(MOUTH, 0, 4), w=24, h=16, frown=-3)
    mole(f)
    gk.gloom_lines(fx, 610, 790, 160, 205)
    for c in ((560, 200), (855, 190), (575, 280)):
        gk.sweat(fx, c, 10)
    for side in (-1, 1):
        x = 700 + side * 215
        for k in range(3):
            fx.line([(x + side * k * 12, 230 + k * 10), (x + side * k * 12 + side * 6, 250 + k * 10)], 4)


def e_sombong(f, soft, fx):
    gk.brow(f, LBROW, tilt=8, lift=-2, arch=0, length=58, w=7)
    gk.brow(f, RBROW, tilt=-14, lift=18, arch=8, length=58, w=7)
    gk.eye_open(f, LEYE, rx=16, ry=17, look=(5, 0), lid=0.5)
    gk.eye_open(f, REYE, rx=16, ry=19, look=(5, 0), lid=0.4)
    lashes(f, LEYE, -1, 17)
    lashes(f, REYE, 1, 19)
    pts = bez(off(MOUTH, -18, 4), off(MOUTH, 4, 6), off(MOUTH, 24, -8))
    f.line(pts, 9, LIP)
    f.line(pts, 3, LIP_DARK)
    mole(f)
    fx.text((910, 135), "hmph", 32, INK, stroke=4, angle=-8)
    # sparkle
    for (x, y, r) in ((870, 70, 16), (535, 120, 11)):
        fx.poly([(x, y - r), (x + r * 0.25, y - r * 0.25), (x + r, y), (x + r * 0.25, y + r * 0.25),
                 (x, y + r), (x - r * 0.25, y + r * 0.25), (x - r, y), (x - r * 0.25, y - r * 0.25)], GOLD,
                outline=INK, w=2.5)


def e_jijik(f, soft, fx):
    gk.brow(f, off(LBROW, 2, 8), tilt=14, arch=-2, length=58, w=7)
    gk.brow(f, RBROW, tilt=-6, lift=6, arch=2, length=58, w=7)
    gk.eye_open(f, LEYE, rx=15, ry=15, look=(-5, 0), lid=0.55)
    gk.eye_open(f, REYE, rx=16, ry=18, look=(-5, 0), lid=0.3)
    lashes(f, LEYE, -1, 15)
    lashes(f, REYE, 1, 18)
    pts = [off(MOUTH, -22, 4), off(MOUTH, -9, -3), off(MOUTH, 3, 6), off(MOUTH, 14, 0), off(MOUTH, 24, 8)]
    f.line(pts, 8, LIP)
    mole(f)
    f.line(bez((690, 292), (700, 284), (712, 292)), 3)
    for x in (610, 625, 640):
        fx.line([(x, 165), (x, 205)], 3.5, (110, 170, 90, 200))
    fx.text((505, 180), "iyuh", 34, (90, 140, 70, 255), stroke=4, angle=12)


EMOTIONS = [
    ("netral", "Netral", e_netral),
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


def head_tint(color, y0=110, y1=280):
    """Gradient wash inside the head ellipse (strong at forehead, fading down)."""
    t = Pen(SIZE)
    for y in range(y0 * S, y1 * S):
        oy = y / S
        dy = (oy - HC[1]) / (HRY - 6)
        if abs(dy) >= 1:
            continue
        hx = (HRX - 6) * math.sqrt(1 - dy * dy) * S
        a = int(color[3] * (1 - (oy - y0) / (y1 - y0)))
        t.d.line([(HC[0] * S - hx, y), (HC[0] * S + hx, y)], fill=color[:3] + (a,))
    return t


def render(fn=None, key=None):
    body, head, face, soft, hair, fx = (Pen(SIZE) for _ in range(6))
    draw_body(body)
    draw_head(head)
    draw_hair(hair)
    layers = [body, head]
    if key in TINTS:
        layers.append(head_tint(TINTS[key]))
    if fn:
        fn(face, soft, fx)
    layers += [soft, face, hair, fx]
    canvas = Image.new("RGBA", body.img.size, (0, 0, 0, 0))
    for layer in layers:
        canvas.alpha_composite(layer.img)
    return canvas.resize(SIZE, Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    render().save(os.path.join(OUT, "_blank_face.png"))
    items = []
    for key, label, fn in EMOTIONS:
        img = render(fn, key)
        img.save(os.path.join(OUT, f"{key}.png"))
        img.crop(CROP).save(os.path.join(OUT, f"face_{key}.png"))
        if key == "netral":
            img.save(os.path.join(HERE, "base.png"))
        items.append((label, img))
        print("saved", key)
    gk.contact_sheet(items, cols=5, title="Bu Daster — Emotion Sheet", crop_box=CROP).save(
        os.path.join(HERE, "preview_sheet.png"))
    # full-body preview of the neutral pose next to Pak Kumis for scale/style check
    print("saved preview_sheet.png")


if __name__ == "__main__":
    main()
