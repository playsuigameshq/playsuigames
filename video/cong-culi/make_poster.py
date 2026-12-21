"""Poster for the Cong Culi video, composed from a rendered frame.

Usage: python3 make_poster.py   (needs out/frames from render.mjs)
Writes poster/cong-culi-poster.png (1080x1920) and poster/cong-culi-poster-square.png (1080x1080).
"""
import os
import random
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__))
FRAME = os.path.join(HERE, "out", "frames", "%05d.jpg" % (56 * 30))
OUT = os.path.join(HERE, "poster")
F_TITLE = "/usr/share/fonts/opentype/inter/InterDisplay-Black.otf"
F_SERIF = "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"
F_SERIF_I = "/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf"
F_SANS = "/usr/share/fonts/opentype/inter/Inter-Bold.otf"
W, H = 1080, 1920
RED = (196, 30, 36)


def gradient(w, h, stops):
    """Vertical alpha gradient. stops: list of (y_frac, alpha)."""
    g = Image.new("L", (1, h))
    for y in range(h):
        f = y / (h - 1)
        for (f0, a0), (f1, a1) in zip(stops, stops[1:]):
            if f0 <= f <= f1:
                k = (f - f0) / (f1 - f0) if f1 > f0 else 0
                g.putpixel((0, y), int(a0 + (a1 - a0) * k))
                break
    return g.resize((w, h))


def centered(d, y, text, font, fill, spacing=0):
    if spacing:
        widths = [d.textlength(c, font=font) for c in text]
        total = sum(widths) + spacing * (len(text) - 1)
        x = (W - total) / 2
        for c, cw in zip(text, widths):
            d.text((x, y), c, font=font, fill=fill)
            x += cw + spacing
    else:
        x = (W - d.textlength(text, font=font)) / 2
        d.text((x, y), text, font=font, fill=fill)


def title_layer(text, font, y, spacing):
    """Bone-white title with red glow and slight wobble per letter."""
    rnd = random.Random(7)
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    widths = [d.textlength(c, font=font) for c in text]
    total = sum(widths) + spacing * (len(text) - 1)
    x = (W - total) / 2
    for c, cw in zip(text, widths):
        d.text((x, y + rnd.randint(-6, 6)), c, font=font, fill=(236, 232, 222, 255))
        x += cw + spacing
    glow = Image.new("RGBA", (W, H), RED + (0,))
    glow.putalpha(layer.getchannel("A").filter(ImageFilter.GaussianBlur(22)).point(lambda a: min(255, a * 2)))
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    shadow.putalpha(layer.getchannel("A").filter(ImageFilter.GaussianBlur(6)))
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    out.alpha_composite(glow)
    out.alpha_composite(shadow, (0, 8))
    out.alpha_composite(layer)
    return out


def drips(layer_alpha, seed=3):
    """Small drips hanging from the bottom of the title letters."""
    rnd = random.Random(seed)
    a = layer_alpha
    px = a.load()
    d = Image.new("L", a.size, 0)
    dd = ImageDraw.Draw(d)
    bottom = {}
    for x in range(0, a.width, 3):
        for y in range(a.height - 1, 0, -1):
            if px[x, y] > 200:
                bottom[x] = y
                break
    xs = sorted(bottom)
    for _ in range(9):
        x = rnd.choice(xs)
        y = bottom[x]
        L = rnd.randint(18, 60)
        w = rnd.randint(5, 10)
        dd.rounded_rectangle((x - w // 2, y - 4, x + w // 2, y + L), radius=w // 2, fill=255)
        dd.ellipse((x - w * 0.9, y + L - w, x + w * 0.9, y + L + w * 0.8), fill=255)
    return d


def build():
    base = Image.open(FRAME).convert("RGB").resize((W, H), Image.LANCZOS)
    # punch it up a little: more contrast, a touch colder
    base = ImageEnhance.Contrast(base).enhance(1.15)
    base = ImageEnhance.Color(base).enhance(0.9)
    img = base.convert("RGBA")

    # dark bands top (title) and bottom (credits)
    shade = Image.new("RGBA", (W, H), (4, 6, 12, 255))
    shade.putalpha(gradient(W, H, [(0, 235), (0.30, 120), (0.42, 0), (0.74, 0), (0.84, 190), (1, 245)]))
    img.alpha_composite(shade)


    d = ImageDraw.Draw(img)
    centered(d, 92, "KISAH NYATA DARI JOGJA", ImageFont.truetype(F_SANS, 34), (210, 200, 190, 230), spacing=10)
    d.line((390, 150, 690, 150), fill=RED + (230,), width=3)

    title_font = ImageFont.truetype(F_TITLE, 190)
    t = title_layer("CONG", title_font, 165, 8)
    t2 = title_layer("CULI", title_font, 345, 14)
    dr = drips(t2.getchannel("A"))
    t.alpha_composite(t2)
    drip_rgba = Image.new("RGBA", (W, H), (236, 232, 222, 0))
    drip_rgba.putalpha(dr)
    dr_glow = Image.new("RGBA", (W, H), RED + (0,))
    dr_glow.putalpha(dr.filter(ImageFilter.GaussianBlur(10)))
    img.alpha_composite(dr_glow)
    img.alpha_composite(drip_rgba)
    img.alpha_composite(t)

    d = ImageDraw.Draw(img)

    # bottom block
    centered(d, 1580, "\u201cPocong njaluk diuculi\u2026\u201d", ImageFont.truetype(F_SERIF_I, 50), (232, 200, 190, 240))
    centered(d, 1672, "Jangan buka pintumu", ImageFont.truetype(F_SERIF, 58), (236, 232, 222, 255))
    centered(d, 1742, "kalau ada yang mengetuk tengah malam.", ImageFont.truetype(F_SERIF_I, 40), (205, 196, 186, 235))
    d.line((440, 1810, 640, 1810), fill=RED + (230,), width=3)
    centered(d, 1830, "DEMANGAN  \u2022  YOGYAKARTA", ImageFont.truetype(F_SANS, 30), (190, 180, 170, 220), spacing=6)

    # thin vignette for depth
    vig = Image.new("L", (W, H), 0)
    ImageDraw.Draw(vig).ellipse((-260, -200, W + 260, H + 200), fill=255)
    vig = vig.filter(ImageFilter.GaussianBlur(160))
    dark = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dark.putalpha(vig.point(lambda v: int((255 - v) * 0.55)))
    img.alpha_composite(dark)

    os.makedirs(OUT, exist_ok=True)
    img = img.convert("RGB")
    img.save(os.path.join(OUT, "cong-culi-poster.png"), optimize=True)

    # square crop for feed thumbnails: title + pocong, re-laid out
    sq = img.crop((0, 150, W, 150 + W))
    sq.save(os.path.join(OUT, "cong-culi-poster-square.png"), optimize=True)
    print("wrote", OUT)


if __name__ == "__main__":
    build()
