#!/usr/bin/env python3
"""Export the cut-out cast for the Bapak Pulang video (trimmed PNGs + cast.json).

Reuses the character kits in game-assets/pak-kumis and game-assets/ibu-daster:
- kumis_netral / kumis_takut         Pak Kumis (penjual angkringan)
- daster_netral / daster_takut       Bu Daster (warga)
- petugas                            petugas makam: Pak Kumis body, caping, cangkul, blue sarung, tired face
- warga_peci                         warga: Pak Kumis body, peci, maroon sarung, scared face
- warga_hijau                        warga: Bu Daster kit with a green daster, scared face
"""
import importlib.util
import json
import os
import sys

from PIL import Image, ImageDraw

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
KUMIS_DIR = os.path.join(ROOT, "game-assets", "pak-kumis")
DASTER_DIR = os.path.join(ROOT, "game-assets", "ibu-daster")


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


sys.path.insert(0, KUMIS_DIR)
gk = load("generate_emotions", os.path.join(KUMIS_DIR, "generate_emotions.py"))
ib = load("ibu_daster_gen", os.path.join(DASTER_DIR, "generate_emotions.py"))
off, bez, Pen = gk.off, gk.bez, gk.Pen


def trim(img, pad=8):
    box = img.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
    x0, y0, x1, y1 = box
    return img.crop((max(0, x0 - pad), max(0, y0 - pad), min(img.width, x1 + pad), min(img.height, y1 + pad)))


def recolor(img, region, hue_shift, sat_mul=1.0, val_mul=1.0):
    """Rotate hue of saturated pixels inside region (x0,y0,x1,y1)."""
    crop = img.crop(region)
    alpha = crop.getchannel("A")
    h, s, v = crop.convert("RGB").convert("HSV").split()
    sat_mask = s.point(lambda p: 255 if p > 40 else 0)
    h = h.point(lambda p: (p + hue_shift) % 256)
    s = s.point(lambda p: min(255, int(p * sat_mul)))
    v = v.point(lambda p: min(255, int(p * val_mul)))
    shifted = Image.merge("HSV", (h, s, v)).convert("RGB").convert("RGBA")
    shifted.putalpha(alpha)
    crop.paste(shifted, (0, 0), sat_mask)
    img.paste(crop, region[:2])
    return img


def kumis_variant(face_fn, hat=None, sarung=None, prop=None):
    base = Image.open(os.path.join(KUMIS_DIR, "base.png")).convert("RGBA")
    interior, holes = gk.build_masks(base)
    blank = gk.blank_face(base, interior, holes)
    img = gk.render(base, blank, interior, face_fn, "x")
    if sarung:
        img = recolor(img, (540, 660, 860, 980), *sarung)
    p = Pen(img.size)
    if hat == "caping":
        p.poly([(470, 120), (930, 120), (700, -6)], (214, 182, 112, 255), outline=gk.INK, w=7)
        for k in range(1, 6):
            y = -6 + k * 21
            half = 230 * (y + 6) / 126
            p.line([(700 - half, y), (700 + half, y)], 2.5, (160, 128, 70, 255))
        for k in (-2, -1, 0, 1, 2):
            p.line([(700, 0), (700 + k * 90, 118)], 2.5, (160, 128, 70, 255))
    elif hat == "peci":
        p.poly([(585, 95), (815, 95), (805, 22), (595, 22)], (28, 28, 30, 255), outline=gk.INK, w=6)
        p.line([(595, 40), (805, 40)], 3, (70, 70, 74, 255))
    if prop == "cangkul":
        p.line([(990, 1000), (1060, 420)], 14, (120, 84, 50, 255))
        p.line([(990, 1000), (1060, 420)], 4, gk.INK)
        p.poly([(940, 990), (1050, 1005), (1040, 1080), (950, 1065)], (150, 150, 156, 255), outline=gk.INK, w=6)
    layer = p.result(img.size)
    img.alpha_composite(layer)
    return img


def face_tired(f, fx):
    gk.brow(f, gk.LBROW, tilt=-2, lift=-2, arch=1)
    gk.brow(f, gk.RBROW, tilt=2, lift=-2, arch=1)
    gk.eye_open(f, gk.LEYE, rx=15, ry=16, lid=0.55)
    gk.eye_open(f, gk.REYE, rx=15, ry=16, lid=0.55)
    gk.mouth_line(f, off(gk.MOUTH, 0, -6), w=20, curve=-2)
    for x, y in ((662, 352), (690, 358), (720, 357), (748, 350), (676, 366), (735, 366)):
        f.ellipse((x, y), 2.2, 2.2, (60, 60, 60, 255))


def face_scared(f, fx):
    gk.brow(f, gk.LBROW, tilt=-22, lift=16, arch=3, length=60)
    gk.brow(f, gk.RBROW, tilt=22, lift=16, arch=3, length=60)
    gk.eye_white(f, gk.LEYE, r=19, pupil=4, look=(0, 2))
    gk.eye_white(f, gk.REYE, r=19, pupil=4, look=(0, 2))
    gk.mouth_wavy(f, off(gk.MOUTH, 0, -4), w=20, amp=4, waves=2)


def face_scared_kumis(f, fx):
    face_scared(f, fx)
    gk.stache(f, corner=-6)
    gk.cheeks(f, "sag")


def daster_variant(fn, key, dress, dark, flower):
    saved = (ib.DRESS, ib.DRESS_DARK, ib.FLOWER)
    ib.DRESS, ib.DRESS_DARK, ib.FLOWER = dress, dark, flower
    try:
        return ib.render(fn, key)
    finally:
        ib.DRESS, ib.DRESS_DARK, ib.FLOWER = saved


def daster_takut_plain(f, soft, fx):
    """Scared face without the comic FX (no sweat drops / tremble marks)."""
    ib.brows(f, -24, 24, 16, 16, 3, 3, length=54)
    ib.eyes_white(f, r=19, pupil=4, look=(0, 2))
    gk.mouth_grit(f, off(ib.MOUTH, 0, 4), w=24, h=16, frown=-3)
    ib.mole(f)


def no_fx(img):
    """Erase the comic '?' marks drawn right of Pak Kumis' head."""
    a = img.getchannel("A")
    ImageDraw.Draw(a).rectangle((835, 0, 1000, 175), fill=0)   # right of the head
    img.putalpha(a)
    return img


def main():
    cast = {
        "kumis_netral": Image.open(os.path.join(KUMIS_DIR, "base.png")).convert("RGBA"),
        "kumis_takut": kumis_variant(face_scared_kumis),
        "daster_netral": ib.render(ib.e_netral, "netral"),
        "daster_takut": ib.render(daster_takut_plain, "plain"),
        "petugas": kumis_variant(face_tired, hat="caping", sarung=(150, 1.0, 0.9), prop="cangkul"),
        "warga_peci": kumis_variant(face_scared, hat="peci", sarung=(230, 1.1, 0.8)),
        "warga_hijau": daster_variant(daster_takut_plain, "plain", (70, 140, 110, 255), (36, 92, 70, 255), (250, 240, 200, 255)),
        "kumis_bingung": no_fx(Image.open(os.path.join(KUMIS_DIR, "emotions", "bingung.png")).convert("RGBA")),
        "daster_menangis": Image.open(os.path.join(DASTER_DIR, "emotions", "menangis.png")).convert("RGBA"),
    }
    meta = {}
    for name, img in cast.items():
        t = trim(img)
        t.save(os.path.join(HERE, f"{name}.png"))
        meta[name] = {"w": t.width, "h": t.height}
    json.dump(meta, open(os.path.join(HERE, "cast.json"), "w"), indent=1)
    # contact sheet
    h = 560
    thumbs = [im.resize((int(im.width * h / im.height), h)) for im in (Image.open(os.path.join(HERE, f"{n}.png")) for n in cast)]
    sheet = Image.new("RGBA", (sum(t.width for t in thumbs) + 20 * len(thumbs), h + 20), (60, 60, 70, 255))
    x = 10
    for t in thumbs:
        sheet.alpha_composite(t, (x, 10))
        x += t.width + 20
    sheet.save(os.path.join(HERE, "_cast_sheet.png"))
    print("cast:", ", ".join(cast))


if __name__ == "__main__":
    main()
